// The foot of the page, where a note in a Word document is written. The text stays above it, with
// the place that the note is about in sight. What is written goes into the document at once.
import { isolateHistory } from '@codemirror/commands';
import { Transaction, type Text } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import type { DocObject } from '../../shared/document';
import { t } from '../../shared/i18n';
import type { Settings } from '../../shared/options';
import { createEditor } from '../editor/editor';
import { pointAt } from '../editor/grammar';
import { metaField, richField, setObject } from '../editor/richtext';
import { undoIn } from '../editor/twins';
import { noteKind, noteMarks, noteNumbers, noteOf } from '../formats/notes';
import type { Checker } from '../spelling';
import { h } from './dom';

export interface FootHost {
  settings(): Settings;
  checker: Checker;
  /** Keys that work everywhere. */
  key(event: KeyboardEvent): boolean;
  /** Here is an editor that needs everything that the others have. */
  equip(view: EditorView): void;
  drop(view: EditorView): void;
  /** Somebody has done something in it. */
  changed(): void;
  /** Back to the text, at the mark of the note, and writing on if that is what somebody did when they left it. */
  back(view: EditorView, at: number | undefined, writing: boolean): void;
}
interface Open {
  /** The text that the note belongs to. */
  main: EditorView;
  id: string;
  /** The note as it was, and the text around its mark. */
  before: DocObject;
  text: Text;
  /** It has just been put in. */
  fresh: boolean;
  writing: boolean;
}

export class Foot {
  readonly dom: HTMLElement;
  /** Where the note is written, as long as somebody writes it. */
  view?: EditorView;
  private open?: Open;
  private readonly title = h('span.foot-name');
  private readonly frame = h('div.editor.is-docx');

  constructor(private readonly host: FootHost) {
    this.dom = h('section.foot', { hidden: true },
      h('header.foot-tag', { onmousedown: (event: Event) => event.preventDefault() }, this.title,
        h('button.word', { tabIndex: -1, onclick: () => this.close() }, h('kbd', null, 'esc'), t('notes.back'))),
      this.frame);
  }

  get isOpen(): boolean {
    return !!this.open;
  }

  show(main: EditorView, id: string, { fresh = false, writing = false } = {}): void {
    const { host } = this;
    this.close(true);
    const meta = main.state.field(metaField);
    const { spans } = main.state.field(richField);
    const before = meta.objects[id];
    const { text, lines, spans: looks, objects } = noteOf(meta, before);
    const [number, mark] = [noteNumbers(spans, meta.objects).get(id) ?? '', noteMarks(spans, meta.objects).find(({ value }) => value === id)];
    this.title.textContent = t(`notes.${noteKind(before)}`, { number });
    this.dom.setAttribute('aria-label', this.title.textContent);
    this.dom.hidden = false;
    this.open = { main, id, before, text: main.state.doc, fresh, writing };
    // A note is small, and needs nothing that helps with finding the way in a long text.
    const settings = (): Settings => ({ ...host.settings(), number: false, relativenumber: false, cursorline: false, typewriter: false, focus: 'off' });
    const view: EditorView = createEditor(this.frame, { format: 'docx', note: true, text, rich: { lines, spans: looks }, meta: { font: meta.font, size: Math.round(meta.size * 0.84), paragraphs: 'space', gap: 0, objects }, hint: text ? undefined : t('notes.write') }, {
      settings, checker: host.checker, key: (event) => host.key(event),
      changed: (changed) => {
        if (changed && this.view === view) this.tell();
        host.changed();
      },
    });
    this.view = view;
    host.equip(view);
    view.dispatch({ selection: { anchor: view.state.doc.length } });
    if (mark) {
      main.dispatch({ selection: { anchor: writing ? mark.to : mark.from } });
      pointAt(main, { from: mark.from, to: mark.to });
      // It may have ended up under the foot, which has just come.
      requestAnimationFrame(() => this.open?.id === id && main.dispatch({ effects: EditorView.scrollIntoView(mark.from) }));
    }
  }

  /** What is written here is a part of the document from the first letter. */
  private tell(): void {
    const { main, id, before } = this.open!;
    const { state } = this.view!;
    const { lines, spans } = state.field(richField);
    main.dispatch({
      effects: setObject.of({ id, object: { ...before, note: { text: state.doc.toString(), lines, spans, objects: state.field(metaField).objects } } }),
      annotations: Transaction.addToHistory.of(false), userEvent: 'format.note',
    });
  }

  /** `quietly`: somebody is on the way to somewhere else already. */
  close(quietly = false): void {
    const { open, view, host } = this;
    if (!open || !view) return;
    const { main, id, before, fresh } = open;
    this.open = this.view = undefined;
    const now = main.state.field(metaField).objects[id];
    pointAt(main, null);
    if (fresh && !now?.note?.text.trim()) {
      // Nothing was written, so there is nothing to refer to.
      const mark = noteMarks(main.state.field(richField).spans, main.state.field(metaField).objects).find(({ value }) => value === id);
      if (main.state.doc.eq(open.text)) undoIn(main);
      else if (mark) main.dispatch({ changes: { from: mark.from, to: mark.to }, userEvent: 'delete' });
    } else if (!fresh && now && now !== before) {
      // All that has been done to it can be undone at once.
      main.dispatch({ effects: setObject.of({ id, object: before }), annotations: Transaction.addToHistory.of(false) });
      main.dispatch({ effects: setObject.of({ id, object: now }), annotations: isolateHistory.of('full'), userEvent: 'format.note' });
    }
    this.dom.hidden = true;
    host.drop(view);
    view.destroy();
    this.frame.replaceChildren();
    if (quietly) return;
    const { from } = noteMarks(main.state.field(richField).spans, main.state.field(metaField).objects).find(({ value }) => value === id) ?? {};
    host.back(main, from, open.writing);
  }
}
