// What has changed since the text was saved, shown in the text itself. What is new has a colour
// behind it, and what is gone stands where it was, struck out.
import { StateEffect, StateField, type EditorState, type Extension, type Range, type Text } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { differences, type Difference } from '../../shared/changes';
import { OBJECT, PAGE_BREAK, SOFT_BREAK } from '../../shared/rich';

interface Shown {
  /** The text as it was. */
  before: string;
  found: Difference[];
  marks: DecorationSet;
}
/** Compares with this. Nothing puts it away. */
const compare = StateEffect.define<string | null>();
const again = StateEffect.define<null>();

const SIGNS = new RegExp(`[${OBJECT}${PAGE_BREAK}]`, 'g');
class Gone extends WidgetType {
  /** `whole`: paragraphs that have a line of their own. `replaced`: there is something else right after it. */
  constructor(private readonly text: string, private readonly whole: boolean, private readonly replaced: boolean) {
    super();
  }
  eq(other: Gone): boolean {
    return other.text === this.text && other.whole === this.whole && other.replaced === this.replaced;
  }
  toDOM(): HTMLElement {
    const text = this.text.replace(SIGNS, '▭').replaceAll(SOFT_BREAK, ' ');
    const struck = (words: string) => {
      const dom = document.createElement('del');
      dom.className = 'fw-gone';
      dom.textContent = words;
      return dom;
    };
    const dom = document.createElement('span');
    if (this.whole) {
      dom.className = 'fw-gone-lines';
      dom.append(...text.split('\n').map((line) => (line.trim() ? struck(line.trimEnd()) : document.createElement('br'))));
    } else {
      // The spaces around the words are not worth striking out.
      const [, before, words, after] = /^([ \t]*)([^]*?)([ \t]*)$/.exec(text.replace(/[ \t]*\n\s*/g, ' ¶ '))!;
      dom.append(before, struck(words), after || (this.replaced ? '\u2009' : ''));
    }
    return dom;
  }
  ignoreEvent(): boolean {
    return false;
  }
}
/** A place where one paragraph has become two. */
class Break extends WidgetType {
  eq(): boolean {
    return true;
  }
  toDOM(): HTMLElement {
    const dom = document.createElement('ins');
    dom.className = 'fw-added';
    dom.textContent = '¶';
    return dom;
  }
}
const added = Decoration.mark({ class: 'fw-added' });
const divided = Decoration.widget({ widget: new Break(), side: 1 });

function build(before: string, doc: Text): Shown {
  const now = doc.toString();
  const found = differences(before, now);
  const marks: Range<Decoration>[] = [];
  for (const { fromA, toA, fromB, toB } of found) {
    const [gone, came] = [before.slice(fromA, toA), now.slice(fromB, toB)];
    if (came.trim()) marks.push(added.range(fromB + came.length - came.trimStart().length, toB - came.length + came.trimEnd().length));
    else if (came.includes('\n')) marks.push(divided.range(fromB));
    else if (came) marks.push(added.range(fromB, toB));
    if (!gone.trim() && !gone.includes('\n')) continue;
    // Whole paragraphs, with the end of a line either after them or before them.
    const line = doc.lineAt(fromB);
    const above = fromB === line.from && (!fromA || before[fromA - 1] === '\n') && gone.endsWith('\n');
    const below = fromB === line.to && gone.startsWith('\n') && (toA === before.length || before[toA] === '\n');
    const whole = !!gone.trim() && (above || below);
    // They hang on to the line before them. If they had a place of their own between two lines, the
    // editor (6.44.4) would never get to the end of the first one when somebody writes there.
    const first = whole && !fromB;
    // The end of a line that is still there does not count.
    const text = !whole ? gone : above ? gone.slice(0, -1) : gone.slice(1);
    marks.push(Decoration.widget({ widget: new Gone(text, whole, !!came.trim()), side: whole && !first ? 1 : -1, block: first }).range(whole && above && !first ? fromB - 1 : fromB));
  }
  return { before, found, marks: Decoration.set(marks, true) };
}

const field = StateField.define<Shown | null>({
  create: () => null,
  update(shown, tr) {
    for (const effect of tr.effects) {
      if (effect.is(compare)) return effect.value === null ? null : build(effect.value, tr.newDoc);
      if (effect.is(again) && shown) return build(shown.before, tr.newDoc);
    }
    if (!shown || !tr.docChanged) return shown;
    const at = (pos: number) => tr.changes.mapPos(pos, 1);
    return { ...shown, found: shown.found.map((each) => ({ ...each, fromB: at(each.fromB), toB: at(each.toB) })), marks: shown.marks.map(tr.changes) };
  },
  provide: (self) => EditorView.decorations.from(self, (shown) => shown?.marks ?? Decoration.none),
});
/** While somebody writes, what is there moves along. When they stop for a moment, it is compared again. */
const follow = ViewPlugin.fromClass(class {
  private timer: ReturnType<typeof setTimeout> | undefined;
  constructor(private readonly view: EditorView) {}
  update({ docChanged, state }: ViewUpdate): void {
    if (!docChanged || !state.field(field)) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.view.dispatch({ effects: again.of(null) }), 150);
  }
  destroy(): void {
    clearTimeout(this.timer);
  }
});
export const changesShown: Extension = [field, follow];

/** What is different from the text that it is compared with, if it is. */
export const changesIn = (state: EditorState): { gone: string; came: string; at: number }[] | undefined => {
  const shown = state.field(field, false);
  return shown?.found.map(({ fromA, toA, fromB, toB }) => ({ gone: shown.before.slice(fromA, toA), came: state.sliceDoc(fromB, toB), at: fromB }));
};
export const compareWith = (view: EditorView, before: string | null): void => {
  if (before !== null || view.state.field(field)) view.dispatch({ effects: compare.of(before) });
};
