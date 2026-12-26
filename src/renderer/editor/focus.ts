// Help with staying in the text: dimming what you are not writing on, and keeping
// the line you are on in the middle of the window.
import { EditorState, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, layer, RectangleMarker, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import type { Settings } from '../../shared/options';
import { OBJECT } from '../../shared/rich';
import { isRich } from './richtext';

const dimLine = Decoration.line({ class: 'fw-dim' });
const dimText = Decoration.mark({ class: 'fw-dim' });

/** The lines of the paragraph: one in DOC, everything up to the next empty line in Markdown. */
export function paragraphLines(state: EditorState, pos: number): { first: number; last: number } {
  const { doc } = state;
  const { number } = doc.lineAt(pos);
  if (isRich(state)) return { first: number, last: number };
  const empty = (n: number) => doc.line(n).text.trim() === '';
  if (empty(number)) return { first: number, last: number };
  let first = number;
  let last = number;
  while (first > 1 && !empty(first - 1)) first--;
  while (last < doc.lines && !empty(last + 1)) last++;
  return { first, last };
}

const ABBREVIATIONS = /(?:^|[\s(])(?:t\.ex|bl\.a|d\.v\.s|dvs|m\.m|m\.fl|o\.s\.v|osv|f\.d|f\.ö|t\.o\.m|fr\.o\.m|kl|nr|ca|resp|jfr|prof|dr|s\.k|e\.g|i\.e|cf|vs|viz|mr|mrs|ms|st|s|p|pp|vol|kap|fig|no|ed|eds|red|övers)\.$/i;
/** Theodor W. Adorno. */
const INITIAL = /(?:^|[\s(.])\p{Lu}\.$/u;

/** The sentences of a paragraph, one after the other, with the space after each of them. */
export function sentencesOf(text: string): { from: number; to: number }[] {
  const found: { from: number; to: number }[] = [];
  let from = 0;
  for (const match of text.matchAll(/[.!?…]+["”’»)]*\s+/g)) {
    const end = match.index + match[0].length;
    const upTo = text.slice(from, match.index + 1);
    if (ABBREVIATIONS.test(upTo) || INITIAL.test(upTo) || !/[\p{Lu}\d"”“’‘»(–—-]/u.test(text[end] ?? 'A')) continue;
    found.push({ from, to: end });
    from = end;
  }
  if (from < text.length || !found.length) found.push({ from, to: text.length });
  return found;
}
/** The sentence around a position, within its line. */
export const sentenceAt = (text: string, at: number): { from: number; to: number } => sentencesOf(text).findLast(({ from }) => from <= at)!;

function dim(view: EditorView, unit: 'paragraph' | 'sentence'): DecorationSet {
  const { state } = view;
  const { doc, selection } = state;
  const { first } = paragraphLines(state, selection.main.from);
  const { last } = paragraphLines(state, selection.main.to);
  const out: Range<Decoration>[] = [];
  for (const { from, to } of view.visibleRanges) {
    for (let pos = from; pos <= to; ) {
      const line = doc.lineAt(pos);
      if (line.number < first || line.number > last) out.push(dimLine.range(line.from));
      else if (unit === 'sentence' && selection.main.empty) {
        const here = doc.lineAt(selection.main.head);
        if (line.number !== here.number) out.push(dimLine.range(line.from));
        else {
          const sentence = sentenceAt(line.text, selection.main.head - line.from);
          if (sentence.from > 0) out.push(dimText.range(line.from, line.from + sentence.from));
          if (line.from + sentence.to < line.to) out.push(dimText.range(line.from + sentence.to, line.to));
        }
      }
      pos = line.to + 1;
    }
  }
  return Decoration.set(out);
}

export function focusOn(unit: Settings['focus']): Extension {
  if (unit === 'off') return [];
  const wanted: 'paragraph' | 'sentence' = unit;
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = dim(view, wanted);
      }
      update(update: ViewUpdate) {
        if (update.docChanged || update.selectionSet || update.viewportChanged) this.decorations = dim(update.view, wanted);
      }
    },
    { decorations: (plugin) => plugin.decorations },
  );
}

/** How close to the edges of the window the row may come that you are on. It is never right at them, so there is always something around it to see, and the first row has all of the space above it. */
export const margins = (view: EditorView): { top: number; bottom: number } => ({ top: view.documentPadding.top + 24, bottom: view.scrollDOM.clientHeight * 0.18 });

/** Keeps the current line in the middle, as the carriage of a typewriter does. */
export function typewriterScroll(on: boolean): Extension {
  if (!on) return EditorView.scrollMargins.of(margins);
  return [
    EditorState.transactionExtender.of((tr) =>
      (tr.docChanged || tr.selection) && !tr.isUserEvent('select.pointer')
        ? { effects: EditorView.scrollIntoView(tr.newSelection.main.head, { y: 'center' }) }
        : null,
    ),
    EditorView.theme({ '.cm-content': { paddingTop: '42vh !important', paddingBottom: '52vh !important' } }),
  ];
}

/** A band behind the row you are on: the row on the screen, not the whole paragraph. */
export function currentLine(on: boolean): Extension {
  if (!on) return [];
  return layer({
    above: false,
    class: 'fw-band',
    update: (update) => update.docChanged || update.selectionSet || update.geometryChanged || update.viewportChanged,
    markers(view) {
      const { head, assoc } = view.state.selection.main;
      let at = view.coordsAtPos(head, assoc < 0 ? -1 : 1) ?? view.coordsAtPos(head);
      if (!at) return [];
      // The mark of a note is small and raised, so the letter before it tells where the row is.
      const before = Math.max(0, head - 1);
      if (view.state.sliceDoc(before, head + 1).includes(OBJECT)) for (const other of [view.coordsAtPos(head, -1), view.coordsAtPos(before, -1)]) {
        if (other && other.bottom > at.top && other.top < at.bottom && other.bottom - other.top > at.bottom - at.top) at = other;
      }
      const outer = view.scrollDOM.getBoundingClientRect();
      const text = view.contentDOM.getBoundingClientRect();
      const numbers = view.dom.querySelector('.fw-numbers')?.getBoundingClientRect();
      const { scaleX, scaleY } = view;
      // As tall as an ordinary row, or as the letters when they are larger. The editor's own
      // idea of an ordinary row comes from the first short line, which may be a heading.
      const row = parseFloat(getComputedStyle(view.contentDOM).lineHeight) || view.defaultLineHeight;
      const height = Math.max(row, (at.bottom - at.top) / scaleY);
      const middle = ((at.top + at.bottom) / 2 - outer.top) / scaleY + view.scrollDOM.scrollTop;
      const left = ((numbers ? numbers.right - 46 : text.left - 14) - outer.left) / scaleX;
      return [new RectangleMarker('fw-band-row', left, middle - height / 2, (text.right - outer.left) / scaleX + 14 - left, height)];
    },
  });
}
