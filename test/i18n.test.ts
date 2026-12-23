import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { HELP } from '../src/shared/help';
import { find, languageOf, LANGUAGE_NAMES, phrasesOf, setLanguage, several, t } from '../src/shared/i18n';
import { defaults, helpOf, labelOf, OPTIONS } from '../src/shared/options';

afterEach(() => setLanguage('sv'));
const holes = (phrase: string | string[]): string[] => [...new Set([...[phrase].flat().join(' ').matchAll(/\{\{(\w+)\}\}/g)].map(([, name]) => name))].sort();

describe('the language files', () => {
  const swedish = phrasesOf('sv');
  it.each(LANGUAGE_NAMES.filter((name) => name !== 'sv'))('%s has the same phrases as Swedish, with the same holes', (name) => {
    const other = phrasesOf(name);
    expect([...other.keys()].filter((key) => !swedish.has(key))).toEqual([]);
    expect([...swedish.keys()].filter((key) => !other.has(key))).toEqual([]);
    for (const [key, phrase] of swedish) expect(holes(other.get(key)!), key).toEqual(holes(phrase));
  });
  it.each(LANGUAGE_NAMES)('%s says nothing empty', (name) => {
    for (const [key, phrase] of phrasesOf(name)) for (const each of [phrase].flat()) expect(each.trim(), key).not.toBe('');
  });
  it('English is not Swedish', () => {
    const left = [...phrasesOf('en')].filter(([key, phrase]) => /[åäöÅÄÖ]/.test(String(phrase)) && !/swedish/i.test(key + String(phrase)));
    expect(left.map(([key]) => key)).toEqual([]);
  });
});

describe('a phrase', () => {
  it('has its holes filled, and numbers written as people write them', () => {
    expect(t('say.saved', { name: 'kapitel.md', count: 2503 })).toBe('kapitel.md sparad, 2\u00a0503 ord.');
    setLanguage('en');
    expect(t('say.saved', { name: 'chapter.md', count: 2503 })).toBe('chapter.md saved, 2,503 words.');
    expect(t('say.saved', { name: 'chapter.md', count: 1 })).toBe('chapter.md saved, 1 word.');
  });
  it('can have several versions', () => {
    expect(several('fox.sorry').length).toBeGreaterThan(1);
    expect(find('there.is.no.such.phrase')).toBeUndefined();
  });
  it('comes in English, in the language of the computer, or in the one that is chosen', () => {
    expect(defaults().language).toBe('en');
    expect(languageOf('auto', 'sv-SE')).toBe('sv');
    expect(languageOf('auto', 'de-DE')).toBe('en');
    expect(languageOf('sv', 'de-DE')).toBe('sv');
  });
});

describe('the program', () => {
  it.each(LANGUAGE_NAMES)('has a name and a text for every setting and help entry in %s', (name) => {
    setLanguage(name);
    for (const option of OPTIONS) expect(labelOf(option.name) + helpOf(option.name), option.name).not.toMatch(/options\./);
    for (const entry of HELP) expect(entry.title + entry.keys.join(''), entry.id).not.toMatch(/help\.|\{\{/);
  });
  it('has its phrases in the language files and not in the code', () => {
    // What is left in Swedish is there to understand questions, names keys on a Swedish keyboard,
    // or is something to look for in the texts of others, such as how the words of a language are inflected.
    const mayHave = /shared[\\/](help|fox-brain|options|tongue|spelling[\\/]speller|grammar[\\/]\w+)\.ts$|editor[\\/](vim|typing|focus)\.ts$|formats[\\/](layout|latex|latex-read)\.ts$|pretend\.ts$/;
    const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.ts') && !mayHave.test(file));
    for (const file of files) {
      const code = readFileSync(join('src', file), 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, '').replace(/^const SAMPLE = .*$/m, '');
      expect(code, file).not.toMatch(/[åäöÅÄÖ]/);
    }
  });
});
