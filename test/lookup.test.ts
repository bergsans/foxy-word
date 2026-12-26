import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { asLookedUp, lookUp } from '../src/shared/lookup';
import { WordGraph } from '../src/shared/spelling/graph';
import { Speller, type Tongue } from '../src/shared/spelling/speller';

const quote = (word: string) => `'${word}'`;
const file = (tongue: Tongue): ArrayBuffer => new Uint8Array(readFileSync(`src/renderer/public/words/${tongue}.words`)).buffer;
const speller = new Speller({ sv: new WordGraph(file('sv')), en: new WordGraph(file('en')) });

describe('looking up a word', () => {
  it('goes to a dictionary for the language', () => {
    expect(lookUp('hjälp', 'sv', '', true, quote)).toEqual({ address: 'https://svenska.se/?q=hj%C3%A4lp' });
    expect(lookUp('hat', 'en', '', true, quote)).toEqual({ address: 'dict://hat' });
    expect(lookUp('hat', 'en', '', false, quote)).toEqual({ address: 'https://en.wiktionary.org/wiki/Special:Search?go=Go&search=hat' });
    expect(lookUp('Hut', undefined, '', true, quote)).toEqual({ address: 'dict://Hut' });
  });
  it('goes wherever somebody has said', () => {
    expect(lookUp('på sned', 'sv', 'dict://%s', true, quote)).toEqual({ address: 'dict://p%C3%A5%20sned' });
    expect(lookUp('hat', 'en', 'https://example.org/words/', false, quote)).toEqual({ address: 'https://example.org/words/hat' });
    expect(lookUp('hat', 'en', 'dict -d wn', false, quote)).toEqual({ command: "dict -d wn 'hat'" });
    expect(lookUp('$& $1', 'en', 'echo %s | wc', false, quote)).toEqual({ command: "echo '$& $1' | wc" });
  });
  it('writes the word as a dictionary does', () => {
    expect(asLookedUp('Hatten')).toBe('hatten');
    expect(asLookedUp('Stockholm', true)).toBe('Stockholm');
    expect(asLookedUp('EU')).toBe('EU');
    expect(asLookedUp('don’t')).toBe("don't");
    expect(asLookedUp('ord\u00adbehandlare')).toBe('ordbehandlare');
  });
  it('knows which of the languages a word is in', () => {
    for (const word of ['räven', 'hatten', 'fallucka']) for (const main of ['sv', 'en'] as const) expect(speller.tongueOf(word, main), word).toBe('sv');
    for (const word of ['although', 'foxes', 'whilst']) for (const main of ['sv', 'en'] as const) expect(speller.tongueOf(word, main), word).toBe('en');
    // In both, and in neither.
    expect([speller.tongueOf('hand', 'sv'), speller.tongueOf('hand', 'en'), speller.tongueOf('brottom', 'sv')]).toEqual(['sv', 'en', 'sv']);
  });
});
