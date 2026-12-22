// Text that goes out through a script comes back as plain text. This works out
// which formatting belongs to what came back: lines that are the same keep theirs,
// lines that moved bring theirs along, and in lines that changed the words that
// are still there stay as they were.
import { ChangeSet, Text } from '@codemirror/state';
import { diff } from '@codemirror/merge';
import { BODY, cut, follow, marksAt, type Inserted, type Para, type Slice, type Span } from './rich';

export function carryOver(old: Slice, text: string): Slice {
  const doc = Text.of(old.text.split('\n'));
  const before = old.text.split('\n');
  const after = text.split('\n');
  const origin = new Array<number | undefined>(after.length).fill(undefined);
  const taken = new Set<number>();

  // The longest run of lines that are still in the same order.
  for (const [a, b] of sameLines(before, after)) {
    origin[b] = a;
    taken.add(a);
  }
  // Lines that moved, as after `sort`.
  const waiting = new Map<string, number[]>();
  before.forEach((line, i) => {
    if (!taken.has(i) && line) waiting.set(line, [...(waiting.get(line) ?? []), i]);
  });
  after.forEach((line, i) => {
    const from = origin[i] === undefined ? waiting.get(line)?.shift() : undefined;
    if (from === undefined) return;
    origin[i] = from;
    taken.add(from);
  });

  const lines: Para[] = [];
  const spans: Span[] = [];
  let offset = 0;
  let near = -1; // The old line that the previous one came from.
  after.forEach((line, i) => {
    let source = origin[i];
    if (source === undefined && line) {
      // A changed line most likely comes from the next old line nobody has claimed.
      let candidate = near + 1;
      while (candidate < before.length && (taken.has(candidate) || !before[candidate])) candidate++;
      const nextKnown = origin.slice(i + 1).find((n) => n !== undefined && n > near) ?? before.length;
      if (candidate < before.length && candidate < nextKnown) {
        source = candidate;
        taken.add(candidate);
      }
    }
    if (source === undefined) {
      lines.push(BODY);
    } else {
      const place = doc.line(source + 1);
      const piece = cut(old, doc, place.from, place.to);
      const next = piece.text === line ? piece : rewrite(piece, line);
      lines.push(next.lines[0]);
      spans.push(...next.spans.map((s) => ({ ...s, from: s.from + offset, to: s.to + offset })));
      near = source;
    }
    offset += line.length + 1;
  });
  return { text, lines, spans };
}

function rewrite(piece: Slice, text: string): Slice {
  const changes = ChangeSet.of(
    diff(piece.text, text, { scanLimit: 500 }).map((c) => ({ from: c.fromA, to: c.toA, insert: text.slice(c.fromB, c.toB) })),
    piece.text.length,
  );
  const before = Text.of([piece.text]);
  // Unlike when you type, a word put in front of a bold one does not turn bold.
  const inside = new Map<number, Inserted>();
  changes.iterChanges((fromA, toA, fromB) => {
    if (fromA !== toA) return;
    const after = marksAt(piece.spans, fromA);
    inside.set(fromB, {
      marks: marksAt(piece.spans, fromA - 1).filter((m) => m.mark !== 'object' && after.some((n) => n.mark === m.mark && n.value === m.value)),
    });
  }, true);
  const next = follow(piece, changes, before, changes.apply(before), (_text, fromB) => inside.get(fromB) ?? {});
  return { text, lines: next.lines, spans: next.spans };
}

/** Pairs of equal lines, in order, as many as possible. */
function sameLines(a: string[], b: string[]): [number, number][] {
  const out: [number, number][] = [];
  let start = 0;
  let endA = a.length;
  let endB = b.length;
  while (start < endA && start < endB && a[start] === b[start]) out.push([start, start++]);
  const tail: [number, number][] = [];
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) tail.unshift([--endA, --endB]);

  const [n, m] = [endA - start, endB - start];
  if (n && m && n * m <= 4_000_000) {
    const table = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--)
      for (let j = m - 1; j >= 0; j--)
        table[i][j] = a[start + i] === b[start + j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    for (let i = 0, j = 0; i < n && j < m; ) {
      if (a[start + i] === b[start + j]) out.push([start + i++, start + j++]);
      else if (table[i + 1][j] >= table[i][j + 1]) i++;
      else j++;
    }
  }
  return [...out, ...tail];
}
