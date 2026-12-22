// From ink to text. A PDF knows where each letter stands, but not what it belongs to. This
// finds the lines, the columns, the paragraphs, the headings, the lists, the notes and the
// tables again, the way a reader does: by looking at sizes, edges and gaps.
//
// It knows nothing about PDF files, only about pieces of text on a page. Lengths are in points,
// and y grows downwards.

export interface Face {
  name: string;
  bold: boolean;
  italic: boolean;
  mono: boolean;
  /** Made for formulas. */
  math: boolean;
  caps?: boolean;
}
/** Text in one typeface on one line. */
export interface Piece {
  text: string;
  x: number;
  /** Where the letters stand. */
  y: number;
  width: number;
  size: number;
  face: Face;
  link?: string;
  /** Pieces that were written after each other have the same number. */
  run: number;
  /** There was a space before it. */
  apart?: boolean;
}
export interface Picture {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface Page {
  width: number;
  height: number;
  pieces: Piece[];
  pictures: Picture[];
}

/** A stretch of text that looks the same all the way. */
export interface Span {
  text: string;
  bold?: boolean;
  italic?: boolean;
  mono?: boolean;
  caps?: boolean;
  math?: boolean;
  /** Raised or lowered. */
  shift?: 'up' | 'down';
  link?: string;
  /** The text of a note that hangs here. */
  note?: Span[];
  /** A line ends here, though the paragraph does not. */
  break?: boolean;
}
export type Block =
  | { kind: 'text'; page: number; spans: Span[]; align?: 'center' | 'right'; indented?: boolean }
  | { kind: 'title'; page: number; spans: Span[] }
  /** `label` is the number as it is written, with its full stop. */
  | { kind: 'heading'; page: number; level: number; spans: Span[]; number?: string; label?: string }
  | { kind: 'item'; page: number; spans: Span[]; list: 'bullet' | 'number'; level: number; label: string }
  | { kind: 'quote'; page: number; spans: Span[] }
  | { kind: 'code'; page: number; lines: string[] }
  | { kind: 'formula'; page: number; spans: Span[]; number?: string }
  | { kind: 'table'; page: number; rows: Span[][][]; align: ('l' | 'c' | 'r')[] }
  | { kind: 'picture'; page: number; name: string; width: number }
  | { kind: 'contents'; page: number };
export interface Layout {
  blocks: Block[];
  /** The size of ordinary text. */
  size: number;
  /** Paragraphs have space between them, and not an indent. */
  spaced: boolean;
  /** The white around the text: left, top, right, bottom. */
  margins: [number, number, number, number];
  /** Pages without any text at all, which are most likely pictures of paper. */
  empty: number[];
  /** It is a book, with chapters that have numbers. */
  chapters: boolean;
}

interface Line {
  pieces: Piece[];
  x0: number;
  x1: number;
  y: number;
  size: number;
  page: number;
  /** Which column it stands in, and how far that goes. */
  column: string;
  left: number;
  right: number;
  /** The table it belongs to, if any. */
  table?: number;
}
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const median = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
/** The value that this part of all the others lie below. */
const share = (values: number[], part: number): number => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * part))];
/** The value that covers the most, when values that are close count as the same. */
function common(values: [value: number, weight: number][], step = 0.5): number {
  const counts = new Map<number, number>();
  for (const [value, weight] of values) counts.set(Math.round(value / step), (counts.get(Math.round(value / step)) ?? 0) + weight);
  return ([...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0) * step;
}
/** Asked for over and over again, so it is only put together once. */
const texts = new WeakMap<Piece[], string>();
function textOf({ pieces }: { pieces: Piece[] }): string {
  let text = texts.get(pieces);
  if (text === undefined) texts.set(pieces, (text = joinPieces(pieces).map((s) => s.text).join('')));
  return text;
}
const plain = (spans: Span[]): string => spans.map((s) => s.text).join('');

// ---------------------------------------------------------------- lines

/** Puts pieces that stand on the same line together, from left to right. */
function rowsOf(pieces: Piece[]): Piece[][] {
  const rows: { y: number; size: number; pieces: Piece[] }[] = [];
  // The large ones first, so that small raised letters find a line to belong to.
  for (const piece of [...pieces].sort((a, b) => b.size - a.size || a.y - b.y)) {
    const own = rows.filter((row) => (Math.abs(row.y - piece.y) < Math.max(1, row.size * 0.12)) || (piece.size < row.size * 0.86 && piece.y > row.y - row.size * 0.75 && piece.y < row.y + row.size * 0.35));
    const row = own.sort((a, b) => Math.abs(a.y - piece.y) - Math.abs(b.y - piece.y))[0];
    if (row) row.pieces.push(piece);
    else rows.push({ y: piece.y, size: piece.size, pieces: [piece] });
  }
  return rows.sort((a, b) => a.y - b.y).map((row) => row.pieces.sort((a, b) => a.x - b.x));
}

/**
 * Parts of a row that have more than a word's space between them. When a line is stretched to
 * fill a narrow column, the space between two words can be wider than the one between two
 * columns. What was written in one go is therefore held together a good deal longer.
 */
function chunksOf(row: Piece[], wide: number): Piece[][] {
  const out: Piece[][] = [];
  let last: Piece | undefined;
  for (const piece of row) {
    if (!piece.text.trim()) continue;
    const gap = last ? piece.x - (last.x + last.width) : Infinity;
    const size = last ? Math.min(piece.size, last.size) : piece.size;
    if (gap > wide * (last?.run === piece.run ? 2.6 : 1) * Math.max(5, size)) out.push([piece]);
    else out[out.length - 1].push(piece);
    if (!last || piece.x + piece.width > last.x + last.width) last = piece;
  }
  return out;
}
interface Chunk {
  pieces: Piece[];
  x0: number;
  x1: number;
  y: number;
  size: number;
}
const chunk = (pieces: Piece[]): Chunk => {
  const size = common(pieces.map((p) => [p.size, p.text.trim().length || 0.1]), 0.1);
  return { pieces, x0: Math.min(...pieces.map((p) => p.x)), x1: Math.max(...pieces.map((p) => p.x + p.width)), y: median(pieces.filter((p) => p.size > size * 0.9).map((p) => p.y)) || pieces[0].y, size };
};

/** Where the white stripe between two columns is, if there are any. */
function gutter(chunks: Chunk[], left: number, right: number): number | undefined {
  const width = right - left;
  if (width < 180 || chunks.length < 8) return undefined;
  const size = common(chunks.map((c) => [c.size, c.x1 - c.x0]), 0.5) || 10;
  let best: { x: number; score: number } | undefined;
  for (let x = left + width * 0.2; x < right - width * 0.2; x += 1.5) {
    const crossing = chunks.filter((c) => c.x0 < x - 2.5 && c.x1 > x + 2.5).length;
    if (crossing > chunks.length * 0.3) continue;
    const [before, after] = [chunks.filter((c) => c.x1 <= x + 2.5), chunks.filter((c) => c.x0 >= x - 2.5)];
    if (before.length < 4 || after.length < 4) continue;
    // A line or two may stick out.
    const [edge, start] = [share(before.map((c) => c.x1), 0.93), share(after.map((c) => c.x0), 0.07)];
    // In columns most of the text stands in long lines. In a table it does not.
    const full = (some: Chunk[], from: number, to: number) => sum(some.map((c) => (c.x1 - c.x0) ** 2)) / sum(some.map((c) => c.x1 - c.x0)) / Math.max(1, to - from);
    if (full(before, share(before.map((c) => c.x0), 0.05), edge) < 0.55 || full(after, start, share(after.map((c) => c.x1), 0.95)) < 0.55) continue;
    if (sum(before.map((c) => c.x1 - c.x0)) < 12 * size * 4 || start - edge < Math.min(7, size * 0.6)) continue;
    // Both of them have to be there at the same height, for a good part of the way.
    const beside = before.filter((c) => after.some((d) => Math.abs(c.y - d.y) < size * 1.5)).length;
    if (beside < 3) continue;
    const score = start - edge - crossing * 2;
    if (!best || score > best.score) best = { x: (edge + start) / 2, score };
  }
  return best?.x;
}

/** The lines of a page in the order in which they are read. */
function linesOf(pieces: Piece[], page: number, left: number, right: number, depth = 0, column = `${page}`): Line[] {
  const rows = rowsOf(pieces.filter((p) => p.text.trim()));
  const chunks = rows.flatMap((row) => chunksOf(row, 0.6).map(chunk));
  const at = depth < 3 ? gutter(chunks, left, right) : undefined;
  if (at === undefined) {
    return rows.map((row) => {
      const { x0, x1, y, size } = chunk(row);
      return { pieces: row, x0, x1, y, size, page, column, left, right };
    });
  }
  const out: Line[] = [];
  let sides: [Piece[], Piece[]] = [[], []];
  let band = 0;
  const flush = () => {
    band++;
    const [before, after] = sides;
    const inner = (some: Piece[], from: number, to: number, side: string) => some.length ? linesOf(some, page, from, to, depth + 1, `${column}${side}${band}`) : [];
    const edge = Math.max(left, ...before.map((p) => p.x + p.width));
    const start = Math.min(right, ...after.map((p) => p.x));
    out.push(...inner(before, left, Math.min(edge, at), 'a'), ...inner(after, Math.max(start, at), right, 'b'));
    sides = [[], []];
  };
  for (const row of rows) {
    const parts = chunksOf(row, 0.6).map(chunk);
    // Something that goes across both columns, such as a title, divides what is above from what is below.
    const sidesOf = new Map<number, number>();
    const across = parts.some((c) => c.x0 < at - 4 && c.x1 > at + 4) || parts.some((c) => c.pieces.some(({ run, x }) => {
      const side = x < at ? 1 : 2;
      sidesOf.set(run, (sidesOf.get(run) ?? 0) | side);
      return sidesOf.get(run) === 3;
    }));
    if (across) {
      flush();
      const { x0, x1, y, size } = chunk(row);
      out.push({ pieces: row, x0, x1, y, size, page, column, left, right });
    } else for (const part of parts) sides[part.x0 >= at - 4 ? 1 : 0].push(...part.pieces);
  }
  flush();
  return out;
}

// ---------------------------------------------------------------- what stands on every page

const NUMBER = /^[\s–—\-|·•.\[(]*(?:(?:page|sida|sid\.|s\.|p\.|seite)\s*)?(\d{1,4}|[ivxlc]{1,7})(?:\s*(?:\/|of|av|\()\s*\d{1,4}\)?)?[\s–—\-|·•.\])]*$/i;
/** Running heads and page numbers belong to the paper and not to the text. */
/** With a number first or last. */
const PAGED = [/^(\d{1,4})\s+\S/, /\S\s+(\d{1,4})$/];
function runningLines(pages: Page[]): Set<Piece> {
  const out = new Set<Piece>();
  const edges = pages.map(({ pieces, height }) => {
    const rows = rowsOf(pieces.filter((p) => p.text.trim())).map((row) => ({ row, ...chunk(row), text: textOf({ pieces: row }).trim() }));
    // On a page with only a few lines, they are what the page is about.
    if (rows.length < 4) return rows.filter((it) => (rows.length > 1 && NUMBER.test(it.text)) || PAGED.some((where) => where.test(it.text))).map((it) => ({ ...it, apart: true, edge: it.y > height * 0.8 || it.y < height * 0.13 }));
    const step = median(rows.slice(1).map((row, i) => row.y - rows[i].y));
    return [...rows.slice(0, 2), ...rows.slice(-2)].filter((row, i, all) => all.indexOf(row) === i).map((it) => {
      const at = rows.indexOf(it);
      const edge = it.y < height * 0.13 || it.y > height * 0.87;
      // It stands by itself, or together with one more, at the top or at the bottom of what is on the page.
      const inwards = at < 2 ? 1 : -1;
      const wide = (from: number) => !!rows[from + inwards] && Math.abs(rows[from + inwards].y - rows[from].y) > Math.max(it.size * 1.5, step * 1.2);
      const outermost = at === 0 || at === rows.length - 1;
      return { ...it, apart: wide(at) || (outermost && edge && wide(at + inwards)), edge };
    });
  });
  const shape = (text: string) => text.replace(/\d+/g, '#').replace(/\s+/g, ' ').toLowerCase();
  const heights: number[] = [];
  const drop = ({ row, y }: { row: Piece[]; y: number }) => {
    row.forEach((piece) => out.add(piece));
    heights.push(y);
  };
  edges.forEach((rows, i) => {
    for (const it of rows) {
      const others = edges.filter((_, j) => j !== i && Math.abs(j - i) <= 6);
      const like = (how: (text: string) => string) => others.filter((some) => some.some((o) => Math.abs(o.y - it.y) < 4 && how(o.text) === how(it.text))).length;
      const same = like(shape);
      // The last line of a table can look like the last line of the next one, but for its numbers.
      if (it.text && ((pages.length > 2 && same >= 2 && (it.apart || like((text) => text) >= 2)) || (it.apart && NUMBER.test(it.text) && (it.edge || same > 0)))) drop(it);
    }
  });
  // "2 CHAPTER 1. THE HAT": the number is that of the page, and follows it through the book.
  const usual = common(pages.flatMap((page) => page.pieces).map((p) => [p.size, p.text.trim().length]), 0.25);
  const numbered = edges.flatMap((rows, i) => rows.flatMap((it) => {
    if (!it.apart || !it.edge || it.size > usual * 1.03 || it.row.every((p) => p.face.bold)) return [];
    return PAGED.flatMap((where) => where.exec(it.text)?.[1] ?? []).map((number) => ({ it, page: i, by: Number(number) - i }));
  }));
  for (const { it, page, by } of numbered) {
    // With only two pages there is nobody to ask, but the number of the page itself.
    const sure = pages.length > 2 ? numbered.some((other) => other.page !== page && other.by === by) : by === 1 && it.text.endsWith(` ${page + 1}`);
    if (sure && !out.has(it.row[0])) drop(it);
  }
  // The name of the chapter changes, but it stands where the others stood.
  for (const it of edges.flat()) if (it.apart && !out.has(it.row[0]) && it.text.length < 90 && heights.filter((y) => Math.abs(y - it.y) < 2).length > 1) row(it);
  function row(it: { row: Piece[] }): void {
    it.row.forEach((piece) => out.add(piece));
  }
  return out;
}

// ---------------------------------------------------------------- looks inside a line

/** Pieces become spans, with the spaces that are only gaps on the paper. */
export function joinPieces(pieces: Piece[]): Span[] {
  const out: Span[] = [];
  const base = chunk(pieces);
  let end: number | undefined;
  for (const piece of pieces) {
    const { face } = piece;
    let { text } = piece;
    const said = out.length ? out[out.length - 1].text : '';
    if (end !== undefined && (piece.apart || piece.x - end > Math.min(piece.size, base.size) * 0.16) && !/\s$/.test(said) && !/^\s/.test(text)) text = ` ${text}`;
    const small = piece.size < base.size * 0.86 && text.trim();
    const shift = !small ? undefined : piece.y < base.y - base.size * 0.18 ? 'up' : piece.y > base.y + base.size * 0.08 ? 'down' : undefined;
    const span: Span = { text };
    if (face.bold) span.bold = true;
    if (face.italic) span.italic = true;
    if (face.mono) span.mono = true;
    if (face.caps) span.caps = true;
    if (face.math) span.math = true;
    if (shift) span.shift = shift;
    if (piece.link) span.link = piece.link;
    add(out, span);
    end = piece.x + piece.width;
  }
  return out;
}
const looksSame = (a: Span, b: Span): boolean =>
  !a.note && !b.note && !a.break && !b.break && a.bold === b.bold && a.italic === b.italic && a.mono === b.mono && a.caps === b.caps && a.math === b.math && a.shift === b.shift && a.link === b.link;
function add(spans: Span[], span: Span): void {
  const last = spans[spans.length - 1];
  if (last && looksSame(last, span)) last.text += span.text;
  // A space has no looks of its own.
  else if (last && !span.text.trim() && !span.note && !span.break) last.text += span.text;
  else spans.push(span);
}

// ---------------------------------------------------------------- blocks

const BULLET = /^\s*([•‣◦⁃∙▪▫■□●○◆◇▶►➢➤✓✔❖·∗*\uf0b7\uf0a7\uf0d8\uf076\uf0fc]|[-–—](?=\s))\s*/;
const COUNTED = /^\s*(\(?(?:\d{1,3}|[a-zA-Z]|[ivx]{1,5})[.)])\s+/;
const NUMBERED = /^((?:\d{1,2}|[A-Z](?=\.\d))(?:\.\d{1,2}){0,4})\.?\s+(?=\S)/;
/** Dots that lead the eye to a number at the end of the line. */
const LEADS = /(?:\.\s?){4,}\s*(?:\d[\d\s.,]*|[ivxlc]+)?$|…{2,}\s*\d+$/;
const CAPTION = /^(figure|fig\.|table|figur|tabell|bild|abbildung|tabelle|tableau|diagram)\s*\d/i;

interface Group {
  lines: Line[];
  /** Between this one and the one before. */
  gap: number;
}

/** In a manuscript from a typewriter, that typeface does not mean anything. */
function withoutTypewriter(pages: Page[]): Page[] {
  const amount = (some: Piece[]) => sum(some.map((p) => p.text.trim().length));
  const all = pages.flatMap((page) => page.pieces);
  if (amount(all.filter((p) => p.face.mono)) < amount(all) * 0.6) return pages;
  return pages.map((page) => ({ ...page, pieces: page.pieces.map((p) => (p.face.mono ? { ...p, face: { ...p.face, mono: false } } : p)) }));
}

export function analyse(given: Page[]): Layout {
  const pages = withoutTypewriter(given);
  const running = runningLines(pages);
  const empty = pages.flatMap((page, i) => (page.pieces.some((p) => /[\p{L}\p{N}]/u.test(p.text)) ? [] : [i + 1]));
  const pieces = pages.map((page) => page.pieces.filter((p) => !running.has(p) && p.text));
  const size = common(pieces.flat().map((p) => [p.size, p.text.trim().length]), 0.25) || 10;

  const all = pages.map((page, i) => {
    const own = pieces[i].filter((p) => p.text.trim());
    const left = Math.min(page.width, ...own.map((p) => p.x));
    const right = Math.max(0, ...own.map((p) => p.x + p.width));
    return linesOf(pieces[i], i + 1, left, right);
  });
  const lines = all.flat().filter((line) => textOf(line).trim());
  const ordinary = lines.filter((line) => Math.abs(line.size - size) < size * 0.08);
  const written = pieces.some((some) => some.length > 5);
  const edges = (pick: (page: Page, some: Piece[]) => number) => Math.round(share(pages.flatMap((page, i) => (pieces[i].length > (written ? 5 : 0) ? [pick(page, pieces[i].filter((p) => p.text.trim()))] : [])), 0.25) || 0);
  const [before, above] = [edges((_, some) => Math.min(...some.map((p) => p.x))), edges((_, some) => Math.min(...some.map((p) => p.y - p.size)))];
  // Pages that are not full say too much about it, so it is the fuller ones that count. And a few
  // words on a page say where the text begins, but not where it would have ended.
  const some = Math.min(before || 71, 90);
  const margins: Layout['margins'] = !written ? [some, Math.min(above || 71, 90), some, 71] : [
    before, above, edges((page, some) => page.width - Math.max(...some.map((p) => p.x + p.width))), edges((page, some) => page.height - Math.max(...some.map((p) => p.y))),
  ];

  // ---- how far apart the lines are, and how paragraphs are told apart
  const steps = ordinary.slice(1).flatMap((line, i): [number, number][] => {
    const step = line.y - ordinary[i].y;
    return line.column === ordinary[i].column && step > size * 0.8 && step < size * 2.6 ? [[step, 1]] : [];
  });
  const leading = common(steps, 0.5) || size * 1.2;
  const columns = new Map<string, { left: number; right: number }>();
  const columnOf = (line: Line) => columns.get(line.column)!;
  for (const line of lines) {
    if (columns.has(line.column)) continue;
    const body = lines.filter((l) => l.column === line.column && Math.abs(l.size - size) < size * 0.08);
    // The first place from the left where more than a few lines begin.
    const starts = body.map((l) => l.x0).sort((a, b) => a - b);
    const left = starts.find((x) => starts.filter((other) => Math.abs(other - x) < 1.5).length >= Math.max(2, body.length * 0.08));
    columns.set(line.column, body.length > 3 && left !== undefined ? { left, right: share(body.map((l) => l.x1), 0.92) } : { left: line.left, right: line.right });
  }
  const em = size;
  const indents = ordinary.filter((line, i) => i > 0 && line.x0 - columnOf(line).left > 0.7 * em && line.x0 - columnOf(line).left < 3.2 * em && !BULLET.test(textOf(line)) && !COUNTED.test(textOf(line))).length;
  const gaps = steps.filter(([step]) => step > leading * 1.25).length;
  const spaced = gaps > indents;

  const tables = findTables(lines, size, leading);

  // ---- lines into groups
  const groups: Group[] = [];
  const bold = (line: Line) => line.pieces.every((p) => !p.text.trim() || p.face.bold);
  const mono = (line: Line) => line.pieces.every((p) => !p.text.trim() || p.face.mono);
  const firstWord = (line: Line) => {
    const piece = line.pieces.find((p) => p.text.trim())!;
    const word = /^\s*\S+/.exec(piece.text)?.[0] ?? piece.text;
    return (piece.width * word.trim().length) / Math.max(1, piece.text.length);
  };
  const isCentred = (line: Line) => {
    const { left, right } = columnOf(line);
    const [before, after] = [line.x0 - left, right - line.x1];
    return before > 2 * em && after > 2 * em && Math.abs(before - after) < Math.max(em, (right - left) * 0.03);
  };
  lines.forEach((line, i) => {
    const before = lines[i - 1];
    const column = columnOf(line);
    const text = textOf(line);
    const together = before && before.column === line.column && line.y > before.y;
    const step = together ? line.y - before.y : Infinity;
    let starts = !together;
    if (together) {
      const own = Math.max(leading, line.size * 1.18);
      const room = columnOf(before).right - before.x1;
      const indent = line.x0 - before.x0;
      const forced = room > firstWord(line) + line.size * 0.35;
      starts = step > own * 1.28 || LEADS.test(textOf(before).trim()) || Math.abs(line.size - before.size) > size * 0.08 || bold(line) !== bold(before) && (forced || step > own * 1.1) || BULLET.test(text) || (COUNTED.test(text) && (forced || indent < -0.4 * em || line.x0 <= column.left + em))
        || mono(line) !== mono(before) || line.table !== before.table
        || (!isCentred(line) && indent > 0.7 * em && indent < 4 * em && !BULLET.test(textOf(before)) && !COUNTED.test(textOf(before)) && Math.abs(before.x0 - column.left) < 0.5 * em)
        || (!spaced && forced && !isCentred(line) && line.x0 - column.left > 0.7 * em);
      // A line that ends early, though the next word had fitted, has ended for good.
      if (!starts && forced && !isCentred(line) && /[.!?:;”"')\]…]\s*$/.test(textOf(before)) && line.x0 <= column.left + 0.5 * em && !spaced && indents < 2) starts = true;
    }
    if (starts) groups.push({ lines: [line], gap: step });
    else groups[groups.length - 1].lines.push(line);
  });

  // ---- notes at the foot of the page
  const notes = new Map<string, Span[]>();
  const isNote = (group: Group): RegExpExecArray | null => {
    const [first] = group.lines;
    if (first.size > size * 0.94 || first.y < pages[first.page - 1].height * 0.4) return null;
    const mark = first.pieces.find((p) => p.text.trim());
    if (!mark || !(mark.size < first.size * 0.86 || /^\s*(\d{1,3}|[*∗†‡§])\s+\S/.test(textOf(first)))) return null;
    return /^\s*(\d{1,3}|[*∗†‡§]{1,3}|[a-z])\s*/.exec(textOf(first));
  };
  const below = new Set<Group>();
  let lastNote: string | undefined;
  for (const group of groups) {
    const { page } = group.lines[0];
    const mark = isNote(group);
    if (mark) {
      lastNote = `${page} ${mark[1]}`;
      notes.set(lastNote, cutStart(paragraph(group.lines, false), mark[0].length));
      below.add(group);
    } else if (lastNote?.startsWith(`${page} `) && group.lines[0].size < size * 0.94 && groups[groups.indexOf(group) - 1] && below.has(groups[groups.indexOf(group) - 1])) {
      notes.get(lastNote)!.push({ text: ' ' }, ...paragraph(group.lines, false));
      below.add(group);
    } else lastNote = undefined;
  }
  const hung = new Set<string>();
  const hangNotes = (spans: Span[], page: number): Span[] => spans.flatMap((span) => {
    const key = `${page} ${span.text.trim()}`;
    if (span.shift !== 'up' || !notes.has(key) || hung.has(key)) return [span];
    hung.add(key);
    return [{ text: '', note: notes.get(key)! }, ...(/\s$/.test(span.text) ? [{ text: ' ' }] : [])];
  });

  // ---- which sizes are headings
  // Some documents have ordinary text in two sizes. A size that long paragraphs are written in
  // is not one for headings.
  const amounts = new Map<number, { long: number; all: number }>();
  for (const { lines: own } of groups) {
    const key = Math.round(own[0].size * 4);
    const length = sum(own.map((line) => textOf(line).length));
    const { long, all } = amounts.get(key) ?? { long: 0, all: 0 };
    amounts.set(key, { long: long + (own.length > 2 ? length : 0), all: all + length });
  }
  const isWritten = (large: number): boolean => {
    const { long, all } = amounts.get(Math.round(large * 4)) ?? { long: 0, all: 0 };
    return large < size * 1.35 && all > 400 && long > all * 0.4;
  };
  /** Names and dates under the title. */
  const under = new Set<Group>();
  let heads = groups.filter((group) => !below.has(group) && isHead(group));
  function isHead(group: Group): boolean {
    const { lines: own } = group;
    if (under.has(group)) return false;
    const text = own.map(textOf).join(' ').trim();
    const [first] = own;
    if (!/\p{L}/u.test(text) || own.length > 4 || text.length > 220 || CAPTION.test(text) || BULLET.test(text) || first.table !== undefined || own.every(mono)) return false;
    if (first.size > size * 1.12 && !isWritten(first.size)) return true;
    const ends = /[.,;:]$/.test(text) && !NUMBERED.test(text);
    const face = own.every((l) => bold(l) || l.pieces.every((p) => !p.text.trim() || p.face.caps));
    return !ends && own.length < 3 && face && first.size > size * 0.95 && (group.gap > leading * 1.12 || NUMBERED.test(text)) && first.x0 - columnOf(first).left < 1.2 * em || (face && NUMBERED.test(text) && !ends && own.length < 3 && first.size > size * 0.95);
  }
  const rank = (group: Group) => Math.round(group.lines[0].size * 2) * 2 + (bold(group.lines[0]) ? 1 : 0);
  const [top] = heads;
  const largest = Math.max(0, ...heads.map((g) => g.lines[0].size));
  // One heading on the first page that is larger than all the others is the title.
  const title = top && top.lines[0].page === 1 && top.lines[0].size === largest && largest > size * 1.15 && heads.filter((g) => g.lines[0].size > largest * 0.97).length === 1 ? top : undefined;
  for (const group of title ? groups.slice(groups.indexOf(title) + 1, groups.indexOf(title) + 6) : []) {
    const [first] = group.lines;
    if (first.page !== 1 || first.size > largest * 0.9 || !group.lines.every(isCentred) || bold(first)) break;
    under.add(group);
  }
  heads = heads.filter((group) => !under.has(group));
  const ranks = [...new Set(heads.filter((g) => g !== title).map(rank))].sort((a, b) => b - a);
  const depths = heads.filter((g) => g !== title).flatMap((g) => NUMBERED.exec(g.lines.map(textOf).join(' ').trim())?.[1].split('.').length ?? []);
  const numbered = depths.length >= 2 && depths.length >= heads.length * 0.4;

  // ---- a list of contents is made anew by whoever sets the text
  // Its rows are the headings of the document. Rows with prices at the end are something else.
  const contents = new Set<Group>();
  const letters = (text: string) => text.replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();
  const led = groups.map((group) => LEADS.test(group.lines.map(textOf).join(' ').trim()));
  if (led.some(Boolean)) {
    const said = groups.flatMap((group, i) => (led[i] ? [] : [letters(group.lines.map(textOf).join(' '))])).filter((text) => text.length > 3);
    for (let g = 0; g < groups.length; g++) {
      if (!led[g]) continue;
      const rows: Group[] = [];
      // One or two rows may be too long to have any dots.
      for (let n = g; n < groups.length && (led[n] || (/\s\d{1,4}$/.test(textOf(groups[n].lines[0]).trim()) && groups[n].lines.length === 1)); n++) rows.push(groups[n]);
      const known = rows.filter((row) => {
        const title = letters(row.lines.map(textOf).join(' ').trim().replace(/[.…\s]*(\d+|[ivxlc]+)?$/, ''));
        return title.length > 2 && said.some((text) => text.startsWith(title));
      });
      if (known.length > rows.length * 0.4) rows.forEach((row) => contents.add(row));
      g += rows.length - 1;
    }
  }

  // ---- everything in order
  const blocks: Block[] = [];
  const steps2 = [...new Set(groups.filter((g) => listMark(g)).map((g) => Math.round((g.lines[0].x0 - columnOf(g.lines[0]).left) / (0.8 * em))))].sort((a, b) => a - b);
  function listMark(group: Group): { kind: 'bullet' | 'number'; length: number; label: string } | undefined {
    const [first] = group.lines;
    const text = textOf(first);
    const dot = BULLET.exec(text);
    if (dot && text.trim().length > dot[0].trim().length) return { kind: 'bullet', length: dot[0].length, label: dot[1] };
    const count = COUNTED.exec(text);
    if (!count || isHead(group)) return undefined;
    // "A. Smith" at the start of a paragraph is a person. A list hangs, or has company.
    const hangs = group.lines.length > 1 && group.lines[1].x0 - first.x0 > 0.8 * em;
    const next = groups.some((g) => g !== group && COUNTED.test(textOf(g.lines[0])) && Math.abs(g.lines[0].x0 - first.x0) < em * 1.2 && Math.abs(g.lines[0].page - first.page) < 2);
    return hangs || next ? { kind: 'number', length: count[0].length, label: count[1] } : undefined;
  }
  let inContents = false;
  /** The code that is being put together. */
  let typed: { rows: { x: number; text: string }[]; wide: number } = { rows: [], wide: 1 };
  for (let g = 0; g < groups.length; g++) {
    const group = groups[g];
    if (below.has(group)) continue;
    const [first] = group.lines;
    const { page } = first;
    const text = group.lines.map(textOf).join(' ').trim();

    if (contents.has(group)) {
      if (!inContents) blocks.push({ kind: 'contents', page });
      inContents = true;
      continue;
    }
    inContents = false;

    // ---- tables
    if (first.table !== undefined) {
      let end = g;
      while (end < groups.length && groups[end].lines[0].table === first.table) end++;
      blocks.push({ kind: 'table', page, ...tables[first.table] });
      g = end - 1;
      continue;
    }

    if (group === title) {
      blocks.push({ kind: 'title', page, spans: paragraph(group.lines, false) });
      continue;
    }
    if (isHead(group)) {
      const spans = hangNotes(paragraph(group.lines, false), page).map(({ bold: _bold, ...span }) => span);
      const number = NUMBERED.exec(plain(spans).trim())?.[1];
      const byNumber = number && numbered ? number.split('.').length : undefined;
      blocks.push({ kind: 'heading', page, level: Math.min(4, byNumber ?? ranks.indexOf(rank(group)) + 1), spans: number ? cutStart(spans, NUMBERED.exec(plain(spans))![0].length) : spans, number, label: number && NUMBERED.exec(plain(spans))![0].trim() });
      continue;
    }
    // Code begins where it begins. What has its middle in common is a poem or a title.
    const middles = group.lines.map((l) => (l.x0 + l.x1) / 2);
    const balanced = group.lines.length > 1 && Math.max(...middles) - Math.min(...middles) < em * 0.6 && Math.max(...group.lines.map((l) => l.x0)) - Math.min(...group.lines.map((l) => l.x0)) > em * 2;
    if (balanced && group.lines.every(mono)) {
      blocks.push({ kind: 'text', page, align: 'center', spans: hangNotes(paragraph(group.lines, true), page) });
      continue;
    }
    if (group.lines.every(mono)) {
      const last = blocks[blocks.length - 1];
      const goesOn = last?.kind === 'code' && last.page === page && group.gap < leading * 2;
      if (!goesOn && group.lines.length === 1 && !/[{}();=<>]/.test(text)) {
        blocks.push({ kind: 'text', page, spans: hangNotes(paragraph(group.lines, false), page) });
        continue;
      }
      if (!goesOn) typed = { rows: [], wide: median(first.pieces.filter((p) => p.text.trim()).map((p) => p.width / p.text.length)) || first.size * 0.6 };
      if (goesOn && group.gap > leading * 1.5) typed.rows.push({ x: Infinity, text: '' });
      typed.rows.push(...group.lines.map((l) => ({ x: l.x0, text: textOf(l).trimEnd() })));
      // How far in a line begins can only be told from all of them.
      const left = Math.min(...typed.rows.map((row) => row.x));
      const code = typed.rows.map((row) => (row.text ? ' '.repeat(Math.max(0, Math.round((row.x - left) / typed.wide))) + row.text : ''));
      if (goesOn) last.lines = code;
      else blocks.push({ kind: 'code', page, lines: code });
      continue;
    }
    const mark = listMark(group);
    if (mark) {
      const step = Math.round((first.x0 - columnOf(first).left) / (0.8 * em));
      blocks.push({ kind: 'item', page, list: mark.kind, level: Math.max(0, Math.min(3, steps2.indexOf(step))), label: mark.label, spans: hangNotes(cutStart(paragraph(group.lines, false), mark.length), page) });
      continue;
    }

    const spans = hangNotes(paragraph(group.lines, group.lines.length < 8 && group.lines.slice(0, -1).every((l, i) => columnOf(l).right - l.x1 > firstWord(group.lines[i + 1]) + em)), page);
    const math = sum(spans.filter((s) => s.math).map((s) => s.text.length)) / Math.max(1, text.length);
    const equation = /\((\d{1,3}(?:\.\d{1,3})*[a-z]?)\)\s*$/.exec(text);
    const { left, right } = columnOf(first);
    const inside = group.lines.every((l) => l.x0 - left > 1.5 * em);
    if (math > 0.25 && inside && group.lines.length < 4 && !/[\p{L}]{4,}\s[\p{L}]{3,}/u.test(spans.filter((s) => !s.math).map((s) => s.text).join(''))) {
      blocks.push({ kind: 'formula', page, number: equation?.[1], spans: equation ? cutEnd(spans, equation[0].length) : spans });
      continue;
    }
    if (group.lines.every(isCentred)) blocks.push({ kind: 'text', page, align: 'center', spans });
    else if (inside && group.lines.every((l) => right - l.x1 < 0.6 * em) && group.lines.some((l) => l.x0 - left > (right - left) * 0.35)) blocks.push({ kind: 'text', page, align: 'right', spans });
    else {
      const last = blocks[blocks.length - 1];
      // The second paragraph of an item stands where the first one does.
      if (last?.kind === 'item' && inside && group.gap < leading * 1.1) last.spans.push({ text: ' ' }, ...spans);
      else if (inside && group.lines.length > 1 && group.lines.every((l) => right - l.x1 > 1.2 * em || l === group.lines[group.lines.length - 1])) blocks.push({ kind: 'quote', page, spans });
      else if (last && continues(last, first, spans, lines[lines.indexOf(first) - 1], columnOf)) join(last, spans);
      else blocks.push({ kind: 'text', page, spans, indented: first.x0 - left > 0.7 * em || undefined });
    }
  }

  // ---- pictures go after the last thing that stands above them
  pages.forEach(({ pictures, width }, i) => {
    for (const picture of pictures) {
      const above = all[i].filter((line) => line.y < picture.y + picture.height * 0.5).at(-1);
      const block: Block = { kind: 'picture', page: i + 1, name: picture.name, width: Math.min(1, picture.width / Math.max(1, width - margins[0] - margins[2])) };
      const mine = blocks.map((b, n) => [b, n] as const).filter(([b]) => b.page === i + 1);
      const near = above && mine.filter(([b]) => 'spans' in b && plain(b.spans).trim() && textOf(above).includes(plain(b.spans).trim().slice(-12))).at(-1);
      blocks.splice(near ? near[1] + 1 : above ? (mine.at(-1)?.[1] ?? blocks.length - 1) + 1 : (mine[0]?.[1] ?? blocks.length), 0, block);
    }
  });
  const made = blocks.filter((b) => !('spans' in b) || b.spans.some((s) => s.text.trim() || s.note));
  const chapters = joinChapters(made);
  return { blocks: made, size, spaced, margins, empty, chapters };
}

/** "Chapter 1" and, under it, its name. */
function joinChapters(blocks: Block[]): boolean {
  let found = 0;
  for (let i = 0; i + 1 < blocks.length; i++) {
    const [first, next] = [blocks[i], blocks[i + 1]];
    if (first.kind !== 'heading' || next.kind !== 'heading' || first.page !== next.page) continue;
    const number = /^(?:chapter|kapitel|kapitlet|capítulo|chapitre|luku)\s+(\d+)\.?$/i.exec(plain(first.spans).trim())?.[1];
    if (!number) continue;
    blocks.splice(i, 2, { ...next, level: 1, number });
    found++;
  }
  // The headings inside the chapters come after them.
  if (found) for (const block of blocks) if (block.kind === 'heading' && !(block.number && !block.number.includes('.'))) block.level = block.number ? Math.min(4, block.number.split('.').length) : Math.max(2, block.level);
  return found > 0;
}

/** A paragraph can go on in the next column or on the next page. */
function continues(last: Block, line: Line, spans: Span[], before: Line | undefined, columnOf: (line: Line) => { left: number; right: number }): boolean {
  if (!before || (last.kind !== 'text' && last.kind !== 'item') || (last.kind === 'text' && last.align)) return false;
  if (before.column === line.column && line.y > before.y) return false;
  const said = plain(last.spans).trimEnd();
  const column = columnOf(before);
  const full = column.right - before.x1 < (column.right - column.left) * 0.12;
  if (line.x0 - columnOf(line).left > 0.7 * line.size) return false;
  return !/[.!?:”"’)…]$/.test(said) || (full && /^\s*[\p{Ll}(]/u.test(plain(spans)));
}
function join(block: Block, more: Span[]): void {
  if (!('spans' in block)) return;
  const { spans } = block;
  const last = spans[spans.length - 1];
  const next = more[0];
  if (last && next && /[\p{L}][-\u00ad\u2010]$/u.test(last.text) && /^\p{Ll}/u.test(next.text)) last.text = last.text.slice(0, -1);
  else if (last && !/\s$/.test(last.text)) last.text += ' ';
  for (const span of more) add(spans, { ...span });
}

/** The lines of a paragraph as one, with words put together again that were divided. */
function paragraph(lines: Line[], keepBreaks: boolean): Span[] {
  const out: Span[] = [];
  lines.forEach((line, i) => {
    const spans = joinPieces(line.pieces);
    if (!spans.length) return;
    spans[0].text = spans[0].text.trimStart();
    spans[spans.length - 1].text = spans[spans.length - 1].text.trimEnd();
    const last = out[out.length - 1];
    if (last && i) {
      const divided = /[\p{L}][-\u00ad\u2010\u2011]$/u.test(last.text) && /^\p{Ll}/u.test(spans[0].text);
      if (keepBreaks) out.push({ text: '', break: true });
      else if (divided) last.text = last.text.slice(0, -1);
      else if (!/[\u2013\u2014\/]$/.test(last.text) || /\s[\u2013\u2014]$/.test(last.text)) last.text += ' ';
    }
    for (const span of spans) add(out, span);
  });
  return out;
}

function cutStart(spans: Span[], length: number): Span[] {
  const out = spans.map((s) => ({ ...s }));
  while (out.length && length > 0) {
    const taken = Math.min(length, out[0].text.length);
    out[0].text = out[0].text.slice(taken);
    length -= taken;
    if (!out[0].text && !out[0].note) out.shift();
    else break;
  }
  if (out[0]) out[0].text = out[0].text.trimStart();
  return out;
}
function cutEnd(spans: Span[], length: number): Span[] {
  const out = spans.map((s) => ({ ...s }));
  while (out.length && length > 0) {
    const last = out[out.length - 1];
    const taken = Math.min(length, last.text.length);
    last.text = last.text.slice(0, last.text.length - taken);
    length -= taken;
    if (!last.text) out.pop();
    else break;
  }
  return out;
}

type Table = { rows: Span[][][]; align: ('l' | 'c' | 'r')[] };
/**
 * In a table, white goes straight down through several lines. In ordinary text the spaces
 * between words are in different places on every line.
 */
function findTables(lines: Line[], size: number, leading: number): Table[] {
  const out: Table[] = [];
  const inked = (line: Line) => line.pieces.filter((p) => p.text.trim()).map((p) => [p.x, p.x + p.width] as const);
  const stripes = (some: Line[]): [from: number, to: number][] => {
    const ink = some.flatMap(inked).sort((a, b) => a[0] - b[0]);
    const gaps: [number, number][] = [];
    let end = ink[0][1];
    for (const [from, to] of ink) {
      if (from - end > size * 0.75) gaps.push([end, from]);
      end = Math.max(end, to);
    }
    return gaps;
  };
  /** Which columns of the table have something in this line. */
  const cut = (line: Line, gaps: [number, number][]): Piece[][] => {
    const cells: Piece[][] = Array.from({ length: gaps.length + 1 }, () => []);
    for (const piece of line.pieces) if (piece.text.trim()) cells[gaps.filter(([from]) => piece.x >= from - 0.5).length].push(piece);
    return cells;
  };
  for (let i = 0; i < lines.length - 1; i++) {
    const near = (a: Line, b: Line) => a.column === b.column && b.y - a.y > 0 && b.y - a.y < Math.max(leading, a.size * 1.2) * 2.3 && Math.abs(a.size - b.size) < size * 0.3;
    let end = i + 1;
    let gaps = stripes([lines[i]]);
    while (gaps.length && end < lines.length && near(lines[end - 1], lines[end])) {
      const next = stripes(lines.slice(i, end + 1));
      if (!next.length) break;
      gaps = next;
      end++;
    }
    const rows = lines.slice(i, end);
    if (rows.length < 2 || gaps.length > 13 || (rows.length < 3 && gaps.length < 2)) continue;
    const cells = rows.map((line) => cut(line, gaps));
    if (rows.length < 3 && (cells.some((row) => row.some((cell) => !cell.length)) || rows.some((line) => line.pieces.some((p) => p.face.math)))) continue;
    const full = cells.filter((row) => row.filter((cell) => cell.length).length > 1).length;
    if (full < Math.max(2, rows.length * 0.6)) continue;
    // Marks with text beside them are a list.
    const firsts = cells.map((row) => joinPieces(row[0].length ? row[0] : [lines[i].pieces[0]]).map((s) => s.text).join('').trim());
    if (gaps.length === 1 && firsts.every((text) => BULLET.test(`${text} `) || /^\(?[\dA-Za-z]{1,4}[.)]$/.test(text))) continue;
    // Two columns of prose would also look like this.
    const wide = cells.map((row) => row.map((cell) => (cell.length ? chunk(cell) : undefined)));
    if (gaps.length === 1 && rows.length > 5 && wide.every((row) => row.every((cell) => cell && cell.x1 - cell.x0 > size * 14))) continue;

    const made: Span[][][] = [];
    cells.forEach((row, n) => {
      const spans = row.map((cell) => (cell.length ? cutStart(joinPieces(cell), 0) : []));
      const last = made[made.length - 1];
      // What did not fit in a cell goes on in the next line.
      if (last && !row[0].length && rows[n].y - rows[n - 1].y < leading * 1.25) spans.forEach((cell, c) => cell.length && last[c].push(...(last[c].length ? [{ text: ' ' }] : []), ...cell));
      else made.push(spans);
    });
    const align = Array.from({ length: gaps.length + 1 }, (_, c) => {
      const own = wide.flatMap((row) => row[c] ?? []);
      const spread = (pick: (cell: Chunk) => number) => (own.length ? Math.max(...own.map(pick)) - Math.min(...own.map(pick)) : 0);
      const [start, stop, middle] = [spread((cell) => cell.x0), spread((cell) => cell.x1), spread((cell) => cell.x0 + cell.x1) / 2];
      return start <= stop + 1 && start <= middle + 1 ? 'l' : stop <= middle + 1 ? 'r' : 'c';
    });
    rows.forEach((line) => (line.table = out.length));
    out.push({ rows: made, align });
    i = end - 1;
  }
  return out;
}
