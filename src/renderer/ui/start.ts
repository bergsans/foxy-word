// The first page: three windows with the same text in them, as Markdown, as a Word document and
// as LaTeX on its way to a PDF. Choosing one is choosing what you want to look at while you write.
import type { Draft, Recent } from '../../shared/api';
import type { Format } from '../../shared/document';
import { t } from '../../shared/i18n';
import { h, when } from './dom';
import { foxButton, isStranger } from './fox';

/** What one can begin with. A PDF is written in LaTeX. */
export type Choice = Format | 'pdf';
export interface StartActions {
  fresh(choice: Choice, byMouse: boolean): void;
  open(path: string): void;
  recover(id: string): void;
  forget(id: string): void;
  act(id: string): void;
  /** To what is open behind this page. */
  back(): void;
}

const kbd = (key: string) => h('kbd', null, key);

/** The sample text is written once, in Markdown, and shown as it is, as it looks, and as LaTeX. */
const inPieces = (text: string, bold: (words: string) => string | Node, italic: (words: string) => string | Node): (string | Node)[] =>
  text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/).filter(Boolean).map((part) => (/^\*\*/.test(part) ? bold(part.slice(2, -2)) : /^\*/.test(part) ? italic(part.slice(1, -1)) : part));
const asSeen = (text: string) => inPieces(text, (words) => h('b', null, words), (words) => h('i', null, words));
const asLatex = (text: string) => inPieces(text, (words) => `\\textbf{${words}}`, (words) => `\\emph{${words}}`);

/** The end of the text is where you left off. */
const lastWords = (ending: string, most = 46): string => {
  const words = ending.trim().split(/\s+/);
  let said = '';
  while (words.length && said.length + words[words.length - 1].length < most) said = `${words.pop()} ${said}`;
  return `${words.length ? '… ' : ''}${said.trim()}`;
};

export class StartPage {
  readonly dom = h('main.start', { hidden: true, tabIndex: -1 });
  private recent: Recent[] = [];

  constructor(private readonly actions: StartActions) {
    this.dom.onkeydown = (event) => this.key(event);
  }

  get isOpen(): boolean {
    return !this.dom.hidden;
  }

  /**
   * `problem` is why a file could not be opened. Here there is no line at the bottom to say it on.
   * `back`: there is something open to go back to.
   */
  show(recent: Recent[], drafts: Omit<Draft, 'data'>[], problem = '', back = false): void {
    this.recent = recent.slice(0, 5);
    const sample = (choice: Choice, name: string, key: string, about: string, ...text: Node[]) =>
      h('button.sheet', { class: `sheet-${choice}`, onclick: (event: MouseEvent) => this.actions.fresh(choice, event.detail > 0) },
        h('span.sheet-tag', null, h('span.sheet-box'), name, h('span.sheet-key', null, kbd(key))),
        h('span.sheet-text', null, ...text),
        h('span.sheet-about', null, about));
    const line = (...parts: (string | Node)[]) => h('span', null, ...parts);
    this.dom.replaceChildren(
      h('div.start-page', null,
        h('h1.start-title', null, t('start.title')),
        problem && h('p.start-problem', { role: 'alert' }, problem),
        h('div.sheets', null,
          sample('md', 'MD', 'm', t('start.md'), line(`# ${t('start.sample.title')}`), line(), line(t('start.sample.line')), line(t('start.sample.again'))),
          sample('docx', 'DOC', 'd', t('start.docx'), h('span.sheet-h1', null, t('start.sample.title')), line(...asSeen(t('start.sample.line'))), line(...asSeen(t('start.sample.again')))),
          sample('pdf', 'PDF', 'p', t('start.pdf'), line(`\\section{${t('start.sample.title')}}`), line(), line(...asLatex(t('start.sample.line'))), line(...asLatex(t('start.sample.again'))))),
        (this.recent.length > 0 || drafts.length > 0) && h('div.start-lists', null,
          this.recent.length > 0 && h('section', null, h('h2', null, t('start.recent')), h('ol.start-list', null, this.recent.map((file, i) =>
            h('li', null, h('button', { title: file.path, onclick: () => this.actions.open(file.path) },
              kbd(String(i + 1)), h('span.start-name', null, file.name),
              file.words !== undefined && h('span.start-words', null, t('status.words', { count: file.words })),
              file.ending && h('span.start-ending', null, lastWords(file.ending))))))),
          drafts.length > 0 && h('section', null, h('h2', null, t('start.drafts')), h('ol.start-list', null, drafts.slice(0, 5).map((draft) =>
            h('li', null,
              h('button', { onclick: () => this.actions.recover(draft.id) }, h('span.start-name', null, draft.title || t('say.untitled')), h('span.start-note', null, when(draft.saved))),
              h('button.start-forget', { title: t('start.discardDraft', { name: draft.title }), onclick: () => this.actions.forget(draft.id) }, t('start.discard'))))))),
        h('nav.start-keys', null,
          ...([['e', 'open', 'open'], ['f', 'folder', 'files'], [',', 'settings', 'settings'], ['?', 'fox', 'fox']] as const).map(([key, label, id]) =>
            h('button.word', { onclick: () => this.actions.act(id) }, kbd(key), t(`start.${label}`))),
          back && h('button.word', { onclick: () => this.actions.back() }, kbd('esc'), t('start.back'))),
      ),
      foxButton('start-fox', 0.9, ['?'], () => this.actions.act('fox')),
    );
    this.dom.lastElementChild!.classList.toggle('is-telling', isStranger());
    this.dom.hidden = false;
    this.dom.focus();
  }

  hide(): void {
    this.dom.hidden = true;
  }

  private colon = false;
  private key(event: KeyboardEvent): void {
    if (event.metaKey || event.ctrlKey || event.altKey || event.key === 'Shift') return;
    const { key } = event;
    const { colon } = this;
    this.colon = key === ':';
    if (key === 'm') this.actions.fresh('md', false);
    else if (key === 'd') this.actions.fresh('docx', false);
    else if (key === 'p') this.actions.fresh('pdf', false);
    else if (/^[1-9]$/.test(key) && this.recent[Number(key) - 1]) this.actions.open(this.recent[Number(key) - 1].path);
    else if (key === 'e' || key === 'o') this.actions.act('open');
    else if (key === 'f') this.actions.act('files');
    else if (key === ',') this.actions.act('settings');
    else if (key === '?') this.actions.act('fox');
    else if (key === 'Escape') this.actions.back();
    else if (colon && key === 'q') this.actions.act('quit');
    else return;
    event.preventDefault();
  }
}
