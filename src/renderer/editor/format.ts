// What the buttons and the keyboard commands can do to text, in either format.
import type { EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { isHeading, type Para, type ParaStyle } from '../../shared/rich';
import { activeMarks, isRich, paraAt, richField, setParas, toggleMark, type TextRange } from './richtext';
import { isTex, latexFormatter } from './latex';
import { markdownFormatter } from './markdown';

export type InlineStyle = 'bold' | 'italic' | 'underline' | 'strike' | 'code' | 'highlight';
export type BlockStyle = 'body' | 'h1' | 'h2' | 'h3' | 'quote' | 'bullet' | 'number';

export interface Formatter {
  inline(view: EditorView, ranges: readonly TextRange[], style: InlineStyle): void;
  block(view: EditorView, ranges: readonly TextRange[], style: BlockStyle): void;
  indent(view: EditorView, ranges: readonly TextRange[], by: 1 | -1): void;
  activeInline(state: EditorState): Set<InlineStyle>;
  activeBlock(state: EditorState): BlockStyle;
}

const blockOf = (para: Para): BlockStyle =>
  para.list ?? (['h1', 'h2', 'h3', 'quote'].includes(para.style) ? (para.style as BlockStyle) : 'body');

const richFormatter: Formatter = {
  inline: toggleMark,
  block(view, ranges, style) {
    const rich = view.state.field(richField);
    const doc = view.state.doc;
    const all = ranges.flatMap(({ from, to }) => rich.lines.slice(doc.lineAt(from).number - 1, doc.lineAt(to).number));
    const target = style !== 'body' && all.every((para) => blockOf(para) === style) ? 'body' : style;
    setParas(view, ranges, (para) => {
      const { align, rest } = para;
      if (target === 'bullet' || target === 'number') return { style: isHeading(para) ? 'body' : para.style, list: target, level: para.list ? para.level : 0, align, rest };
      return { style: target as ParaStyle, align, rest };
    });
  },
  indent(view, ranges, by) {
    setParas(view, ranges, (para) => ({ ...para, level: Math.max(0, Math.min(8, (para.level ?? 0) + by)), numId: undefined }));
  },
  activeInline: (state) => new Set(activeMarks(state).map((m) => m.mark) as InlineStyle[]),
  activeBlock: (state) => blockOf(paraAt(state, state.selection.main.head)),
};

export const formatterFor = (state: EditorState): Formatter => (isRich(state) ? richFormatter : isTex(state) ? latexFormatter : markdownFormatter);

/** The selection, or the word the cursor is in. Empty when there is neither. */
export function targetRanges(state: EditorState, onLetter: boolean): TextRange[] {
  const ranges = state.selection.ranges.filter((r) => !r.empty).map(({ from, to }) => ({ from, to }));
  if (ranges.length) return ranges;
  const { head } = state.selection.main;
  const word = state.wordAt(head);
  // In normal mode the cursor stands on a letter, and otherwise between two of them.
  return [word && (onLetter ? word.from <= head : word.from < head) && word.to > head ? { from: word.from, to: word.to } : { from: head, to: head }];
}
