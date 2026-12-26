// Two languages at once. A text is in one of them, and a word from the other is right as well.
// The words come from SALDO and SCOWL. See scripts/words.mjs.
import { ASIDE, COMMON, LAST, WORD, type Habits, type Near, type WordGraph } from './graph';

export type Tongue = 'sv' | 'en';
export const otherOf = (tongue: Tongue): Tongue => (tongue === 'sv' ? 'en' : 'sv');

/** Letters that are easily taken for each other, because of how they sound or where they are on the keyboard. */
const ALIKE: Record<Tongue, string[]> = {
  sv: ['aåäàá', 'oöåóòø', 'eäéèêë', 'uyü', 'iyj', 'ckqs', 'szc', 'gjk', 'dt', 'bp', 'vwf', 'mn', 'td'],
  en: ['aeiou', 'iy', 'ckqs', 'szc', 'gj', 'dt', 'bp', 'vwf', 'mn', 'eéèê', 'aàá', 'oóö', 'uw'],
};
const ACCENTS = ['aåäàáâ', 'oöóòôø', 'eéèêë', 'uüúù', 'cç', 'nñ', 'iíîï'];
const ROWS = ['qwertyuiopå', 'asdfghjklöä', 'zxcvbnm'];

function swaps(tongue: Tongue): Habits['swap'] {
  const known = new Map<string, number>();
  const put = (a: string, b: string, cost: number) => {
    for (const pair of [a + b, b + a]) known.set(pair, Math.min(known.get(pair) ?? 10, cost));
  };
  const each = (groups: string[], cost: number) => groups.forEach((group) => [...group].forEach((a) => [...group].forEach((b) => a !== b && put(a, b, cost))));
  each(ALIKE[tongue], 7);
  each(ACCENTS, 5);
  ROWS.forEach((row, y) => [...row].forEach((a, x) => {
    for (const b of [row[x + 1], ROWS[y + 1]?.[x], ROWS[y + 1]?.[x - 1]]) if (b) put(a, b, 8);
  }));
  // Capital letters are a small matter.
  return (written, meant) => {
    const small = meant.toLowerCase();
    return small === written ? 1 : (known.get(written + small) ?? 10) + (small === meant ? 0 : 1);
  };
}
const HABITS: Record<Tongue, Habits> = {
  sv: {
    swap: swaps('sv'),
    sounds: [
      ['ch', 'sch', 9], ['sch', 'ch', 9], ['sj', 'stj', 9], ['sj', 'skj', 9], ['sj', 'ch', 9], ['sj', 'sk', 9], ['sh', 'sj', 9], ['sh', 'ch', 9], ['skj', 'sj', 9], ['tj', 'k', 9], ['kj', 'tj', 8], ['tj', 'kj', 8], ['ch', 'tj', 9],
      ['j', 'hj', 9], ['j', 'gj', 9], ['j', 'dj', 9], ['j', 'lj', 9], ['ng', 'gn', 7], ['ngn', 'gn', 5], ['ks', 'x', 6], ['x', 'ks', 6], ['ck', 'k', 5], ['k', 'ck', 5], ['ck', 'x', 9], ['kk', 'ck', 4],
      ['tion', 'ssion', 7], ['sion', 'tion', 7], ['tion', 'sion', 7], ['ssion', 'tion', 7], ['ai', 'aj', 7], ['ph', 'f', 7], ['ör', 'eur', 9],
    ],
  },
  en: {
    swap: swaps('en'),
    sounds: [
      ['f', 'ph', 8], ['ph', 'f', 8], ['ie', 'ei', 6], ['ei', 'ie', 6], ['able', 'ible', 5], ['ible', 'able', 5], ['ance', 'ence', 5], ['ence', 'ance', 5], ['ant', 'ent', 5], ['ent', 'ant', 5], ['er', 'or', 6], ['or', 'er', 6],
      ['or', 'our', 5], ['er', 're', 6], ['shun', 'tion', 8], ['sion', 'tion', 6], ['tion', 'sion', 6], ['tion', 'ssion', 7], ['k', 'ch', 9], ['ch', 'tch', 8], ['n', 'kn', 9], ['r', 'wr', 9], ['r', 'rh', 7], ['w', 'wh', 8],
      ['oo', 'ou', 8], ['u', 'ou', 8], ['ow', 'ough', 9], ['of', 'ough', 9], ['uf', 'ough', 9], ['aw', 'augh', 9], ['s', 'c', 6], ['s', 'sc', 8], ['c', 'sc', 7], ['ck', 'k', 7], ['k', 'ck', 7], ['kw', 'qu', 7], ['x', 'cs', 8],
      ['ize', 'ise', 3], ['izing', 'ising', 3], ['yze', 'yse', 3], ['og', 'ogue', 7], ['e', 'ae', 7], ['e', 'oe', 7], ['ense', 'ence', 5], ['aly', 'ally', 5], ['ly', 'ally', 9], ['full', 'ful', 4], ['ness', 'nness', 5], ['u', 'ough', 9], ['o', 'ough', 9], ['ayed', 'aid', 6], ['ie', 'y', 8], ['euver', 'oeuvre', 6], ['uever', 'oeuvre', 7], ['unge', 'ngue', 8], ['beauro', 'bureau', 6],
    ],
  },
};

/** The word as the lists have it. */
const plain = (word: string): string => word.normalize('NFC').replace(/[\u00ad\u200b-\u200d\ufeff]/g, '').replace(/[’‘ʼ]/g, "'").replace(/[\u2010\u2011]/g, '-');
const CAPITAL = /^\p{Lu}/u;

/** Two or more words, but not more than `most`, that have been written as one: `på väg`, `i alla fall`, `a lot`. All but the last are short and common. */
function apart(word: string, graph: WordGraph, least: number, most: number): { text: string; cost: number } | undefined {
  let best: { text: string; cost: number } | undefined;
  const put = (text: string, cost: number) => {
    if (!best || cost < best.cost) best = { text, cost };
  };
  for (let i = 1; i < Math.min(8, word.length - 1); i++) {
    const before = word.slice(0, i);
    const [a, b] = [graph.look(before), graph.look(word.slice(i))];
    if (!(a & WORD) || (a & COMMON) < Math.max(5, least) || (i === 1 && !/[aiå]/.test(before))) continue;
    const price = 2 + (COMMON - (a & COMMON)) * 2 + Math.max(0, i - 3) * 1.5;
    if (b & WORD && (b & COMMON) >= least) put(`${before} ${word.slice(i)}`, 6 + price + (COMMON - (b & COMMON)) * 1.5);
    const rest = most > 2 && apart(word.slice(i), graph, least, most - 1);
    if (rest) put(`${before} ${rest.text}`, rest.cost + price);
  }
  return best;
}

export class Speller {
  constructor(private readonly graphs: Record<Tongue, WordGraph>) {}

  /** What it is in one of the languages, whatever it has for capital letters. */
  private is(word: string, tongue: Tongue): number {
    const graph = this.graphs[tongue];
    const small = word.toLowerCase();
    let is = graph.look(word);
    if (is || small === word) return is;
    if (word.slice(1) === small.slice(1)) is = graph.look(small);
    else if (word === word.toUpperCase()) is = graph.look(small) || graph.look(word[0] + small.slice(1));
    return is;
  }

  /** Whether it is a word in this language, and an ordinary one. */
  belongs(written: string, tongue: Tongue): boolean {
    const is = this.is(plain(written), tongue);
    return (is & WORD) > 0 && (is & COMMON) > 1;
  }

  /** The language that a word is in: that of the text, unless it is a word only in the other one. */
  tongueOf(written: string, main: Tongue): Tongue {
    const word = plain(written);
    const other = otherOf(main);
    return !this.rightIn(word, main, true) && this.rightIn(word, other, false) ? other : main;
  }

  /** `mine`: it is the language of the text, which is more generous with its own words. */
  private rightIn(word: string, tongue: Tongue, mine: boolean): boolean {
    const is = this.is(word, tongue);
    if (is & WORD) return mine || (is & COMMON) > 0;
    if (is) return false;
    if (tongue === 'en') return /'s$|s'$/.test(word) && this.rightIn(word.replace(/'s?$/, ''), tongue, mine);
    // Something that belongs to somebody: Karlssons, Habermas, Vims.
    if (CAPITAL.test(word) && /s$/.test(word) && (this.is(word.slice(0, -1), tongue) | (mine ? this.graphs.en.look(word.slice(0, -1)) : 0)) & WORD) return true;
    const { sv } = this.graphs;
    const small = word.toLowerCase();
    // What looks like a compound may be a slip in an ordinary word: `in|tre|sant`.
    return mine && sv.joined(small) && !sv.slip(small, 2);
  }

  /** Whether a word is right, in a text that is in `main`. */
  knows(written: string, main: Tongue): boolean {
    const word = plain(written);
    if (word.length < 2 || /\d/.test(word) || /\p{Ll}\p{Lu}/u.test(word) || /^\p{Lu}{2,5}s?$/u.test(word)) return true; // SVT, LaTeX, B12
    // Written as in America, where it should be as in Britain.
    if (main === 'en' && (this.is(word, 'en') & (WORD | ASIDE)) === ASIDE) return false;
    if (this.rightIn(word, main, true) || this.rightIn(word, otherOf(main), false)) return true;
    if (word.includes('-')) return word.split('-').every((part) => !part || this.knows(part, main) || (this.graphs.sv.look(part.toLowerCase()) & ~(COMMON | LAST | ASIDE)) > 0);
    // EU:s, tv:n
    return /^[^:]+:(s|n|t|a|e|en|et|ns|ts|ar|er|na|are|aren|arna|erna)$/i.test(word) && (/^\p{Lu}+:/u.test(word) || this.knows(word.split(':')[0], main));
  }

  /** A capital letter in the middle of a sentence is a name, unless it looks like a slip in something well known. */
  isName(written: string): boolean {
    const word = plain(written);
    return /^\p{Lu}\p{Ll}/u.test(word) && !Object.values(this.graphs).some((graph) => graph.slip(word, 3) || graph.slip(word.toLowerCase(), 4));
  }

  /** What was meant, the likeliest first. `near` is the language of the words around it. */
  suggest(written: string, main: Tongue, near = main, most = 7): string[] {
    const word = plain(written);
    const small = word.toLowerCase();
    if (small.length > 40) return [];
    const reach = small.length < 4 ? 12 : small.length < 6 ? 17 : small.length < 9 ? 21 : 24;
    const all = new Map<string, number>();
    // With a capital letter, an American word may be somebody's name. That is not what was meant.
    const american = (this.is(word, 'en') & (WORD | ASIDE)) === ASIDE;
    const put = (text: string, score: number) => {
      if (score < (all.get(text) ?? Infinity) && !(american && text.toLowerCase() === small)) all.set(text, score);
    };
    for (const tongue of [near, otherOf(near)]) {
      const graph = this.graphs[tongue];
      const away = tongue === near ? 0 : tongue === main ? 2 : 5;
      const score = ({ cost, is }: Near) => cost + (COMMON - (is & COMMON)) * 1.3 + away;
      const found = graph.near(small, reach, HABITS[tongue]);
      for (const each of found) put(each.word, score(each));
      if (tongue === 'sv' && small.length > 6 && tongue === near) {
        for (const { word: joined, cost } of graph.near(small, 12, HABITS.sv, true)) if (!all.has(joined) && !/\p{Lu}/u.test(joined)) put(joined, cost + 11 + away);
      }
      // Something that is nearly an ordinary word was hardly meant to be two, if they are not the most common ones, and never three.
      const close = found.some(({ cost, is }) => cost < 9 ? (is & COMMON) > 2 : cost <= 10 && (is & COMMON) > 4);
      const words = apart(small, graph, tongue === 'sv' ? 4 : 6, close ? 2 : 4);
      if (words) put(words.text, words.cost + away + (this.is(word, tongue) & ASIDE ? -4 : !close ? 0 : words.cost > 8 ? 8 : 2));
    }
    const likely = [...all].sort((a, b) => a[1] - b[1]);
    const best = likely[0]?.[1] ?? 0;
    const shaped = likely.filter(([, score]) => score <= best + 10).map(([text]) => (word.length > 1 && word === word.toUpperCase() ? text.toUpperCase() : CAPITAL.test(word) ? text[0].toUpperCase() + text.slice(1) : text));
    return [...new Set(shaped)].filter((text) => text !== word).slice(0, most);
  }
}
