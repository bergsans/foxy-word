// What is different between two versions of a text, told in whole words.
import { diff, presentableDiff } from '@codemirror/merge';

/** What stood from `fromA` to `toA` has become what stands from `fromB` to `toB`. */
export interface Difference {
  fromA: number;
  toA: number;
  fromB: number;
  toB: number;
}
const isLetter = (sign: string | undefined): boolean => !!sign && /[\p{L}\p{M}\p{N}\u00ad]/u.test(sign);
/** Where each line begins, and where the last one ends. */
const placesOf = (lines: string[], start = 0): number[] => {
  let at = start;
  return [start, ...lines.map((line) => (at += line.length))];
};

/** Paragraphs first, so that a long text takes no longer than what is new in it, and then the words. */
export function differences(a: string, b: string): Difference[] {
  if (a === b) return [];
  // One sign for each line, the same for lines that are the same, so that the texts are short.
  const signs = new Map<string, string>();
  const inShort = (lines: string[]) => lines.map((line) => {
    if (!signs.has(line)) signs.set(line, String.fromCharCode(33 + (signs.size % 50_000)));
    return signs.get(line)!;
  }).join('');
  const [old, now] = [a, b].map((text) => text.match(/[^\n]*\n|[^\n]+$/g) ?? []);
  const [atA, atB] = [placesOf(old), placesOf(now)];
  const found: Difference[] = [];
  for (const { fromA, toA, fromB, toB } of diff(inShort(old), inShort(now), { timeout: 200 })) {
    // One paragraph may have become two, and one of them may be gone while another has changed. What leaves the most as it was is the best guess.
    const all = between(a, b, atA[fromA], atA[toA], atB[fromB], atB[toB]);
    const each = paired(a, b, old.slice(fromA, toA), now.slice(fromB, toB), atA[fromA], atB[fromB]);
    const size = (changes: Difference[]) => changes.reduce((sum, change) => sum + change.toA - change.fromA + change.toB - change.fromB, 0);
    found.push(...(each && size(all) > size(each) * 0.6 ? each : all));
  }
  return inWords(a, b, found);
}

function between(a: string, b: string, startA: number, endA: number, startB: number, endB: number): Difference[] {
  return presentableDiff(a.slice(startA, endA), b.slice(startB, endB), { timeout: 100 }).map(({ fromA, toA, fromB, toB }) => ({ fromA: startA + fromA, toA: startA + toA, fromB: startB + fromB, toB: startB + toB }));
}

/** Every paragraph with the one that it is most like, in the order that they stand. */
function paired(a: string, b: string, old: string[], now: string[], startA: number, startB: number): Difference[] | undefined {
  const [n, m] = [old.length, now.length];
  if (n * m > 60_000 || n + m < 3) return undefined;
  const count = (line: string) => {
    const words = new Map<string, number>();
    for (const word of line.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) words.set(word, (words.get(word) ?? 0) + 1);
    return { words, all: [...words.values()].reduce((sum, times) => sum + times, 0) };
  };
  const [counted, counts] = [old.map(count), now.map(count)];
  /** How many words they have in common, if that is a good part of them. */
  const alike = (i: number, j: number): number => {
    const [one, other] = [counted[i], counts[j]];
    if (!one.all || !other.all) return one.all || other.all ? 0 : 0.1;
    let common = 0;
    for (const [word, times] of one.words) common += Math.min(times, other.words.get(word) ?? 0);
    return common * 2 >= (one.all + other.all) * 0.4 ? common : 0;
  };
  const best = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  const likeness = Array.from({ length: n }, () => new Float64Array(m));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    likeness[i][j] = alike(i, j);
    best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], likeness[i][j] && likeness[i][j] + best[i + 1][j + 1]);
  }
  const [atA, atB] = [placesOf(old, startA), placesOf(now, startB)];
  const found: Difference[] = [];
  let [i, j] = [0, 0];
  for (let [fromA, fromB] = [0, 0]; ; ) {
    const same = i < n && j < m && likeness[i][j] > 0 && best[i][j] === likeness[i][j] + best[i + 1][j + 1];
    if (same || (i === n && j === m)) {
      if (i > fromA || j > fromB) found.push({ fromA: atA[fromA], toA: atA[i], fromB: atB[fromB], toB: atB[j] });
      if (!same) return found;
      found.push(...between(a, b, atA[i], atA[i + 1], atB[j], atB[j + 1]));
      [fromA, fromB] = [++i, ++j];
    } else if (i < n && (j === m || best[i + 1][j] >= best[i][j + 1])) i++;
    else j++;
  }
}

/** `Bok` that has become `boken` is another word, and not `en` at the end of the same one. */
function inWords(a: string, b: string, changes: Difference[]): Difference[] {
  const out: Difference[] = [];
  for (const [i, change] of changes.entries()) {
    let { fromA, toA, fromB, toB } = change;
    const last = out.at(-1);
    const next = changes[i + 1] ?? { fromA: a.length, fromB: b.length };
    const begins = (toA > fromA && isLetter(a[fromA])) || (toB > fromB && isLetter(b[fromB]));
    const ends = (toA > fromA && isLetter(a[toA - 1])) || (toB > fromB && isLetter(b[toB - 1]));
    if (begins) while (fromA > (last?.toA ?? 0) && fromB > (last?.toB ?? 0) && isLetter(a[fromA - 1])) [fromA, fromB] = [fromA - 1, fromB - 1];
    if (ends) while (toA < next.fromA && toB < next.fromB && isLetter(a[toA])) [toA, toB] = [toA + 1, toB + 1];
    if (last && last.toA === fromA && last.toB === fromB && isLetter(a[fromA] ?? b[fromB])) [last.toA, last.toB] = [toA, toB];
    else out.push({ fromA, toA, fromB, toB });
  }
  return out;
}
