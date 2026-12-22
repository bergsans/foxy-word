// Finds the same words in a text and on a page. Line breaks, hyphens, quotation marks and
// commands differ between the two, so only letters and digits count.

export interface Bare {
  text: string;
  /** Where each letter stood. */
  at: number[];
}
export function bare(text: string): Bare {
  let out = '';
  const at: number[] = [];
  let i = 0;
  for (const char of text) {
    for (const letter of char.normalize('NFKC').toLowerCase()) {
      if (!/[\p{L}\p{N}]/u.test(letter)) continue;
      out += letter;
      for (let n = 0; n < letter.length; n++) at.push(i);
    }
    i += char.length;
  }
  return { text: out, at };
}

/** The place in the bare text where these letters stand, as near as possible to where they should be. */
export function nearest({ text }: Bare, letters: string, near: number): number | undefined {
  if (!letters) return undefined;
  let best: number | undefined;
  for (let at = text.indexOf(letters); at >= 0; at = text.indexOf(letters, at + 1)) {
    if (best !== undefined && Math.abs(at - near) > Math.abs(best - near)) break;
    best = at;
  }
  return best;
}
