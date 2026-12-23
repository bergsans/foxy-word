// A text as somebody reads it, one sentence at a time: without the stars of Markdown, the
// commands of LaTeX and the marks of footnotes. And the way back from there to the document.
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';
import type { Change } from '../../shared/grammar/sieve';
import { OBJECT, PAGE_BREAK } from '../../shared/rich';
import { sentencesOf } from './focus';
import { closing, isTex } from './latex';
import { isRich, richField } from './richtext';
import { outsideLatex } from './spelling';

export interface Sentence {
  text: string;
  /** Where each character of it is in the document. */
  at: number[];
  /** Characters that have to stay as they are, such as those of code. */
  fixed: ReadonlySet<number>;
}

/** What is not read is `gone`. A formula is a `sign`: something that stands where a word could stand. */
interface Part {
  from: number;
  to: number;
  as: 'gone' | 'fixed' | 'sign';
}
interface Block {
  from: number;
  to: number;
  parts: Part[];
}

const BLOCK = /^(?:Paragraph|ATXHeading\d|SetextHeading\d|TableCell)$/;
const GONE = /Mark$|^(?:Image|LinkTitle|LinkLabel|HTMLTag|Comment|ProcessingInstruction)$/;

function blocksOf(state: EditorState, from: number, to: number): Block[] {
  const { doc } = state;
  const blocks: Block[] = [];
  if (isRich(state)) {
    const { lines, spans } = state.field(richField);
    for (let n = doc.lineAt(from).number; n <= doc.lineAt(to).number; n++) {
      const line = doc.line(n);
      if (lines[n - 1]?.style === 'code' || lines[n - 1]?.style === 'block') continue;
      const parts: Part[] = spans.filter((span) => span.mark === 'code' && span.from < line.to && span.to > line.from).map((span) => ({ from: span.from, to: span.to, as: 'fixed' }));
      for (const { index } of line.text.matchAll(new RegExp(`[${OBJECT}${PAGE_BREAK}]`, 'g'))) parts.push({ from: line.from + index, to: line.from + index + 1, as: 'gone' });
      blocks.push({ from: line.from, to: line.to, parts });
    }
  } else if (isTex(state)) {
    const outside = outsideLatex(doc);
    for (let n = 1, open = false; n <= doc.lines; n++) {
      const line = doc.line(n);
      const alone = /^\s*\\(?:part|chapter|(?:sub)*section|(?:sub)?paragraph|title|author|date|caption|begin|end|label|maketitle)\b/.test(line.text);
      if (!line.text.trim()) open = false;
      else if (open && !alone && !/^\s*\\item\b/.test(line.text)) blocks[blocks.length - 1].to = line.to;
      else {
        blocks.push({ from: line.from, to: line.to, parts: [] });
        open = !alone;
      }
    }
    // A note is read by itself, and the sentence that it stands in without it.
    for (const block of [...blocks]) for (const { index, 0: note } of doc.sliceString(block.from, block.to).matchAll(/\\footnote(?:text)?(?:\[[^\]]*\])?\{/g)) {
      const end = closing(doc.sliceString(block.from, block.to), index + note.length - 1);
      if (end < 0) continue;
      block.parts.push({ from: block.from + index, to: block.from + end + 1, as: 'gone' });
      blocks.push({ from: block.from + index + note.length, to: block.from + end, parts: [] });
    }
    for (const block of blocks) {
      for (const [start, end] of outside) {
        if (start >= block.to || end <= block.from) continue;
        const command = doc.sliceString(start, Math.min(end, start + 60));
        const sign = /^(?:\$|\\[([]|\\(?:ref|eqref|pageref|cite[a-z]*|includegraphics|verb|url)\b)/.test(command);
        block.parts.push({ from: start, to: end, as: sign ? 'sign' : 'gone' });
      }
      for (const { index, 0: found } of doc.sliceString(block.from, block.to).matchAll(/\\\\|\\-|\\(?=[&%#_{}$,;: ])|(?<!\\)[{}]/g)) block.parts.push({ from: block.from + index, to: block.from + index + found.length, as: 'gone' });
    }
  } else {
    let block: Block | undefined;
    (ensureSyntaxTree(state, to, 500) ?? syntaxTree(state)).iterate({ from, to, enter({ name, from: start, to: end, node }) {
      if (BLOCK.test(name)) blocks.push((block = { from: start, to: end, parts: [] }));
      else if (!block || start >= block.to) return true;
      else if (GONE.test(name)) block.parts.push({ from: start, to: end, as: 'gone' });
      else if (name === 'Escape') block.parts.push({ from: start, to: start + 1, as: 'gone' });
      else if (name === 'URL') block.parts.push({ from: start, to: end, as: /^(?:Link|Image)$/.test(node.parent?.name ?? '') ? 'gone' : 'sign' });
      else if (/^(?:InlineCode|Autolink|Entity)$/.test(name)) block.parts.push({ from: start, to: end, as: 'fixed' });
      return true;
    } });
    for (const each of blocks) for (const { index, 0: note } of doc.sliceString(each.from, each.to).matchAll(/\[\^[^\]\s]+\]/g)) each.parts.push({ from: each.from + index, to: each.from + index + note.length, as: 'gone' });
  }
  return blocks.filter((block) => block.from <= to && block.to >= from);
}

/** The sentences between two places, or all of them. Those that are too short to have any grammar are left out. */
export function sentencesIn(state: EditorState, from = 0, to = state.doc.length): Sentence[] {
  const found: Sentence[] = [];
  for (const block of blocksOf(state, from, to)) {
    const raw = state.doc.sliceString(block.from, block.to);
    const as = new Array<Part['as'] | undefined>(raw.length);
    for (const kind of ['fixed', 'gone', 'sign'] as const) for (const part of block.parts) if (part.as === kind) as.fill(kind, Math.max(0, part.from - block.from), Math.max(0, part.to - block.from));
    const tex = isTex(state);
    /** A line may end anywhere in Markdown and LaTeX, and LaTeX has more kinds of space than one. */
    const isSpace = (i: number) => raw[i] === '\n' || (tex && (raw[i] === '~' || (/[,;:]/.test(raw[i]) && raw[i - 1] === '\\')));
    let text = '';
    const at: number[] = [];
    const fixed: number[] = [];
    for (let i = 0; i < raw.length; i++) {
      if (as[i] === 'gone' || (as[i] === 'sign' && as[i - 1] === 'sign')) continue;
      if (as[i]) fixed.push(text.length);
      text += as[i] === 'sign' ? 'X' : isSpace(i) ? ' ' : raw[i];
      at.push(block.from + i);
    }
    for (const sentence of sentencesOf(text)) {
      const said = text.slice(sentence.from, sentence.to);
      const start = sentence.from + (said.length - said.trimStart().length);
      const one: Sentence = { text: said.trim(), at: at.slice(start, start + said.trim().length), fixed: new Set(fixed.filter((i) => i >= start).map((i) => i - start)) };
      const words = one.text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
      if (words < 3 || words > 150 || one.at[one.at.length - 1] < from || one.at[0] > to) continue;
      found.push(one);
    }
  }
  return found;
}

/** Where a change is in the document, and what has to be done there. Nothing, if something stands in the way that cannot be seen in the sentence. */
export function inDocument(state: EditorState, { text, at, fixed }: Sentence, { from, to, edits }: Change): { from: number; to: number; changes: { from: number; to: number; insert: string }[] } | undefined {
  const changes: { from: number; to: number; insert: string }[] = [];
  for (const edit of edits) {
    if (edit.from === edit.to) {
      const before = edit.insert.endsWith(' ') || edit.from === 0;
      const place = before ? at[edit.from] : at[edit.from - 1] + 1;
      if (place === undefined) return undefined;
      changes.push({ from: place, to: place, insert: edit.insert });
      continue;
    }
    for (let i = edit.from; i < edit.to; i++) if (fixed.has(i)) return undefined;
    const [start, end] = [at[edit.from], at[edit.to - 1] + 1];
    if (end - start !== edit.to - edit.from || state.sliceDoc(start, end).replace(/[\n~]/g, ' ') !== text.slice(edit.from, edit.to)) return undefined;
    // Only the letters that differ are changed, so that the word keeps its form.
    const old = text.slice(edit.from, edit.to);
    const shortest = Math.min(old.length, edit.insert.length);
    let [same, last] = [0, 0];
    while (same < shortest && old[same] === edit.insert[same]) same++;
    while (last < shortest - same && old[old.length - 1 - last] === edit.insert[edit.insert.length - 1 - last]) last++;
    changes.push({ from: start + same, to: end - last, insert: edit.insert.slice(same, edit.insert.length - last) });
  }
  return { from: at[from], to: at[Math.max(from, to - 1)] + 1, changes };
}

// ---------------------------------------------------------------- the words that somebody is asked about

interface Pointed {
  from: number;
  to: number;
  /** Only until somebody does something. */
  briefly?: boolean;
}
const asked = StateEffect.define<Pointed | null>();
const mark = Decoration.mark({ class: 'fw-asked' });
const field = StateField.define<{ marks: DecorationSet; briefly?: boolean }>({
  create: () => ({ marks: Decoration.none }),
  update(now, tr) {
    for (const { value } of tr.effects.filter((effect) => effect.is(asked))) return { marks: value && value.to > value.from ? Decoration.set(mark.range(value.from, value.to)) : Decoration.none, briefly: value?.briefly };
    if (now.briefly && (tr.docChanged || tr.selection)) return { marks: Decoration.none };
    return tr.docChanged ? { ...now, marks: now.marks.map(tr.changes) } : now;
  },
  provide: (self) => EditorView.decorations.from(self, ({ marks }) => marks),
});
export const askedAbout: Extension = field;
export const pointAt = (view: EditorView, place: Pointed | null): void => {
  if (place || view.state.field(field).marks.size) view.dispatch({ effects: asked.of(place) });
};
