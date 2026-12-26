// Where `K` looks up a word. A Swedish one goes to the dictionaries of the Swedish Academy, and
// any other to the dictionary that a Mac has, or to Wiktionary. `keywordprg` may say something else.
import type { Tongue } from './spelling/speller';

export type Lookup = { address: string } | { command: string };

const SWEDISH = 'https://svenska.se/?q=%s';
const MAC = 'dict://%s';
const OTHERS = 'https://en.wiktionary.org/wiki/Special:Search?go=Go&search=%s';

/** `program` is an address with `%s` for the word, or a command, which is given the word last if it has no `%s`. */
export function lookUp(word: string, tongue: Tongue | undefined, program: string, mac: boolean, quote: (word: string) => string): Lookup {
  const where = program.trim() || (tongue === 'sv' ? SWEDISH : mac ? MAC : OTHERS);
  const isAddress = /^(?:https?|dict):/i.test(where);
  const whole = where.includes('%s') ? where : `${where}${isAddress ? '' : ' '}%s`;
  // A function, since a word may have a dollar sign in it.
  const put = (as: string) => whole.replaceAll('%s', () => as);
  return isAddress ? { address: put(encodeURIComponent(word)) } : { command: put(quote(word)) };
}

/** As a dictionary has it: with a small letter, unless that belongs to the word, and without what only shows in print. */
export const asLookedUp = (word: string, name = false): string => {
  const plain = word.normalize('NFC').replace(/[\u00ad\u200b-\u200d\ufeff]/g, '').replace(/[’‘ʼ]/g, "'").replace(/\s+/g, ' ').trim();
  const small = plain.charAt(0).toLowerCase() + plain.slice(1);
  return name || /\p{Lu}/u.test(small) ? plain : small;
};
