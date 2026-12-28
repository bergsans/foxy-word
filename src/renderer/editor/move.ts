// Moves a paragraph past the ones beside it, or a heading with everything under it past other
// headings. They change places, and what stands between them, such as a blank line, stays between
// them.
import { isolateHistory } from '@codemirror/commands';
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import type { EditorState, StateEffect, Text } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import type { SyntaxNode } from '@lezer/common';
import { swapped } from '../../shared/rich';
import { alignedAt } from '../formats/aligned';
import { wideIn } from './align';
import { isTex } from './latex';
import { notesIn } from './notes';
import { headingsOf } from './outline';
import { isRich, resetRich, richField } from './richtext';

interface Piece {
  from: number;
  to: number;
  /** What it is in Markdown. */
  name?: string;
}
/** What is to be moved, what it changes places with, and what is on the other sides of the two. */
interface Pair {
  own: Piece;
  other: Piece;
  above?: Piece;
  below?: Piece;
}

const isEmpty = (doc: Text, n: number): boolean => !doc.line(n).text.trim();
/** From a row of neighbours, those from `first` to `last` are to be moved. */
function pair(all: Piece[], first: number, last: number, times: number): Pair | undefined {
  const joined = (a: number, b: number): Piece => ({ from: all[a].from, to: all[b].to, name: a === b ? all[a].name : undefined });
  const [near, far] = times > 0 ? [last + 1, Math.min(all.length - 1, last + times)] : [Math.max(0, first + times), first - 1];
  if (near > far) return undefined;
  return { own: joined(first, last), other: joined(near, far), above: all[Math.min(first, near) - 1], below: all[Math.max(last, far) + 1] };
}

/** In DOC every line is a paragraph. */
function inRich({ doc }: EditorState, from: number, to: number, times: number): Pair | undefined {
  const all: Piece[] = [];
  for (let n = 1; n <= doc.lines; n++) if (doc.line(n).length) all.push(doc.line(n));
  const [first, last] = [all.findIndex((line) => line.to >= from), all.findLastIndex((line) => line.from <= to)];
  return first < 0 || last < first ? undefined : pair(all, first, last, times);
}

/** These stay where they are, and nothing goes past them. */
const WALL = /^\s*\\(?:documentclass|maketitle\b|(?:begin|end)\{document\})/;
/** Lines that are something by themselves, with no empty line around them. */
const ALONE = /^\s*\\(?:(?:part|chapter|(?:sub)*section|(?:sub)?paragraph)\*?(?:\[[^\]]*\])?\{.*\}|(?:begin|end)\{)/;
const ITEM = /^\s*\\item\b/;
interface Run extends Piece {
  wall?: boolean;
  item?: boolean;
  /** How many environments it opens but does not close, or closes but has not opened. */
  opens: number;
  closes: number;
}
function runsOf(doc: Text): Run[] {
  const runs: Run[] = [];
  for (let n = 1, open = false; n <= doc.lines; n++) {
    const line = doc.line(n);
    if (isEmpty(doc, n)) {
      open = false;
      continue;
    }
    const [wall, item] = [WALL.test(line.text), ITEM.test(line.text)];
    const alone = wall || ALONE.test(line.text);
    if (!open || alone || item) runs.push({ from: line.from, to: line.to, wall, item, opens: 0, closes: 0 });
    const run = runs[runs.length - 1];
    run.to = line.to;
    open = !alone;
    for (const [, what] of line.text.replace(/(?<!\\)%.*$/, '').matchAll(/\\(begin|end)\{(?!document\})/g)) {
      if (what === 'begin') run.opens++;
      else if (run.opens) run.opens--;
      else run.closes++;
    }
  }
  return runs;
}
/** In LaTeX there are empty lines between paragraphs, and an environment is one thing for whoever is outside it. */
function inLatex({ doc }: EditorState, from: number, to: number, times: number): Pair | undefined {
  const runs = runsOf(doc);
  /** From here in one direction, as far as it takes for everything that is opened to be closed. */
  const whole = (i: number, step: 1 | -1, end = i): number | undefined => {
    for (let depth = 0; runs[i] && !runs[i].wall; i += step) {
      const { opens, closes } = runs[i];
      const [first, then] = step > 0 ? [closes, opens] : [opens, closes];
      if (first > depth) return undefined; // The end of what it is in.
      depth += then - first;
      if (!depth && (i - end) * step >= 0) return i;
    }
    return undefined;
  };
  let [first, last] = [runs.findIndex((run) => run.to >= from), runs.findLastIndex((run) => run.from <= to)];
  if (first < 0 || last < first) return undefined;
  for (;;) {
    // What begins or ends an environment takes all of it along.
    const down = whole(first, 1, last);
    const up = down === undefined ? whole(last, -1, first) : undefined;
    if (down === undefined && up === undefined) {
      if (!first || runs[first].wall || runs[last].wall) return undefined;
      first--; // It ends one thing and begins another.
      continue;
    }
    [first, last] = [up ?? first, down ?? last];
    let all: [number, number][] = [[first, last]];
    for (let i = last + 1, end: number | undefined; (end = whole(i, 1)) !== undefined; i = end + 1) all.push([i, end]);
    let own = 0;
    for (let i = first - 1, end: number | undefined; (end = whole(i, -1)) !== undefined; i = end - 1, own++) all.unshift([end, i]);
    let most = own;
    // In a list, everything up to the next item belongs to the one before it.
    if (all.some(([i]) => runs[i].item)) {
      const items = all.map((_, i) => i).filter((i) => !i || runs[all[i][0]].item);
      [own, most] = [own, own].map((at) => items.findLastIndex((i) => i <= at));
      all = items.map((i, at) => [all[i][0], all[(items[at + 1] ?? all.length) - 1][1]]);
    }
    // Something that is alone in what it is in moves together with that.
    if (all.length > 1 || !runs[first - 1]?.opens || !runs[last + 1]?.closes) return pair(all.map(([a, b]) => ({ from: runs[a].from, to: runs[b].to })), own, most, times);
    first--;
    last++;
  }
}

/** What stands in the middle, or to the right, with the tags around it. */
interface Group extends Piece {
  name: 'HTMLBlock';
  inside: SyntaxNode[];
}
/** In Markdown, items in a list change places with each other, and otherwise whole paragraphs, lists and tables. */
function inMarkdown(state: EditorState, from: number, to: number, times: number): Pair | undefined {
  const { doc } = state;
  const children = (node: SyntaxNode | Group): SyntaxNode[] => {
    if ('inside' in node) return node.inside;
    const found: SyntaxNode[] = [];
    for (let child = node.firstChild; child; child = child.nextSibling) if (!/Mark$|^Frontmatter$/.test(child.name)) found.push(child);
    return found;
  };
  const wide = wideIn(state);
  const grouped = (nodes: SyntaxNode[]): (SyntaxNode | Group)[] => {
    const found: (SyntaxNode | Group)[] = [];
    const groups = new Map<object, Group>();
    for (const node of nodes) {
      const around = wide.find(({ open, close }) => open.from <= node.from && close.to >= node.to);
      if (!around) found.push(node);
      else if (!groups.has(around)) found.push(groups.set(around, { name: 'HTMLBlock', from: around.open.from, to: around.close.to, inside: [] }).get(around)!);
      if (around && node.from > around.open.from && node.to < around.close.to) groups.get(around)!.inside.push(node);
    }
    return found;
  };
  /** The number or the dash stays where it is, so that a list goes on counting from the beginning. */
  const piece = (node: SyntaxNode | Group, top: boolean): Piece => {
    if (node.name === 'ListItem' && !('inside' in node)) {
      const mark = node.getChild('ListMark');
      const start = mark ? mark.to + /^[ \t]*/.exec(doc.sliceString(mark.to, node.to))![0].length : node.from;
      return { from: Math.min(start, node.to), to: node.to, name: node.name };
    }
    return top ? { from: doc.lineAt(node.from).from, to: doc.lineAt(node.to).to, name: node.name } : { from: node.from, to: node.to, name: node.name };
  };
  const tree = ensureSyntaxTree(state, doc.length, 500) ?? syntaxTree(state);
  let found: Pair | undefined;
  for (let node: SyntaxNode | Group | undefined = tree.topNode, inside = false; node; inside = true) {
    let all: (SyntaxNode | Group)[] = children(node);
    if (!inside) {
      // What the notes at the end say belongs to the whole text, so the rest of it stays above them.
      const notes = all.findLastIndex(({ name }) => name !== 'NoteDefinition') + 1;
      const end = notes ? doc.lineAt(all[notes - 1].to).to : -1;
      if (to <= end) all = all.slice(0, notes);
      else if (from > end) all = all.slice(notes);
      all = grouped(all as SyntaxNode[]);
    }
    const first = all.findIndex((child) => doc.lineAt(child.to).to >= from);
    const last = all.findLastIndex((child) => doc.lineAt(child.from).from <= to);
    if (first < 0 || last < first) break;
    // Something that is alone in what it is in moves together with that.
    if (all.length > last - first + 1 || !inside) found = pair(all.map((child) => piece(child, !inside)), first, last, times);
    if (first !== last) break;
    const within = /^(?:BulletList|OrderedList|Blockquote)$/;
    node = 'inside' in all[first] || within.test(all[first].name) ? all[first] : all[first].name === 'ListItem' ? children(all[first]).find((child) => within.test(child.name) && doc.lineAt(child.from).from <= from && doc.lineAt(child.to).to >= to) : undefined;
  }
  return found;
}

// ---------------------------------------------------------------- a heading, and everything under it

/** Where the last section ends. What is after that belongs to the whole text: notes, references, and the end of a LaTeX document. */
function endOfSections(state: EditorState, last: number): number {
  const { doc } = state;
  if (isRich(state)) return doc.length;
  if (isTex(state)) {
    const at = doc.sliceString(last).search(/^[ \t]*\\(?:end\{document\}|appendix\b|bibliography\{|printbibliography\b|begin\{thebibliography\})/m);
    return at < 0 ? doc.length : last + at;
  }
  let end = doc.length;
  for (const { from, to } of notesIn(state).notes.reverse()) {
    if (from < last || doc.sliceString(to, end).trim()) break;
    end = from;
  }
  return end;
}

/** Nothing, when somebody is not on a heading. `null`, when there is nowhere for it to go. */
function bySections(state: EditorState, at: number, times: number): Pair | null | undefined {
  const { doc } = state;
  const all = headingsOf(state);
  const line = doc.lineAt(at);
  // The line under a heading may be a part of it.
  const own = all.findIndex(({ at: from }) => from === line.from || (/^\s*(?:=+|-+)\s*$/.test(line.text) && doc.lineAt(from).to + 1 === line.from));
  if (own < 0) return undefined;
  const { level } = all[own];
  const wide = isRich(state) ? [] : wideIn(state);
  /** A heading that stands in the middle begins with the tag before it. */
  const start = (i: number): number => {
    if (!all[i]) return endOfSections(state, all[all.length - 1].at);
    const around = alignedAt(wide, all[i].at);
    return around && !doc.sliceString(around.open.to, all[i].at).trim() ? around.open.from : all[i].at;
  };
  /** The next heading that is as large as this one, or larger. */
  const next = (i: number): number => {
    let n = i + 1;
    while (n < all.length && all[n].level > level) n++;
    return n;
  };
  const before = (i: number): number => all.findLastIndex((heading, n) => n < i && heading.level <= level);
  const piece = (from: number, to: number): Piece => ({ from, to: from + doc.sliceString(from, to).trimEnd().length });

  const after = next(own);
  let to = times > 0 ? after : own;
  for (let i = 0; i < Math.abs(times); i++) {
    if (times > 0) {
      // Past one of the same size, or into the next chapter, where it comes first.
      if (to < all.length) to = next(to);
      continue;
    }
    const above = before(to);
    if (above < 0) break;
    // Out of the chapter that it is in, if there is another one before that to go to.
    const chapter = all[above].level < level ? all[all.findLastIndex((heading, n) => n < above && heading.level < level)] : undefined;
    if (all[above].level < level && !(chapter && chapter.level >= all[above].level)) break;
    to = above;
  }
  if (to === (times > 0 ? after : own)) return null;
  const section = piece(start(own), start(after));
  const other = times > 0 ? piece(start(after), start(to)) : piece(start(to), start(own));
  // What several sections share cannot be cut in two.
  const cuts = ({ from, to }: Piece) => wide.some(({ open, close }) => (open.from < from && close.to > from) || (open.from < to && close.to > to));
  return cuts(section) || cuts(other) ? null : { own: section, other };
}

// ----------------------------------------------------------------

/** Whether there has to be an empty line between the two, or the second one would become a part of the first. */
const runTogether = (above?: Piece, below?: Piece): boolean =>
  (/^(?:Paragraph|BulletList|OrderedList|Blockquote|Table|HTMLBlock|LinkReference)$/.test(above?.name ?? '') && below?.name === 'Paragraph')
  || (above?.name === 'Paragraph' && /^(?:CodeBlock|SetextHeading\d|OrderedList|HTMLBlock)$/.test(below?.name ?? ''));

/** Whether somebody is on a heading, which takes everything under it along. */
export const isOnHeading = (state: EditorState): boolean => state.selection.main.empty && bySections(state, state.selection.main.head, 1) !== undefined;

/** So many steps down, or up when it is negative. False when there is nowhere to go. */
export function movePast(view: EditorView, times: number): boolean {
  const { state } = view;
  const { doc } = state;
  const { from, to: end, anchor, head } = state.selection.main;
  // A selection of whole lines may end where the next one begins.
  const to = end > from && doc.lineAt(end).from === end ? end - 1 : end;
  const find = isRich(state) ? inRich : isTex(state) ? inLatex : inMarkdown;
  const section = end === from ? bySections(state, from, times) : undefined;
  const found = section === undefined ? find(state, from, to, times) : section;
  if (!found) return false;
  const { own, other, above, below } = found;
  const [first, second] = times > 0 ? [own, other] : [other, own];
  const text = ({ from, to }: Piece) => doc.sliceString(from, to);
  let between = doc.sliceString(first.to, second.from);
  const joint = (from: number, to: number, one?: Piece, two?: Piece) => (runTogether(one, two) && !/\n[ \t>]*\n/.test(doc.sliceString(from, to)) ? '\n' : '');
  between = joint(first.to, second.from, second, first) + between;
  // A heading that is underlined has to have an empty line above it.
  if (section && !isRich(state) && !/^\s*[#\\]/.test(text(first)) && !/\n[ \t]*\n/.test(between)) between = `\n${between}`;
  const [before, after] = [above ? joint(above.to, first.from, above, second) : '', below ? joint(second.to, below.from, first, below) : ''];
  const effects: StateEffect<unknown>[] = isRich(state) ? [resetRich.of(swapped(state.field(richField), doc, first, second))] : [];
  const passed = `${before}${text(other)}${between}`;
  // Whoever is in it goes along, to the same place in it.
  const start = times > 0 ? own.from + passed.length : other.from + before.length;
  const along = (pos: number) => Math.max(0, start + Math.min(pos, own.to) - own.from);
  view.dispatch({
    changes: times > 0
      ? [{ from: own.from, insert: passed }, { from: own.to, to: other.to, insert: after }]
      : [{ from: other.from, to: own.from, insert: before }, { from: own.to, insert: `${between}${text(other)}${after}` }],
    selection: { anchor: along(anchor), head: along(head) },
    effects, annotations: isolateHistory.of('full'), userEvent: 'move.paragraph', scrollIntoView: true,
  });
  return true;
}
