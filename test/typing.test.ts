import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { sentenceAt } from '../src/renderer/editor/focus';
import { improve, onlyLines } from '../src/renderer/editor/typing';

/** Types a text one character at a time. */
const type = (text: string, quotes: 'sv' | 'en' = 'sv', markdown = false) =>
  [...text].reduce((before, ch) => {
    const better = improve(before, ch, quotes, markdown);
    return better ? before.slice(0, before.length - better.remove) + better.insert : before + ch;
  }, '');

describe('typographic signs', () => {
  it('Swedish quotation marks are the same on both sides', () => {
    expect(type('Han sa "hej" till \'henne\'.')).toBe('Han sa ”hej” till ’henne’.');
  });
  it('English ones are not', () => {
    expect(type('He said "hi" ("yes")', 'en')).toBe('He said “hi” (“yes”)');
    expect(type("it's 'so'", 'en')).toBe('it’s ‘so’');
  });
  it('dashes and ellipsis', () => {
    expect(type('1939--1945')).toBe('1939–1945');
    expect(type('så --- nej')).toBe('så — nej');
    expect(type('nja...')).toBe('nja…');
  });
  it('leaves rules and settings in Markdown alone', () => {
    expect(type('---', 'sv', true)).toBe('---');
    expect(type('| --- | :---: |', 'sv', true)).toBe('| --- | :---: |');
    expect(type('ord -- ord', 'sv', true)).toBe('ord – ord');
  });
});

describe('a text without form', () => {
  it('has nothing but lines, whatever way they came there', () => {
    const state = EditorState.create({ doc: 'A fox', extensions: onlyLines });
    const { newDoc, newSelection } = state.update({ changes: [{ from: 0, insert: 'Hats\u2028\u2028' }, { from: 5, insert: '\u2029and a\nbadger' }], selection: { anchor: 6 } });
    expect(newDoc.toString()).toBe('Hats\n\nA fox\nand a\nbadger');
    expect([newDoc.lines, newSelection.main.head]).toEqual([5, 6]);
  });
});

describe('sentences', () => {
  const at = (text: string, needle: string) => {
    const { from, to } = sentenceAt(text, text.indexOf(needle));
    return text.slice(from, to).trim();
  };
  it('finds the one you are in', () => {
    const text = 'Det regnade. Räven gick ut! Varför då? Ingen visste.';
    expect(at(text, 'regnade')).toBe('Det regnade.');
    expect(at(text, 'gick')).toBe('Räven gick ut!');
    expect(at(text, 'visste')).toBe('Ingen visste.');
  });
  it('does not stop at Swedish abbreviations', () => {
    const text = 'Han åt t.ex. Annas bullar, bl.a. de med mandel. Sedan sov han.';
    expect(at(text, 'bullar')).toBe('Han åt t.ex. Annas bullar, bl.a. de med mandel.');
  });
  it('includes the closing quotation mark', () => {
    expect(at('”Kom nu!” ropade hon. Han kom.', 'ropade')).toBe('”Kom nu!” ropade hon.');
  });
});
