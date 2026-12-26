import { readFileSync } from 'node:fs';
import { EditorState, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { markdownMode } from '../src/renderer/editor/markdown';
import { allWrong, nextWrong, putRight, spellcheck, wordAt } from '../src/renderer/editor/spelling';
import { Checker, type Tongue } from '../src/renderer/spelling';
import { WordGraph } from '../src/shared/spelling/graph';
import { changeOwn, isIn, readOwn } from '../src/shared/spelling/own';
import { Speller } from '../src/shared/spelling/speller';
import { tokensIn } from '../src/shared/spelling/text';
import { tongueIn } from '../src/shared/tongue';

const file = (tongue: Tongue): ArrayBuffer => new Uint8Array(readFileSync(`src/renderer/public/words/${tongue}.words`)).buffer;
const graphs = { sv: new WordGraph(file('sv')), en: new WordGraph(file('en')) };
const speller = new Speller(graphs);
const words = (text: string) => text.split(' ');

describe('the word lists', () => {
  it('say where they come from', () => {
    expect(graphs.sv.about).toMatch(/SALDO.*CC BY 4\.0/);
    expect(graphs.en.about).toMatch(/SCOWL/);
  });
  it.each(words('räven skrev boken ordbehandlare stavningskontroll sjuksköterskorna fallucka kaffekopp vardagsrummets Kristianstad Birgitta EU:s tv:n e-post Göteborgs-Posten'))('”%s” is Swedish', (word) => {
    expect(speller.knows(word, 'sv')).toBe(true);
  });
  it.each(words("colour centre realise realize organise organize travelled grey jewellery theatre isn't fox’s foxes’ whilst Cambridge"))('“%s” is English', (word) => {
    expect(speller.knows(word, 'en')).toBe(true);
  });
  it.each(words('skrivver blidde brottom intresant nåjon jätemycket påväg sjukskötterska'))('”%s” is not Swedish', (word) => {
    expect(speller.knows(word, 'sv')).toBe(false);
  });
  it.each(words('color center traveled gray jewelry theater analyze recieve definately seperate alot untill'))('“%s” is not British English', (word) => {
    expect(speller.knows(word, 'en')).toBe(false);
  });
  it('are used together: a word from the other language is right as well', () => {
    for (const word of words('deadline workflow mindfulness the although')) expect(speller.knows(word, 'sv'), word).toBe(true);
    for (const word of words('lagom fika smörgåsbord och räven')) expect(speller.knows(word, 'en'), word).toBe(true);
    // But not when it is wrong there, too.
    for (const word of words('definately color jewelry')) expect(speller.knows(word, 'sv'), word).toBe(false);
    for (const word of words('skrivver brottom')) expect(speller.knows(word, 'en'), word).toBe(false);
  });
});

describe('suggestions', () => {
  it.each([
    ['skrivver', 'skriver'], ['intresant', 'intressant'], ['sjukskötterska', 'sjuksköterska'], ['påväg', 'på väg'], ['Påväg', 'På väg'], ['STAVFELL', 'STAVFEL'], ['ordbehandlingsprogramm', 'ordbehandlingsprogram'],
  ])('”%s” was ”%s”', (written, meant) => {
    expect(speller.suggest(written, 'sv')[0]).toBe(meant);
  });
  it.each([
    ['recieve', 'receive'], ['definately', 'definitely'], ['color', 'colour'], ['Color', 'Colour'], ['center', 'centre'], ['alot', 'a lot'], ['english', 'English'],
  ])('“%s” was “%s”', (written, meant) => {
    expect(speller.suggest(written, 'en')[0]).toBe(meant);
  });
  it('do not have the word as it was, or as a name', () => {
    expect(speller.suggest('color', 'en')).not.toContain('Color');
  });
  it('are never rude', () => {
    expect(speller.suggest('comming', 'en')).toEqual(expect.arrayContaining(['coming']));
    for (const [word, tongue] of [['comming', 'en'], ['shitt', 'en'], ['skrit', 'sv'], ['kukk', 'sv']] as const) expect(speller.suggest(word, tongue).join(' '), word).not.toMatch(/cumm|shit|skit|kuk/);
    expect(speller.knows('skit', 'sv')).toBe(true); // But they are words.
  });
  it('look first in the language around the word', () => {
    expect(speller.suggest('definately', 'sv')[0]).toBe('definitely');
    expect(speller.suggest('familly', 'sv', 'en')[0]).toBe('family');
  });
});

describe('the words in a text', () => {
  const of = (text: string) => tokensIn(text).map(({ word }) => word);
  it('are words, and not addresses, files or tags', () => {
    expect(of('Se https://exempel.se/felstavatt, ~/texter/brevv.md och #tagg, dvs. t.ex. EU:s e-post.')).toEqual(['Se', 'och', 'dvs', 'EU:s', 'e-post']);
    expect(of('hon@exempel.se skrev i boken.docx')).toEqual(['skrev', 'i']);
  });
  it('may be names in the middle of a sentence', () => {
    expect(tokensIn('Igår läste jag Trotzig. Bra bok, sa Gnorp.').filter(({ name }) => name).map(({ word }) => word)).toEqual(['Trotzig', 'Gnorp']);
  });
});

describe('words of one’s own', () => {
  it('are read as Vim has them', () => {
    const own = readOwn('# mina\nfoxig\nGnorp\nstavning/!\nblorf\nblorf/!\n');
    expect([...own.right]).toEqual(['foxig', 'Gnorp']);
    expect([...own.wrong]).toEqual(['stavning', 'blorf']);
    expect(isIn(own.right, 'Foxig')).toBe(true);
    expect(isIn(own.right, 'FOXIG')).toBe(true);
    expect(isIn(own.right, 'Gnorps')).toBe(true);
    expect(isIn(own.right, 'gnorp')).toBe(false);
  });
  it('are added and taken back without touching the rest', () => {
    let text = '# mina\n\nfoxig\n';
    text = changeOwn(text, 'blorf', 'right');
    expect(text).toBe('# mina\n\nfoxig\nblorf\n');
    text = changeOwn(text, 'blorf', 'wrong');
    expect(text).toBe('# mina\n\nfoxig\nblorf/!\n');
    expect(changeOwn(text, 'blorf')).toBe('# mina\n\nfoxig\n');
    expect(changeOwn('blorf\n', 'blorf')).toBe('');
  });
});

describe('the language of a text', () => {
  it.each([
    ['sv-SE', 'Det här är en text på svenska, och den är inte lång.'], ['en-GB', 'This is a text in English, and it is not a long one.'],
    ['de-DE', 'Das ist ein Text auf Deutsch, und er ist nicht lang.'], ['da-DK', 'Det her er en tekst på dansk, og den er ikke lang, men hvad så?'],
  ])('is %s', (locale, text) => expect(tongueIn(text)?.locale).toBe(locale));
  it('is not known when there is hardly any text', () => expect(tongueIn('Räven')).toBeUndefined());
});

describe('in the editor', () => {
  let checker: Checker;
  beforeAll(async () => {
    vi.stubGlobal('fetch', async (url: URL) => ({ arrayBuffer: async () => file(/sv/.test(url.pathname.split('/').pop()!) ? 'sv' : 'en') }));
    checker = new Checker(() => {});
    await checker.wake();
    vi.unstubAllGlobals();
  });
  const open = (doc: string, tongue?: Tongue, more: Extension = []) => new EditorView({ state: EditorState.create({ doc, extensions: [spellcheck({ checker, tongue, otherwise: 'sv' }), more] }), parent: document.body });
  const wrong = (doc: string, tongue?: Tongue) => allWrong(open(doc, tongue)).map(({ word }) => word);

  it('the text decides which language it is', () => {
    expect(wrong('Det här är en text på svenska, med en deadline och en skrivver.')).toEqual(['skrivver']);
    expect(wrong('This is a text in English, with some fika and a skrivver in the center.')).toEqual(['skrivver', 'center']);
    expect(wrong('Das ist ein Text auf Deutsch, und er ist nicht lang. Das Wort ist gut.')).toEqual([]);
  });
  it('unless somebody has decided', () => {
    expect(wrong('Das ist ein Text auf Deutsch, und er ist nicht.', 'sv')).toEqual([]); // Still a sentence in another language.
    expect(wrong('gray skrivver', 'en')).toEqual(['gray', 'skrivver']);
  });
  it('a sentence in another language is left alone, and so are names', () => {
    expect(wrong('Det här är en text på svenska. Wovon man nicht sprechen kann, darüber muss man schweigen. Så skrev den där Gnorpzig, och det är inte felstavatt.')).toEqual(['felstavatt']);
  });
  it('what a note is called is nobody’s spelling, but what it says is', () => {
    const view = open('Det här är en text på svenska.[^hattt] Den är inte lång.\n\n[^hattt]: Och det här är en nott.\n', undefined, markdownMode(true));
    expect(allWrong(view).map(({ word }) => word)).toEqual(['nott']);
  });
  it('one gets from each to the next, and around', () => {
    const view = open('Ett ord som är fell.\n\nEtt som är rätt.\n\nOch det är inte skrivver, men brottom.');
    const at = (from: number, forward: boolean) => nextWrong(view, from, forward)?.word;
    const second = view.state.doc.toString().indexOf('skrivver');
    expect([at(0, true), at(second - 1, true), at(second, true), at(second + 20, true)]).toEqual(['skrivver', 'skrivver', 'brottom', 'skrivver']);
    expect([at(second, false), at(second + 1, false), at(0, false)]).toEqual(['brottom', 'skrivver', 'brottom']);
  });
  it('only the letters that differ are changed', () => {
    const changes: unknown[] = [];
    const view = open('Det är inte skrivver.', undefined, EditorView.updateListener.of((update) => update.changes.iterChanges((from, to, _from, _to, insert) => changes.push([from, to, insert.toString()]))));
    const word = wordAt(view, 13)!;
    expect(word).toMatchObject({ word: 'skrivver', wrong: true });
    putRight(view, word, 'skriver');
    expect(view.state.doc.toString()).toBe('Det är inte skriver.');
    expect(changes).toEqual([[17, 18, '']]);
  });
});
