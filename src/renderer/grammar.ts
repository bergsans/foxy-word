// The grammar of a text, when somebody has asked for it. The language model reads one sentence
// at a time, ahead of whoever answers, and nothing in the text changes without a yes.
import { isolateHistory } from '@codemirror/commands';
import type { EditorView } from '@codemirror/view';
import type { FoxyApi } from '../shared/api';
import { PROOF, readProof } from '../shared/grammar/proof';
import { compared, doubled, sift, type Change } from '../shared/grammar/sieve';
import { worthAsking } from '../shared/grammar/worth';
import { t } from '../shared/i18n';
import { inDocument, pointAt, sentencesIn, type Sentence } from './editor/grammar';
import { modeOf, rest } from './editor/vim';
import type { Checker, Tongue } from './spelling';
import { h } from './ui/dom';
import { megabytes } from './ui/fox';
import type { Row } from './ui/suggest';

export interface ProofHost {
  api: FoxyApi;
  checker: Checker;
  model(): string;
  /** The text on the page. */
  current(): EditorView | undefined;
  /** The language of a text, or nothing if it is neither of ours. */
  tongueOf(view: EditorView): Tongue | undefined;
  /** Something to choose between, at a place in the text. `left`: somebody has gone back to the text without choosing. */
  ask(rows: Row[], at: number, left: () => void): void;
  say(message: string, lasting?: boolean): void;
  /** Hands the keyboard back to the text. */
  leave(): void;
}

interface Suggestion {
  /** The sentence that it is about. */
  text: string;
  change: Change;
}
interface Round {
  view: EditorView;
  sentences: Sentence[];
  read: number;
  waiting: Suggestion[];
  changed: number;
  /** Somebody has said yes to all of them. They are put in together, when everything has been read. */
  all: boolean;
  /** So many that somebody has said no to before. */
  old: number;
  done: boolean;
  /** Where the cursor was left. Whoever moves it, or writes, is busy with something else. */
  head: number;
}

export class Proof {
  private round: Round | undefined;
  /** What there is to say about the sentences that the model has read already. */
  private readonly known = new Map<string, Change[]>();
  /** Somebody is waiting for the model to be fetched. */
  private wanted = false;

  constructor(private readonly host: ProofHost) {
    host.api.on('fox-state', ({ state, model, ...more }) => {
      if (!this.wanted || model !== host.model() || state === 'fetching' || state === 'waking') return;
      this.wanted = false;
      if (state === 'awake') host.say(t('grammar.fetched'), true);
      else if ('message' in more) host.say(more.message, true);
    });
  }

  /** Whether it is reading, and somebody sits and waits for it. */
  isReading(view: EditorView): boolean {
    return this.round?.view === view && !this.round.done && this.isWaited(this.round);
  }

  /**
   * Begins with the sentence that the cursor is in, and goes all the way around. Goes on, if it
   * has begun already. `again`: what somebody has said no to as well.
   */
  async start(view: EditorView, range?: { from: number; to: number }, again = false): Promise<void> {
    const { host } = this;
    rest(view);
    if (this.round?.view === view && !range && !again) {
      this.round.head = view.state.selection.main.head;
      return this.next(this.round);
    }
    this.stop(false);
    const model = host.model();
    const state = await host.api.foxState(model);
    if (state.state === 'absent') return this.offer(model, state.size);
    if (state.state === 'fetching') return host.say(t('fox.model.fetching', { done: megabytes(state.done), total: megabytes(state.total) }));
    if (state.state === 'broken') return host.say(state.message, true);
    if (state.state === 'waking') host.say(t('grammar.waking'), true);
    await host.checker.wake();

    const all = sentencesIn(view.state, range?.from, range?.to);
    const { head } = view.state.selection.main;
    const first = range ? 0 : Math.max(0, all.findIndex(({ at }) => at[at.length - 1] >= head));
    if (!all.length) return host.say(t('grammar.none'));
    if (!host.tongueOf(view)) return host.say(t('grammar.other'));
    if (host.current() !== view) return;
    const round: Round = { view, sentences: [...all.slice(first), ...all.slice(0, first)], read: 0, waiting: [], changed: 0, all: false, old: 0, done: false, head };
    this.round = round;
    await this.read(round, model, host.tongueOf(view)!, state.state === 'waking', again);
  }
  private async offer(model: string, size: number): Promise<void> {
    const { api, say } = this.host;
    if (!(await api.confirm(t('grammar.fetch'), t('grammar.fetchWhat', { size: megabytes(size) }), t('fox.model.fetch'), t('dialog.cancel')))) return;
    this.wanted = true;
    api.foxFetch(model);
    say(t('grammar.fetching'), true);
  }

  private async read(round: Round, model: string, main: Tongue, waking: boolean, again: boolean): Promise<void> {
    const { api, checker, say } = this.host;
    const seen = new Set<string>();
    const broken = (reason: string) => {
      this.round = undefined;
      say(t('grammar.broken', { reason }), true);
    };
    if (!waking) this.next(round);
    for (const { text } of round.sentences) {
      const tongue = checker.tongueOf(text, main);
      if (tongue && !seen.has(text)) {
        const key = [model, tongue, text].join('\n');
        let changes = this.known.get(key);
        if (!changes) {
          const answer = await api.proofread(model, tongue, text);
          if (this.round !== round) return;
          if ('error' in answer) return broken(answer.error);
          const twice = doubled(text, tongue);
          const said = sift(text, readProof(text, answer.raw), tongue, (word) => checker.isWrong(word, true, tongue)).filter(({ from, to }) => !twice.some((other) => from < other.to && other.from < to));
          const worth = await worthAsking(text, said, PROOF[tongue].least, (versions) => api.weigh(model, tongue, text, versions));
          if (this.round !== round) return;
          changes = [...twice, ...worth].sort((a, b) => a.from - b.from);
          if (this.known.size > 20_000) this.known.clear();
          this.known.set(key, changes);
        }
        for (const change of changes) {
          if (!again && (await api.isRefused(name({ text, change })))) round.old++;
          else round.waiting.push({ text, change });
        }
        if (this.round !== round) return;
      }
      seen.add(text);
      round.read++;
      if (!this.asking) this.next(round);
    }
    round.done = true;
    if (!this.asking) this.next(round);
  }

  // -------------------------------------------------------------- one question at a time

  /** The one that is being asked about. */
  private asking: Suggestion | undefined;

  private next(round: Round): void {
    const { say, current } = this.host;
    if (current() !== round.view) return; // It can wait until somebody comes back.
    if (round.all) {
      if (round.done) this.putIn(round);
      else this.progress(round);
      return;
    }
    while (round.waiting.length) {
      const [suggestion] = round.waiting;
      const place = this.find(round.view, suggestion);
      if (!place) round.waiting.shift(); // Somebody has changed the sentence.
      else if (!this.isWaited(round)) return say(t('grammar.waiting', { count: round.waiting.length }), true);
      else return this.ask(round, suggestion, place);
    }
    if (!round.done) return this.progress(round);
    this.round = undefined;
    say(outcome(round, round.changed), true);
  }
  private progress(round: Round): void {
    if (this.isWaited(round)) this.host.say(t('grammar.reading', { done: round.read, all: round.sentences.length }), true);
  }
  /** Whether somebody is still waiting for what comes, and not busy with something else. */
  private isWaited({ view, head }: Round): boolean {
    return view.state.selection.main.head === head && modeOf(view) === 'normal' && document.activeElement === view.contentDOM;
  }
  private find(view: EditorView, { text, change }: Suggestion): ReturnType<typeof inDocument> {
    const sentence = sentencesIn(view.state).find((each) => each.text === text);
    return sentence && inDocument(view.state, sentence, change);
  }

  private ask(round: Round, suggestion: Suggestion, { from, to }: { from: number; to: number }): void {
    const { view } = round;
    this.asking = suggestion;
    view.dispatch({ selection: { anchor: from }, scrollIntoView: true, userEvent: 'select' });
    round.head = view.state.selection.main.head;
    pointAt(view, { from, to });
    this.host.say('');
    const answer = (act: () => void) => () => {
      this.asking = undefined;
      pointAt(view, null);
      this.host.leave();
      act();
      if (this.round === round) this.next(round);
    };
    const { text, change } = suggestion;
    this.host.ask([
      { key: 'y', what: shown(text.slice(change.from, change.to), change.now), word: true, act: answer(() => this.accept(round, suggestion)) },
      { key: 'n', what: t('grammar.leave'), act: answer(() => this.refuse(round, suggestion)) },
      { key: 'a', what: t('grammar.all'), act: answer(() => (round.all = true)) },
      { key: 'q', what: t('grammar.stop'), act: answer(() => this.stop()) },
    ], from, () => {
      this.asking = undefined;
      pointAt(view, null);
      if (this.round === round) this.host.say(t('grammar.waiting', { count: round.waiting.length }), true);
    });
  }

  private accept(round: Round, { text, change }: Suggestion): void {
    const { view } = round;
    const place = this.find(view, { text, change });
    round.waiting.shift();
    if (!place) return;
    view.dispatch({ changes: place.changes, selection: { anchor: place.from }, userEvent: 'input.grammar', annotations: isolateHistory.of('full') });
    round.head = view.state.selection.main.head;
    round.changed++;
    // The sentence is another one now, and what more there is to say about it has moved.
    const next = text.slice(0, change.from) + change.now + text.slice(change.to);
    const by = change.now.length - (change.to - change.from);
    for (const other of round.waiting) if (other.text === text) Object.assign(other, { text: next, change: moved(other.change, by) });
  }
  private refuse(round: Round, suggestion: Suggestion): void {
    this.host.api.refuse(name(suggestion));
    round.waiting.shift();
  }
  /** Everything that is left, in one step, so that `u` takes all of it back. */
  private putIn(round: Round): void {
    const { view } = round;
    const sentences = new Map(sentencesIn(view.state).map((sentence) => [sentence.text, sentence]));
    const places = round.waiting.map(({ text, change }) => {
      const sentence = sentences.get(text);
      return sentence && inDocument(view.state, sentence, change);
    }).filter((place) => !!place);
    if (places.length) view.dispatch({ changes: places.flatMap(({ changes }) => changes), userEvent: 'input.grammar', annotations: isolateHistory.of('full') });
    this.round = undefined;
    this.host.say(outcome(round, round.changed + places.length), true);
  }

  /** Lets go of what is left. */
  stop(says = true): void {
    const { round } = this;
    if (!round) return;
    this.round = this.asking = undefined;
    if (says) this.host.say(round.changed ? t('grammar.changed', { count: round.changed }) : '');
  }
  /** The text has been closed. */
  forget(view: EditorView): void {
    if (this.round?.view === view) this.stop(false);
  }
  /** Something else comes to the page. The question is asked again when somebody has come back and wants to hear it. */
  putAside(view: EditorView): void {
    if (this.round?.view !== view) return;
    this.asking = undefined;
    pointAt(view, null);
  }
  comeBack(view: EditorView): void {
    const { round } = this;
    if (round?.view !== view) return;
    round.head = -1;
    this.next(round);
  }
}

/** With the words around it, so that it is the same one when something else in the sentence has changed. */
const name = ({ text, change: { from, to, now } }: Suggestion): string => [text.slice(Math.max(0, from - 25), from), text.slice(from, to), now, text.slice(to, to + 25)].join('\n');
const outcome = ({ sentences, old }: Round, changed: number): string => (changed ? t('grammar.changed', { count: changed }) : t(old ? 'grammar.nothingNew' : 'grammar.nothing', { count: sentences.length }));
const moved = ({ kind, from, to, now, edits }: Change, by: number): Change => ({ kind, from: from + by, to: to + by, now, edits: edits.map((edit) => ({ ...edit, from: edit.from + by, to: edit.to + by })) });

/** What would stand there, with what is new about it, or what is gone if there is nothing new. */
function shown(old: string, now: string): Node {
  const words = compared(old, now);
  const only = words.some(({ is }) => is === 'new') ? words.filter(({ is }) => is !== 'gone') : words;
  return h('span', null, ...only.flatMap(({ text, is }, i) => [i > 0 && ' ', is === 'there' ? text : h(is === 'new' ? 'b' : 's', null, text)]));
}
