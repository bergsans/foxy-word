// Where somebody is in a text, told in a way that still holds when the text has been changed
// somewhere else in the meantime.

export interface Place {
  /** So many characters from the beginning. */
  at: number;
  /** What stands around it, and how much of that comes before it. */
  near: string;
  before: number;
}
const REACH = 30;

export function placeIn(text: { sliceString(from: number, to: number): string }, at: number): Place {
  const from = Math.max(0, at - REACH);
  return { at, near: text.sliceString(from, at + REACH), before: at - from };
}

/** Where that is now: by the same words, the nearest of them if they are there more than once. */
export function findPlace(text: string, { at, near, before }: Place): number {
  const wanted = at - before;
  if (text.startsWith(near, wanted)) return Math.min(at, text.length);
  // If somebody has written right there, the words before it or after it will do.
  for (const [words, into] of [[near, before], [near.slice(0, before), before], [near.slice(before), 0]] as const) {
    if (words.trim().length < 8) continue;
    let best = -1;
    for (let i = text.indexOf(words); i >= 0; i = text.indexOf(words, i + 1)) if (best < 0 || Math.abs(i - wanted) < Math.abs(best - wanted)) best = i;
    if (best >= 0) return best + into;
  }
  return Math.min(at, text.length);
}
