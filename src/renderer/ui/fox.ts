// The fox beside the text, and the window where he answers.
//
// He never says anything of his own. The language model only points at entries in help.ts
// (see fox-brain.ts), and the few lines he adds around them are written here.
import type { FoxAnswer, FoxState, FoxyApi } from '../../shared/api';
import type { Format } from '../../shared/document';
import { fox } from '../../shared/fox-art';
import { answerWithoutModel, QUESTION_LIMIT, readAnswer, type FoxReply } from '../../shared/fox-brain';
import { GROUPS, HELP, keyCaps, search, type HelpEntry } from '../../shared/help';
import { locale, several, t } from '../../shared/i18n';
import { caps, h } from './dom';
import { modal, type Modal } from './modal';

export interface FoxHost {
  api: FoxyApi;
  mac: boolean;
  format(): Format | undefined;
  model(): string;
  closed(): void;
}

/**
 * The fox as a button: what he does is written beside him, and when you come near he says what
 * happens if you ask. Until somebody has asked him something, he says it without being asked.
 */
export function foxButton(kind: 'companion' | 'start-fox', weight: number, keys: string[], ask: () => void): HTMLButtonElement {
  return h(`button.${kind}`, { tabIndex: kind === 'companion' ? -1 : 0, 'aria-label': t('start.fox'), html: fox('', weight), onclick: ask, onmousedown: (event: Event) => event.preventDefault() },
    h('span.fox-bubble', null, h('i', null, t('fox.bubble.title')), t('fox.bubble.text', { example: several('fox.hints')[0] })),
    h('span.fox-help', null, keys.map((key) => h('kbd', null, key)), t('fox.help')));
}
const ASKED = 'foxy-asked';
export const isStranger = (): boolean => localStorage.getItem(ASKED) === null;

/** He sits by the text as a line drawing with his eyes shut, and opens them when you come near. */
export class Companion {
  readonly dom: HTMLButtonElement;
  constructor(ask: () => void) {
    this.dom = foxButton('companion', 1, [t('keys.Space'), '?'], ask);
  }
  set visible(on: boolean) {
    this.dom.hidden = !on;
  }
  /** On an empty page there is room for him to speak up. He stops when you begin to write. */
  greet(on: boolean): void {
    this.dom.classList.toggle('is-telling', on && isStranger());
  }
}

/** The same question gets the same words. */
const pick = (list: string[], question: string): string => list[[...question].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) >>> 0, 7) % list.length];

export const megabytes = (bytes: number): string => (bytes >= 1e9 ? `${(bytes / 1e9).toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} GB` : `${Math.round(bytes / 1e6)} MB`);

export class FoxWindow {
  private view: Modal | undefined;
  private state: FoxState | undefined;
  private asked = 0;
  private question = '';
  private readonly input = h('input.fox-input', { type: 'text', maxLength: QUESTION_LIMIT, placeholder: t('fox.placeholder'), spellcheck: false, 'aria-label': t('start.fox') });
  private readonly list = h('div.fox-list', { tabIndex: -1 });
  private readonly answer = h('div.fox-answer', { 'aria-live': 'polite' });
  private readonly brain = h('div.fox-brain');
  private readonly figure = h('div.fox-figure', { html: fox('', 0.9) });

  constructor(private readonly host: FoxHost) {
    host.api.on('fox-state', (state) => {
      if (state.model !== host.model()) return;
      this.state = state;
      this.drawBrain();
    });
    host.api.on('fox-answer', (answer) => this.receive(answer));
    this.input.oninput = () => this.drawList();
    this.input.onkeydown = (event) => {
      if (event.key !== 'Enter' || !this.input.value.trim()) return;
      event.preventDefault();
      this.ask(this.input.value.trim());
    };
  }

  open(question = ''): void {
    localStorage.setItem(ASKED, 'yes');
    if (!this.view?.dom.open) {
      this.view = modal('fox', t('fox.title'), { onClose: () => this.host.closed() });
      this.view.body.append(
        h('div.fox-ask', null, this.input, h('button.word', { onclick: () => this.input.value.trim() && this.ask(this.input.value.trim()) }, h('kbd', null, t('keys.CR').toLowerCase()), t('fox.ask'))),
        h('div.fox-columns', null, this.list, h('div.fox-side', null, this.answer, this.figure, this.brain)));
      this.greet();
      void this.host.api.foxState(this.host.model()).then((state) => {
        this.state = state;
        this.drawBrain();
      });
    }
    this.input.value = question;
    this.drawList();
    this.input.focus();
    if (question) this.ask(question);
  }

  private greet(): void {
    this.figure.classList.remove('is-thinking', 'is-awake');
    this.answer.replaceChildren(
      h('p.fox-says', null, t('fox.greeting')),
      h('p.fox-hints', null, several('fox.hints').map((hint) => h('button.word', { onclick: () => { this.input.value = hint; this.ask(hint); } }, hint))));
  }

  private drawList(): void {
    const wanted = this.input.value.trim();
    const format = this.host.format();
    const row = (entry: HelpEntry) => h('button.fox-row', { onclick: () => this.show({ entries: [entry], commands: [], answered: true }) }, h('span', null, entry.title), h('span.fox-row-keys', null, entry.keys.slice(0, 2).map((keys) => caps(keyCaps(keys, this.host.mac)))));
    const hits = wanted ? search(wanted, format, 24) : [];
    this.list.replaceChildren(...(wanted
      ? hits.length ? hits.map(row) : [h('p.fox-none', null, t('fox.none'))]
      : GROUPS.flatMap((group) => [h('h3', null, t(`help.groups.${group}`)), ...HELP.filter((entry) => entry.group === group && (!entry.only || !format || entry.only === format)).map(row)])));
    this.list.scrollTop = 0;
  }

  private ask(question: string): void {
    this.question = question;
    const { state } = this;
    if (state && (state.state === 'awake' || state.state === 'waking')) {
      this.asked++;
      this.answer.replaceChildren(h('p.fox-says.is-soft', null, t(state.state === 'waking' ? 'fox.wakingUp' : 'fox.thinking')));
      this.figure.classList.add('is-thinking', 'is-awake');
      this.host.api.foxAsk(this.host.model(), this.asked, question);
    } else this.show(answerWithoutModel(question, this.host.format()), question);
  }

  private receive(answer: FoxAnswer): void {
    if (answer.id !== this.asked) return;
    this.show('raw' in answer ? readAnswer(answer.raw, this.question) : answerWithoutModel(this.question, this.host.format()), this.question);
  }

  private show(reply: FoxReply, question?: string): void {
    this.figure.classList.remove('is-thinking');
    this.figure.classList.toggle('is-awake', !!question);
    if (!reply.answered) {
      this.answer.replaceChildren(h('p.fox-says', null, pick(several('fox.sorry'), question ?? '')));
      return;
    }
    // What the words say, next to what the model thinks: two chances to be right.
    const near = question ? search(question, this.host.format(), 4).filter((entry) => !reply.entries.includes(entry)).slice(0, 3) : [];
    this.answer.replaceChildren(
      ...(question ? [h('p.fox-says', null, pick(several('fox.glad'), question))] : []),
      ...reply.commands.map((command) => h('section.fox-entry.is-made', null, h('div.fox-keys', null, caps(keyCaps(command.keys, this.host.mac))), h('p', null, command.text))),
      ...reply.entries.map((entry) => h('section.fox-entry', null,
        h('h3', null, entry.title),
        entry.keys.length > 0 && h('div.fox-keys', null, entry.keys.map((keys) => caps(keyCaps(keys, this.host.mac)))),
        entry.more && h('p', null, entry.more))),
      ...(near.length ? [h('p.fox-near', null, `${t('fox.near')} `, near.map((entry, i) => [i > 0 && ', ', h('button', { onclick: () => this.show({ entries: [entry], commands: [], answered: true }) }, entry.title.toLowerCase())]))] : []));
    this.answer.scrollTop = 0;
  }

  /** What he thinks with, and whether it is here yet. */
  private drawBrain(): void {
    const { state } = this;
    const { api } = this.host;
    const model = this.host.model();
    if (!state) return this.brain.replaceChildren();
    const words = (...parts: Parameters<typeof h>[2][]) => this.brain.replaceChildren(h('p', null, ...parts));
    if (state.state === 'absent') {
      words(`${t('fox.model.absent')} `,
        h('button.word.is-main', { onclick: () => api.foxFetch(model) }, state.size ? t('fox.model.fetchSize', { size: megabytes(state.size) }) : t('fox.model.fetch')));
    } else if (state.state === 'fetching') {
      const part = state.total ? state.done / state.total : 0;
      this.brain.replaceChildren(h('div.fox-fetch', null, h('div', { style: { width: `${(part * 100).toFixed(1)}%` } })),
        h('p', null, `${t('fox.model.fetching', { done: megabytes(state.done), total: megabytes(state.total) })} `, h('button.word', { onclick: () => api.foxCancel() }, t('fox.model.cancel'))));
    } else if (state.state === 'waking') words(t('fox.model.waking'));
    else if (state.state === 'broken') words(`${t('fox.model.broken', { reason: state.message })} `, h('button.word', { onclick: () => api.foxFetch(model) }, t('fox.model.again')));
    else words(t('fox.model.awake'));
  }
}
