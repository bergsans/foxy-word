// A list of words as a graph. Every word is a way through it, letter by letter, and words that
// end alike share their ends. That is why a million of them fit in a file the size of a picture.
// scripts/words.mjs makes the files.

/** What a word is stands where it ends. The three lowest bits say how common it is. */
export const COMMON = 7;
export const WORD = 8;
/** Swedish puts words together. This can come first, somewhere in the middle, or last. */
export const FIRST = 16;
export const MIDDLE = 32;
export const LAST = 64;
/** Nothing to suggest: a rude word, one that is spelt like this in America, or a common mistake. */
export const ASIDE = 128;

/** What it costs to get from what was written to what was meant. A letter that is wrong costs 10. */
export interface Habits {
  /** One letter for another. */
  swap: (written: string, meant: string) => number;
  /** Several letters that sound like others. */
  sounds: readonly (readonly [written: string, meant: string, cost: number])[];
}
export interface Near {
  word: string;
  cost: number;
  /** As in the graph, or what the last part is when it is a compound. */
  is: number;
}

const NOWHERE = 255;
/** An edge is a letter (8 bits), whether it is the last one from here (1 bit), and where it leads. */
const LAST_EDGE = 256;

export class WordGraph {
  /** Where the words come from. */
  readonly about: string;
  private readonly letters: string;
  private readonly codes = new Uint8Array(65536).fill(NOWHERE);
  private readonly edges: Uint32Array;
  private readonly ends: Uint8Array;

  constructor(file: ArrayBuffer) {
    const bytes = new Uint8Array(file);
    const head = bytes.indexOf(10) + 1;
    const { letters, edges, about } = JSON.parse(new TextDecoder().decode(bytes.subarray(0, head))) as { letters: string; edges: number; about: string };
    this.letters = letters;
    this.about = about;
    [...letters].forEach((letter, code) => (this.codes[letter.charCodeAt(0)] = code));
    this.edges = new Uint32Array(file, head, edges);
    this.ends = new Uint8Array(file, head + edges * 4, edges);
  }

  /** The edge with this letter, among those that begin at `node`. The root is 0, and nothing leads there. */
  private edge(node: number, letter: string): number {
    const code = this.codes[letter.charCodeAt(0)];
    if (code === NOWHERE) return -1;
    for (let i = node; ; i++) {
      const edge = this.edges[i];
      if ((edge & 255) === code) return i;
      if (edge & LAST_EDGE) return -1;
    }
  }

  /** What this is, or 0 when it is not there. */
  look(word: string): number {
    let node = 0;
    let end = 0;
    for (let i = 0; i < word.length; i++) {
      if (i && !node) return 0;
      const at = this.edge(node, word[i]);
      if (at < 0) return 0;
      end = this.ends[at];
      node = this.edges[at] >>> 9;
    }
    return end;
  }

  /** Whether it is put together from words that may be: `fil|panel`, `stavnings|kontroll`. */
  joined(word: string, from = 0, parts = 0): boolean {
    let node = 0;
    for (let i = from; i < word.length; i++) {
      const at = this.edge(node, word[i]);
      if (at < 0) return false;
      const end = this.ends[at];
      if (i === word.length - 1) return parts > 0 && (end & LAST) > 0;
      if (parts < 3 && end & (parts ? MIDDLE : FIRST)) {
        if (this.joined(word, i + 1, parts + 1)) return true;
        // Three of a letter become two: fall and lucka are fallucka.
        if (i > from && word[i] === word[i - 1] && this.joined(word, i, parts + 1)) return true;
      }
      node = this.edges[at] >>> 9;
      if (!node) return false;
    }
    return false;
  }

  /** Whether there is a word one slip of the hand away: a letter too many or too few, a wrong one, or two that have changed places. */
  slip(word: string, common: number): boolean {
    const { edges, ends } = this;
    /** The rest of the word, exactly as it is written. */
    const rest = (node: number, from: number, end: number): boolean => {
      for (let i = from; i < word.length; i++) {
        const at = node ? this.edge(node, word[i]) : -1;
        if (at < 0) return false;
        end = ends[at];
        node = edges[at] >>> 9;
      }
      return (end & WORD) > 0 && (end & COMMON) >= common;
    };
    let node = 0;
    let end = 0;
    for (let i = 0; ; i++) {
      if (i < word.length && (i ? rest(node, i + 1, end) : (this.look(word.slice(1)) & (WORD | COMMON)) >= (WORD | common))) return true; // One too many.
      if (i && !node) return false;
      for (let at = node; ; at++) {
        const next = edges[at] >>> 9;
        if (rest(next, i, ends[at])) return true; // One too few.
        if (i < word.length && rest(next, i + 1, ends[at])) return true; // Another one.
        if (edges[at] & LAST_EDGE) break;
      }
      if (i + 1 < word.length) {
        const first = this.edge(node, word[i + 1]);
        const second = first < 0 || !(edges[first] >>> 9) ? -1 : this.edge(edges[first] >>> 9, word[i]);
        if (second >= 0 && rest(edges[second] >>> 9, i + 2, ends[second])) return true;
      }
      if (i === word.length) return false;
      const at = this.edge(node, word[i]);
      if (at < 0) return false;
      end = ends[at];
      node = edges[at] >>> 9;
    }
  }

  /** What somebody may have meant, no further away than `most`. `joins`: words may be put together. */
  near(word: string, most: number, { swap, sounds }: Habits, joins = false): Near[] {
    const { edges, ends, letters } = this;
    const found = new Map<string, Near>();
    const go = (node: number, i: number, made: string, cost: number, is: number, parts: number, start: boolean): void => {
      if (i === word.length && !start && is & (parts ? LAST : WORD) && !(is & ASIDE)) {
        const known = found.get(made);
        if (!known || known.cost > cost) found.set(made, { word: made, cost, is });
      }
      if (i < word.length) {
        // One too many. A letter that has been doubled is the most common of all.
        const extra = cost + (word[i] === word[i - 1] ? 5 : i ? 10 : 14);
        if (extra <= most) go(node, i + 1, made, extra, is, parts, start);
      }
      if (joins && !start && parts < 3 && is & (parts ? MIDDLE : FIRST) && i < word.length) go(0, i, made, cost + 1, 0, parts + 1, true);
      if (!node && !start) return;
      const last = made[made.length - 1];
      for (let at = node; ; at++) {
        const edge = edges[at];
        const letter = letters[edge & 255];
        const next = edge >>> 9;
        if (i < word.length) {
          const same = letter === word[i];
          const price = cost + (same ? 0 : swap(word[i], letter) + (i ? 0 : 3));
          if (price <= most) go(next, i + 1, made + letter, price, ends[at], parts, false);
        }
        const missed = cost + (letter === last ? 5 : i ? 10 : 13);
        if (missed <= most) go(next, i, made + letter, missed, ends[at], parts, false);
        if (edge & LAST_EDGE) break;
      }
      const follow = (letters: string, used: number, price: number): void => {
        let [at, to] = [-1, node];
        for (const letter of letters) {
          at = to || (start && at < 0) ? this.edge(to, letter) : -1;
          if (at < 0) return;
          to = edges[at] >>> 9;
        }
        go(to, i + used, made + letters, cost + price, ends[at], parts, false);
      };
      if (i + 1 < word.length && word[i] !== word[i + 1] && cost + 8 <= most) follow(word[i + 1] + word[i], 2, 8);
      for (const [written, meant, price] of sounds) if (cost + price <= most && word.startsWith(written, i)) follow(meant, written.length, price);
    };
    go(0, 0, '', 0, 0, 0, true);
    return [...found.values()];
  }
}
