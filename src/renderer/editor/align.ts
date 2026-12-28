// To the left, in the middle, to the right, or straight on both sides: the same commands in every
// format. The same one once more takes it away again.
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import type { ChangeSpec, EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import type { Align } from '../../shared/rich';
import { alignedAt, alignTag, environmentFor, IN_HEADING, inHeading, latexAligned, markdownAligned, retag, type Aligned } from '../formats/aligned';
import { isTex } from './latex';
import { ground } from './pictures';
import { isRich, paraAt, richField, setParas, type TextRange } from './richtext';

const alignedTexts = (state: EditorState): Aligned[] => (isTex(state) ? latexAligned : markdownAligned)(state.doc);

/** What has its tags on lines of their own, with Markdown between them. Without empty lines everything is HTML. */
export function wideIn(state: EditorState): Aligned[] {
  const pieces = isTex(state) ? [] : alignedTexts(state);
  if (!pieces.length) return [];
  const tree = ensureSyntaxTree(state, state.doc.length, 1000) ?? syntaxTree(state);
  return pieces.filter(({ open, close }) => {
    const node = tree.topNode.childAfter(open.from);
    return node?.name !== 'HTMLBlock' || node.from > open.to || node.to < close.from;
  });
}

/** How the text stands where the cursor is. */
export function alignmentAt(state: EditorState): Align | undefined {
  const { head } = state.selection.main;
  if (isRich(state)) return paraAt(state, head).align;
  const line = state.doc.lineAt(head);
  return alignedAt(alignedTexts(state), line.from, line.to)?.align ?? (isTex(state) ? inHeading(line.text)?.align : undefined);
}

export function align(view: EditorView, ranges: readonly TextRange[], wanted: Align): void {
  if (isRich(view.state)) alignRich(view, ranges, wanted);
  else if (isTex(view.state)) alignLatex(view, ranges, wanted);
  else alignMarkdown(view, ranges, wanted);
}

function alignRich(view: EditorView, ranges: readonly TextRange[], wanted: Align): void {
  const { doc } = view.state;
  const { lines } = view.state.field(richField);
  const paras = ranges.flatMap(({ from, to }) => lines.slice(doc.lineAt(from).number - 1, doc.lineAt(to).number)).filter(({ style }) => style !== 'block');
  const next = wanted === 'left' || paras.every(({ align: now }) => now === wanted) ? undefined : wanted;
  setParas(view, ranges, (para) => (para.style === 'block' ? para : { ...para, align: next, rest: para.rest?.replace(/<w:jc\b[^>]*>/, '') }), ground(view, ranges));
}

// ---------------------------------------------------------------- Markdown

interface Item extends TextRange {
  align?: Align;
  /** HTML with its alignment in it, without any empty lines. */
  tight?: Aligned;
  /** It has no place of its own on the line. */
  still?: boolean;
}

function alignMarkdown(view: EditorView, ranges: readonly TextRange[], wanted: Align): void {
  const { state } = view;
  const { doc } = state;
  const text = doc.toString();
  const wide = wideIn(state);
  const items: Item[] = [];
  const tree = ensureSyntaxTree(state, doc.length, 1000) ?? syntaxTree(state);
  const blocks: { name: string; from: number; to: number }[] = [];
  for (let node = tree.topNode.firstChild; node; node = node.nextSibling) blocks.push({ name: node.name, from: doc.lineAt(node.from).from, to: doc.lineAt(node.to).to });
  for (const tight of alignedTexts(state)) {
    const block = wide.includes(tight) ? undefined : blocks.find(({ from, to }) => from <= tight.open.from && to >= tight.close.from);
    if (block) items.push({ from: block.from, to: block.to, align: tight.align, tight });
  }
  const isTag = (from: number) => wide.some(({ open, close }) => open.from === from || close.from === from);
  for (const { name, from, to } of blocks) {
    if (items.some((item) => item.from === from)) continue;
    // An element of HTML goes on until the next empty line, so several tags can be in one.
    const lines = name === 'HTMLBlock' ? Array.from({ length: doc.lineAt(to).number - doc.lineAt(from).number + 1 }, (_, i) => doc.line(doc.lineAt(from).number + i)) : [{ from, to }];
    for (const line of lines) if (name !== 'HTMLBlock' || !isTag(line.from)) items.push({ from: line.from, to: line.to, align: alignedAt(wide, line.from, line.to)?.align, still: /^(?:Frontmatter|HorizontalRule)$/.test(name) });
  }
  items.sort((a, b) => a.from - b.from);

  const spots = ranges.map(({ from, to }) => ({ from: doc.lineAt(from).from, to: doc.lineAt(to).to }));
  const touched = ({ from, to }: TextRange) => spots.some((spot) => spot.from <= to && spot.to >= from);
  let chosen = items.filter((item) => !item.still && touched(item));
  if (!chosen.length) {
    // On one of the tags, or between them.
    const around = alignedAt(wide, spots[0].from, spots[0].to);
    if (around) chosen = items.filter(({ from, to }) => from >= around.open.from && to <= around.close.to);
    if (!chosen.length) return onEmptyLine(view, spots[0], around, wanted);
  }
  const next = wanted === 'left' || chosen.every((item) => item.align === wanted) ? undefined : wanted;

  const changes: ChangeSpec[] = [];
  for (const { tight, from, to } of chosen) {
    if (!tight) continue;
    const { open, close, name } = tight;
    const tag = text.slice(open.from, open.to);
    if (!next && doc.lineAt(from).number === doc.lineAt(to).number) {
      // With everything on one line, there is nothing left for the tags to say.
      const heading = /^h(\d)$/.exec(name);
      changes.push({ from: open.from, to: open.to, insert: heading ? `${'#'.repeat(Number(heading[1]))} ` : '' }, { from: close.from, to: close.to });
    } else if (name === 'center') changes.push({ from: open.from, to: open.to, insert: next ? alignTag(next) : '<div>' }, { from: close.from, to: close.to, insert: '</div>' });
    else changes.push({ from: open.from, to: open.to, insert: retag(tag, next) });
  }

  // Those that share their tags with what is changed get new ones, and so do neighbours that stand the same way.
  const loose = chosen.filter(({ tight }) => !tight);
  const holds = ({ open, close }: Aligned) => ({ from, to }: Item) => from >= open.to && to <= close.from;
  const beside = loose.flatMap((item) => [items[items.indexOf(item) - 1], items[items.indexOf(item) + 1]]).filter((item) => item && !item.tight && next && item.align === next);
  const affected = wide.filter((piece) => [...loose, ...beside].some((item) => holds(piece)(item) && alignedAt(wide, item.from, item.to) === piece));
  const parts: (Item & { wants?: Align })[] = [
    ...items.map((item) => ({ ...item, wants: item.tight ? undefined : chosen.includes(item) ? next : affected.some((piece) => holds(piece)(item)) ? item.align : undefined })),
    ...wide.filter((piece) => !affected.includes(piece)).flatMap(({ open, close }) => [open, close]),
  ].sort((a, b) => a.from - b.from);
  for (let i = 0; loose.length && i <= parts.length; i++) {
    const [before, after] = [parts[i - 1], parts[i]] as [typeof parts[number] | undefined, typeof parts[number] | undefined];
    const [from, to] = [before?.to ?? 0, after?.from ?? doc.length];
    const tags = before?.wants === after?.wants ? [] : [...(before?.wants ? ['</div>'] : []), ...(after?.wants ? [alignTag(after.wants)] : [])];
    if (!tags.length && !affected.some(({ open, close }) => (open.from >= from && open.to <= to) || (close.from >= from && close.to <= to))) continue;
    const insert = after ? `${before ? '\n\n' : ''}${tags.map((tag) => `${tag}\n\n`).join('')}` : `${tags.map((tag) => `\n\n${tag}`).join('')}\n`;
    if (insert !== text.slice(from, to)) changes.push({ from, to, insert });
  }
  if (changes.length) view.dispatch({ changes, scrollIntoView: true, userEvent: 'format.paragraph' });
}

/** What is written here next is to stand that way. */
function onEmptyLine(view: EditorView, { from, to }: TextRange, around: Aligned | undefined, wanted: Align): void {
  const { doc } = view.state;
  if (around) {
    const [first, last] = wanted === 'left' || around.align === wanted ? ['', ''] : [alignTag(wanted), '</div>'];
    const insert = first && `${first}\n\n\n\n${last}`;
    return view.dispatch({ changes: { from: around.open.from, to: around.close.to, insert }, selection: { anchor: around.open.from + (first ? first.length + 2 : 0) }, userEvent: 'format.paragraph' });
  }
  if (wanted === 'left' || doc.sliceString(from, to).trim()) return;
  const { number } = doc.lineAt(from);
  const [above, below] = [number - 1, number + 1].map((n) => (n >= 1 && n <= doc.lines && doc.line(n).text.trim() ? '\n' : ''));
  const lead = `${above}${alignTag(wanted)}\n\n`;
  view.dispatch({ changes: { from, to, insert: `${lead}\n\n</div>${below}` }, selection: { anchor: from + lead.length }, scrollIntoView: true, userEvent: 'format.paragraph' });
}

// ---------------------------------------------------------------- LaTeX

function alignLatex(view: EditorView, ranges: readonly TextRange[], wanted: Align): void {
  const { doc } = view.state;
  let [first, last] = [doc.lineAt(ranges[0].from), doc.lineAt(ranges[ranges.length - 1].to)];
  const begins = doc.toString().search(/\\begin\{document\}/);
  if (begins >= 0 && first.from <= begins) return;
  const change = (changes: ChangeSpec, anchor?: number) => view.dispatch({ changes, selection: anchor === undefined ? undefined : { anchor }, scrollIntoView: true, userEvent: 'format.paragraph' });

  const heading = first.number === last.number ? inHeading(first.text) : undefined;
  if (heading) {
    const how = heading.align === wanted ? undefined : Object.keys(IN_HEADING).find((name) => IN_HEADING[name] === wanted);
    return change({ from: first.from + heading.at, to: first.from + heading.to, insert: how ? `\\${how} ` : '' });
  }
  const around = alignedTexts(view.state).findLast(({ open, close }) => doc.lineAt(open.from).from <= first.from && doc.lineAt(close.to).to >= last.to);
  const name = around?.align === wanted ? undefined : environmentFor(wanted);
  if (around) {
    const { open, close } = around;
    if (name) return change([{ from: open.from, to: open.to, insert: `\\begin{${name}}` }, { from: close.from, to: close.to, insert: `\\end{${name}}` }]);
    // The lines that the commands were alone on go with them.
    const wholeLine = ({ from, to }: TextRange, before: boolean) => {
      const line = doc.lineAt(from);
      const alone = line.text.trim() === doc.sliceString(from, to);
      return !alone ? { from, to } : before ? { from: line.from, to: Math.min(doc.length, line.to + 1) } : { from: Math.max(0, line.from - 1), to: line.to };
    };
    return change([wholeLine(open, true), wholeLine(close, false)]);
  }
  if (!name) return;
  if (first.number === last.number && !first.text.trim()) return change({ from: first.from, to: first.to, insert: `\\begin{${name}}\n\n\\end{${name}}` }, first.from + `\\begin{${name}}\n`.length);
  // The whole paragraph, however many lines it is written on.
  const joins = (n: number) => n >= 1 && n <= doc.lines && /\S/.test(doc.line(n).text) && !/^\s*\\(?:begin|end|item|part|chapter|(?:sub)*section|paragraph|maketitle)\b/.test(doc.line(n).text);
  if (joins(first.number)) while (joins(first.number - 1)) first = doc.line(first.number - 1);
  if (joins(last.number)) while (joins(last.number + 1)) last = doc.line(last.number + 1);
  change([{ from: first.from, insert: `\\begin{${name}}\n` }, { from: last.to, insert: `\n\\end{${name}}` }]);
}
