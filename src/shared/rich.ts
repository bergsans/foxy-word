// Formatted text on top of plain text.
//
// The editor only knows about characters and lines, which is what makes every
// Vim command work. Formatting lives beside the text: spans for things like bold
// and typeface, and one `Para` per line for headings, lists and alignment. This
// module knows how both follow along when the text changes. It has no opinion on
// how they look or how they are saved.
import type { ChangeDesc, ChangeSet, Text } from '@codemirror/state';

export type Mark =
  | 'bold' | 'italic' | 'underline' | 'strike' | 'code' | 'highlight' | 'sup' | 'sub'
  | 'font' | 'size' | 'color' | 'link'
  /** An inserted tracked change; the value holds its author and date. */
  | 'ins'
  /** Run properties Foxy Word does not show. Kept word for word. */
  | 'rest'
  /** A picture, table, footnote mark… drawn as one character. The value is its id. */
  | 'object'
  /** Something without width, such as a bookmark. The value is its id. */
  | 'anchor';

export interface Span {
  readonly from: number;
  readonly to: number;
  readonly mark: Mark;
  /** Empty for marks that are simply on. */
  readonly value: string;
}

export type ParaStyle =
  | 'body' | 'title' | 'subtitle' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'quote' | 'code'
  /** A line that holds a table or some other block that is not text. */
  | 'block';
export type Align = 'left' | 'center' | 'right' | 'justify';

export interface Para {
  readonly style: ParaStyle;
  readonly list?: 'bullet' | 'number';
  /** Depth of a list item, or number of indents of a paragraph. */
  readonly level?: number;
  readonly align?: Align;
  /** First-line indent, when the paragraph disagrees with the document. */
  readonly first?: boolean;
  /** Word's own style and numbering, when it is something we do not have a name for. */
  readonly styleId?: string;
  readonly numId?: string;
  /** Paragraph properties Foxy Word does not show. Kept word for word. */
  readonly rest?: string;
}

export interface Rich {
  readonly lines: readonly Para[];
  readonly spans: readonly Span[];
}

/** A piece of formatted text. Offsets are relative to its own start. */
export interface Slice extends Rich {
  readonly text: string;
}

export const BODY: Para = Object.freeze({ style: 'body' });
export const BLOCK: Para = Object.freeze({ style: 'block' });
/** Stands in for pictures, tables and other things that are one unit. */
export const OBJECT = '\ufffc';
/** A line break inside a paragraph (Shift+Enter). */
export const SOFT_BREAK = '\u2028';
export const PAGE_BREAK = '\f';

export const plain = (lines: number): Rich => ({ lines: new Array<Para>(lines).fill(BODY), spans: [] });

export const isHeading = (para: Para): boolean => /^(h[1-6]|title|subtitle)$/.test(para.style);
export const samePara = (a: Para, b: Para): boolean =>
  a === b ||
  (a.style === b.style && a.list === b.list && (a.level ?? 0) === (b.level ?? 0) && a.align === b.align &&
    a.first === b.first && a.styleId === b.styleId && a.numId === b.numId && a.rest === b.rest);

/**
 * Whether a paragraph starts with an indent: ordinary text right after ordinary text,
 * as in a book. `length` gives the number of characters on a line.
 */
export function startsWithIndent(lines: readonly Para[], length: (index: number) => number, index: number, style: 'indent' | 'space'): boolean {
  const para = lines[index];
  if (para.first !== undefined) return para.first;
  if (style !== 'indent' || index === 0) return false;
  return [index - 1, index].every((i) => {
    const { style: name, list, align } = lines[i];
    return name === 'body' && !list && align !== 'center' && align !== 'right' && length(i) > 0;
  });
}

/** What the paragraph after this one becomes when you press Enter at its end. */
export function nextPara(para: Para): Para {
  if (isHeading(para) || para.style === 'block') return BODY;
  if (para.styleId || para.rest || para.first !== undefined) {
    // Direct formatting such as page breaks and borders should not be repeated.
    const { style, list, level, align, numId, styleId } = para;
    return tidyPara({ style, list, level, align, numId, styleId: list || style === 'quote' ? styleId : undefined });
  }
  return para;
}

/** A section ends with the last of the paragraphs that one is divided into. */
const withoutSection = (para: Para): Para =>
  para.rest?.includes('<w:sectPr') ? tidyPara({ ...para, rest: para.rest.replace(/<w:sectPr\b.*<\/w:sectPr>|<w:sectPr\b[^>]*\/>/s, '') }) : para;

/**
 * An empty row is a line, and so is what comes after it, however they were written. This is for
 * paragraphs that have such rows in them. `next` says what the lines after the first one are, or
 * nothing for a paragraph that may have empty rows. Every character stays where it is.
 */
export function parted(text: string, lines: readonly Para[], next: (para: Para) => Para | undefined): { text: string; lines: Para[] } {
  const paras: Para[] = [];
  const said = text.split('\n').map((line, i) => {
    const para = lines[i] ?? BODY;
    const rows = line.split(SOFT_BREAK);
    const after = rows.length > 1 ? next(para) : undefined;
    const isEmpty = (row: string) => !/[^\s\u200b]/.test(row);
    const ends = rows.slice(1).map((row, n) => (after && (isEmpty(rows[n]) || isEmpty(row)) ? '\n' : SOFT_BREAK));
    const own = [para, ...ends.filter((end) => end === '\n').map(() => after!)];
    paras.push(...own.slice(0, -1).map(withoutSection), own[own.length - 1]);
    return rows.map((row, n) => row + (ends[n] ?? '')).join('');
  });
  return { text: said.join('\n'), lines: paras };
}

/** Drops keys that say nothing, so that paragraphs can be compared and stored small. */
export function tidyPara(para: { -readonly [K in keyof Para]: Para[K] }): Para {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(para)) if (value !== undefined && value !== '') out[key] = value;
  if (!out.level) delete out.level;
  const keys = Object.keys(out);
  return keys.length === 1 && out.style === 'body' ? BODY : (out as unknown as Para);
}

// ---------------------------------------------------------------- spans

const byPosition = (a: Span, b: Span): number =>
  a.from - b.from || a.to - b.to || (a.mark < b.mark ? -1 : a.mark > b.mark ? 1 : 0);

/** Sorts, joins neighbours that say the same thing, and drops empty spans. */
export function tidySpans(spans: readonly Span[]): Span[] {
  const sorted = [...spans].sort(byPosition);
  const out: Span[] = [];
  const last = new Map<Mark, number>();
  for (const span of sorted) {
    if (span.mark === 'anchor') {
      out.push(span);
      continue;
    }
    if (span.to <= span.from) continue;
    const index = last.get(span.mark);
    const before = index === undefined ? undefined : out[index];
    if (before && before.to >= span.from && before.value === span.value && span.mark !== 'object') {
      if (span.to > before.to) out[index!] = { ...before, to: span.to };
      continue;
    }
    last.set(span.mark, out.push(span) - 1);
  }
  return out;
}

/** Removes a mark (or every mark) between two positions. */
export function clearSpans(spans: readonly Span[], from: number, to: number, mark?: Mark | readonly Mark[]): Span[] {
  const wanted = mark === undefined ? undefined : typeof mark === 'string' ? [mark] : mark;
  const out: Span[] = [];
  for (const span of spans) {
    const inside = span.mark === 'anchor' ? span.from > from && span.from < to : span.from < to && span.to > from;
    if (!inside || (wanted && !wanted.includes(span.mark))) {
      out.push(span);
      continue;
    }
    if (span.mark === 'anchor') continue;
    if (span.from < from) out.push({ ...span, to: from });
    if (span.to > to) out.push({ ...span, from: to });
  }
  return out;
}

export function addSpan(spans: readonly Span[], from: number, to: number, mark: Mark, value = ''): Span[] {
  const opposite: Partial<Record<Mark, Mark>> = { sup: 'sub', sub: 'sup' };
  const cleared = clearSpans(spans, from, to, opposite[mark] ? [mark, opposite[mark]!] : mark);
  return tidySpans([...cleared, { from, to, mark, value }]);
}

/** The marks on a single character. */
export function marksAt(spans: readonly Span[], pos: number): Span[] {
  return spans.filter((span) => span.from <= pos && span.to > pos);
}

/** True when every character between the positions has the mark. Line ends do not count. */
export function covered(spans: readonly Span[], doc: Text, from: number, to: number, mark: Mark, value?: string): boolean {
  const relevant = spans.filter((s) => s.mark === mark && (value === undefined || s.value === value) && s.from < to && s.to > from);
  let pos = from;
  let seen = false;
  while (pos < to) {
    const line = doc.lineAt(pos);
    if (pos === line.to) {
      pos++;
      continue;
    }
    seen = true;
    const span = relevant.find((s) => s.from <= pos && s.to > pos);
    if (!span) return false;
    pos = Math.min(span.to, to);
  }
  return seen;
}

/** Marks that newly typed text does not pick up from its neighbour. */
const NOT_INHERITED: readonly Mark[] = ['object', 'anchor', 'link', 'ins'];

/** The formatting that text typed at a position gets. */
export function inherited(spans: readonly Span[], doc: Text, pos: number): Span[] {
  const line = doc.lineAt(pos);
  const neighbour = pos > line.from ? pos - 1 : pos;
  if (line.length === 0) return [];
  return marksAt(spans, neighbour).filter(
    // Inside a link the new text belongs to it, but not when typing after its end.
    (span) => !NOT_INHERITED.includes(span.mark) || (span.mark !== 'object' && span.from < pos && span.to > pos),
  );
}

// ---------------------------------------------------------------- pieces

export function cut(rich: Rich, doc: Text, from: number, to: number): Slice {
  const first = doc.lineAt(from).number;
  const last = doc.lineAt(to).number;
  const spans: Span[] = [];
  for (const span of rich.spans) {
    if (span.mark === 'anchor' ? span.from < from || span.from > to : span.from >= to || span.to <= from) continue;
    spans.push({ ...span, from: Math.max(span.from, from) - from, to: Math.min(span.to, to) - from });
  }
  return { text: doc.sliceString(from, to), lines: rich.lines.slice(first - 1, last), spans };
}

/** Two pieces of whole lines change places, and what is between them stays there. Offsets and lines are those of the text before that. */
export function swapped(rich: Rich, doc: Text, first: { from: number; to: number }, second: { from: number; to: number }): Rich {
  const pieces = [first, { from: first.to, to: second.from }, second];
  const by = [second.to - first.to, second.to - second.from - (first.to - first.from), first.from - second.from];
  const spans: Span[] = [];
  for (const span of rich.spans) {
    if (span.to < first.from || span.from > second.to || (span.mark !== 'anchor' && (span.to === first.from || span.from === second.to))) {
      spans.push(span);
      continue;
    }
    if (span.mark === 'anchor') {
      const i = span.from <= first.to ? 0 : span.from < second.from ? 1 : 2;
      spans.push({ ...span, from: span.from + by[i], to: span.to + by[i] });
      continue;
    }
    // Something that goes on from one piece into the next is taken apart.
    if (span.from < first.from) spans.push({ ...span, to: first.from });
    if (span.to > second.to) spans.push({ ...span, from: second.to });
    for (const [i, { from, to }] of pieces.entries()) if (span.from < to && span.to > from) spans.push({ ...span, from: Math.max(span.from, from) + by[i], to: Math.min(span.to, to) + by[i] });
  }
  const at = (pos: number) => doc.lineAt(pos).number - 1;
  const [a, b, c, d] = [at(first.from), at(first.to) + 1, at(second.from), at(second.to) + 1];
  const { lines } = rich;
  return { lines: [...lines.slice(0, a), ...lines.slice(c, d), ...lines.slice(b, c), ...lines.slice(a, b), ...lines.slice(d)], spans: tidySpans(spans) };
}

/** True when a piece carries no formatting at all, and can be treated as plain text. */
export const isPlain = (slice: Rich): boolean => slice.spans.length === 0 && slice.lines.every((p) => p === BODY || samePara(p, BODY));

/** Replaces the formatting between two positions. The text there is already in place. */
export interface Patch {
  readonly from: number;
  readonly to: number;
  /** Absolute positions. */
  readonly spans: readonly Span[];
  /** One for each line that the range touches, or nothing to leave them alone. */
  readonly lines?: readonly Para[];
}

export function applyPatch(rich: Rich, patch: Patch, doc: Text): Rich {
  const spans = tidySpans([...clearSpans(rich.spans, patch.from, patch.to), ...patch.spans]);
  if (!patch.lines) return { lines: rich.lines, spans };
  const first = doc.lineAt(patch.from).number - 1;
  const last = doc.lineAt(patch.to).number - 1;
  const lines = [...rich.lines];
  if (last - first + 1 === patch.lines.length) {
    patch.lines.forEach((para, i) => (lines[first + i] = para));
  } else {
    // Several undo steps were merged and lines have come and gone in between.
    // The ends are what matters: those are the lines a change can have mixed up.
    lines[first] = patch.lines[0];
    lines[last] = patch.lines[patch.lines.length - 1];
  }
  return { lines, spans };
}

/** The patch that puts a region back the way it is now. */
export function patchOf(rich: Rich, doc: Text, from: number, to: number): Patch {
  const slice = cut(rich, doc, from, to);
  return { from, to, lines: slice.lines, spans: slice.spans.map((s) => ({ ...s, from: s.from + from, to: s.to + from })) };
}

export function mapPatch(patch: Patch, changes: ChangeDesc): Patch {
  return {
    from: changes.mapPos(patch.from, -1),
    to: changes.mapPos(patch.to, 1),
    lines: patch.lines,
    spans: patch.spans.map((s) => ({ ...s, from: changes.mapPos(s.from, 1), to: changes.mapPos(s.to, -1) })),
  };
}

// ---------------------------------------------------------------- following changes

/**
 * What to do with inserted text. `slice` comes from a paste. `marks` is formatting
 * chosen beforehand (Cmd+B with nothing selected). Otherwise it looks at its surroundings.
 */
export interface Inserted {
  slice?: Slice;
  marks?: readonly { mark: Mark; value: string }[];
}

export function follow(
  rich: Rich,
  changes: ChangeSet,
  before: Text,
  after: Text,
  inserted: (text: string, fromB: number) => Inserted = () => ({}),
): Rich {
  const edits: { fromA: number; toA: number; fromB: number; toB: number; text: Text; how: Inserted }[] = [];
  changes.iterChanges((fromA, toA, fromB, toB, text) => {
    edits.push({ fromA, toA, fromB, toB, text, how: text.length ? inserted(text.toString(), fromB) : {} });
  }, true);

  // Spans keep to the text they were on…
  let spans: Span[] = [];
  let changed = false;
  for (const span of rich.spans) {
    if (span.mark === 'anchor') {
      const gone = edits.some((e) => e.fromA < span.from && e.toA > span.from);
      const at = changes.mapPos(span.from, -1);
      if (!gone) spans.push(at === span.from ? span : { ...span, from: at, to: at });
      continue;
    }
    const from = changes.mapPos(span.from, 1);
    const to = changes.mapPos(span.to, -1);
    if (to > from) spans.push(from === span.from && to === span.to ? span : { ...span, from, to });
    else changed = true;
  }
  // …and new text gets what it brings with it, or what is around it.
  for (const { fromA, toA, fromB, toB, text, how } of edits) {
    if (!text.length) continue;
    let add: Span[] = [];
    if (how.slice) {
      add = how.slice.spans.map((s) => ({ ...s, from: s.from + fromB, to: s.to + fromB }));
      spans = clearSpans(spans, fromB, toB);
    } else if (how.marks) {
      add = how.marks.map((m) => ({ ...m, from: fromB, to: toB }));
      spans = clearSpans(spans, fromB, toB);
    } else if (toA > fromA) {
      // Replaced text (r, ~, :s) keeps what all of the old text had.
      add = rich.spans
        .filter((s) => s.from <= fromA && s.to >= toA && s.mark !== 'object' && s.mark !== 'anchor')
        .map((s) => ({ ...s, from: fromB, to: toB }));
    } else {
      add = inherited(rich.spans, before, fromA).map((s) => ({ ...s, from: fromB, to: toB }));
    }
    if (add.length) spans.push(...add);
    changed = true;
  }
  if (changed) spans = tidySpans(spans);

  return { lines: followLines(rich.lines, edits, before, after), spans };
}

function followLines(
  lines: readonly Para[],
  edits: { fromA: number; toA: number; fromB: number; text: Text; how: Inserted }[],
  before: Text,
  after: Text,
): readonly Para[] {
  if (before.lines === after.lines && edits.every((e) => e.text.lines === 1 && before.lineAt(e.fromA).number === before.lineAt(e.toA).number))
    return lines;

  const out: Para[] = [];
  let done = 0; // Old lines handled so far.
  for (const { fromA, toA, fromB, text, how } of edits) {
    const a = before.lineAt(fromA);
    const b = before.lineAt(toA);
    if (a.number > done) for (let n = done; n < a.number; n++) out.push(lines[n]);
    done = b.number;

    const nothingBefore = after.lineAt(fromB).from === fromB;
    const nothingAfter = toA === b.to;
    const extra = text.lines - 1;
    const current = out[out.length - 1];
    const brought = how.slice?.lines;

    if (extra === 0) {
      // Lines were joined. If only the end of the last one is left, it is that line.
      if (b.number > a.number && nothingBefore && !text.length && (toA === b.from || !nothingAfter)) out[out.length - 1] = lines[b.number - 1];
      else if (brought && nothingBefore && nothingAfter) out[out.length - 1] = brought[0] ?? current;
      continue;
    }

    const firstIsEmpty = text.line(1).length === 0;
    const lastIsEmpty = text.line(text.lines).length === 0;
    const rest = b.number > a.number ? lines[b.number - 1] : current;

    if (!nothingBefore) out[out.length - 1] = withoutSection(out[out.length - 1]);
    if (nothingBefore && !(nothingAfter && firstIsEmpty)) {
      // Whole lines were put in above.
      out[out.length - 1] = firstIsEmpty && !brought ? nextPara(current) : (brought?.[0] ?? nextPara(current));
    }
    for (let i = 1; i < extra; i++) out.push(brought?.[i] ?? nextPara(current));
    if (!nothingAfter) out.push(rest); // The end of a line that was split, or the line below.
    else if (lastIsEmpty && nothingBefore && !brought && firstIsEmpty && a.length === 0) out.push(nextPara(current));
    else out.push(brought?.[extra] ?? nextPara(current));
  }
  for (let n = done; n < before.lines; n++) out.push(lines[n]);
  return out;
}

/** The same without some of what stands in it as one character. */
export function without<T extends Slice>(form: T, gone: (id: string) => boolean): T {
  const out = new Set(form.spans.filter(({ mark, value }) => mark === 'object' && gone(value)).map(({ from }) => from));
  if (!out.size) return form;
  const at = (place: number) => place - [...out].filter((from) => from < place).length;
  return {
    ...form,
    text: form.text.split('').filter((_, i) => !out.has(i)).join(''),
    lines: form.lines.map((para) => (para.style === 'block' ? BODY : para)),
    spans: form.spans.map((span) => ({ ...span, from: at(span.from), to: at(span.to) })).filter(({ from, to, mark }) => to > from || mark === 'anchor'),
  };
}
