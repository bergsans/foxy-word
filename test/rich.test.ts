import { ChangeSet, Text } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { addSpan, applyPatch, BODY, clearSpans, covered, cut, follow, patchOf, plain, type Para, type Rich, type Span } from '../src/shared/rich';

const H1: Para = { style: 'h1' };
const QUOTE: Para = { style: 'quote' };
const ITEM: Para = { style: 'body', list: 'bullet' };
const doc = (s: string) => Text.of(s.split('\n'));
const bold = (from: number, to: number): Span => ({ from, to, mark: 'bold', value: '' });

function edit(text: string, rich: Rich, change: { from: number; to?: number; insert?: string }, slice?: { text: string } & Rich) {
  const before = doc(text);
  const changes = ChangeSet.of({ ...change, insert: change.insert === undefined ? '' : doc(change.insert) }, before.length);
  const after = changes.apply(before);
  const next = follow(rich, changes, before, after, () => (slice ? { slice } : {}));
  expect(next.lines.length, 'one paragraph per line').toBe(after.lines);
  return { text: after.toString(), ...next, styles: next.lines.map((p) => p.list ?? p.style) };
}

describe('spans', () => {
  it('join, split and clear', () => {
    expect(addSpan([bold(0, 3)], 3, 6, 'bold')).toEqual([bold(0, 6)]);
    expect(clearSpans([bold(0, 9)], 3, 6, 'bold')).toEqual([bold(0, 3), bold(6, 9)]);
    expect(addSpan([{ from: 0, to: 9, mark: 'size', value: '12' }], 3, 6, 'size', '20')).toEqual([
      { from: 0, to: 3, mark: 'size', value: '12' },
      { from: 3, to: 6, mark: 'size', value: '20' },
      { from: 6, to: 9, mark: 'size', value: '12' },
    ]);
  });
  it('superscript and subscript replace each other', () => {
    expect(addSpan([{ from: 0, to: 4, mark: 'sup', value: '' }], 0, 4, 'sub')).toEqual([{ from: 0, to: 4, mark: 'sub', value: '' }]);
  });
  it('covered ignores line ends', () => {
    const d = doc('ab\n\ncd');
    expect(covered([bold(0, 2), bold(4, 6)], d, 0, 6, 'bold')).toBe(true);
    expect(covered([bold(0, 2), bold(4, 5)], d, 0, 6, 'bold')).toBe(false);
    expect(covered([], d, 2, 4, 'bold')).toBe(false);
  });
  it('grow when you type inside or right after, not when you type before', () => {
    const rich = { lines: [BODY], spans: [bold(2, 5)] };
    expect(edit('a fet b', rich, { from: 3, insert: 'x' }).spans).toEqual([bold(2, 6)]);
    expect(edit('a fet b', rich, { from: 5, insert: 'x' }).spans).toEqual([bold(2, 6)]);
    expect(edit('a fet b', rich, { from: 2, insert: 'x' }).spans).toEqual([bold(3, 6)]);
  });
  it('at the start of a line, typing takes the formatting of the line', () => {
    expect(edit('fet', { lines: [BODY], spans: [bold(0, 3)] }, { from: 0, insert: 'x' }).spans).toEqual([bold(0, 4)]);
  });
  it('links do not grow at their end', () => {
    const link: Span = { from: 0, to: 4, mark: 'link', value: 'https://a.se' };
    expect(edit('länk', { lines: [BODY], spans: [link] }, { from: 4, insert: ' x' }).spans).toEqual([link]);
    expect(edit('länk', { lines: [BODY], spans: [link] }, { from: 2, insert: 'x' }).spans).toEqual([{ ...link, to: 5 }]);
  });
  it('replacing text keeps the formatting it had (r, ~, :s)', () => {
    expect(edit('en fet ko', { lines: [BODY], spans: [bold(3, 6)] }, { from: 3, to: 6, insert: 'STOR' }).spans).toEqual([bold(3, 7)]);
  });
  it('disappear with their text', () => {
    expect(edit('en fet ko', { lines: [BODY], spans: [bold(3, 6)] }, { from: 2, to: 7 }).spans).toEqual([]);
  });
});

describe('paragraphs', () => {
  const text = 'Rubrik\nett\ntvå\ntre';
  const rich: Rich = { lines: [H1, BODY, QUOTE, ITEM], spans: [] };
  it('dd takes the paragraph’s formatting with it', () => {
    expect(edit(text, rich, { from: 0, to: 7 }).styles).toEqual(['body', 'quote', 'bullet']);
    expect(edit(text, rich, { from: 7, to: 11 }).styles).toEqual(['h1', 'quote', 'bullet']);
  });
  it('dd on the last line', () => {
    expect(edit(text, rich, { from: 14, to: 18 }).styles).toEqual(['h1', 'body', 'quote']);
  });
  it('dd next to an empty line', () => {
    expect(edit('a\n\nb', { lines: [H1, BODY, QUOTE], spans: [] }, { from: 2, to: 3 }).styles).toEqual(['h1', 'quote']);
    expect(edit('\nb', { lines: [H1, QUOTE], spans: [] }, { from: 0, to: 1 }).styles).toEqual(['quote']);
  });
  it('cc keeps the paragraph', () => {
    expect(edit(text, rich, { from: 0, to: 6 }).styles).toEqual(['h1', 'body', 'quote', 'bullet']);
  });
  it('J keeps the first line’s formatting', () => {
    expect(edit(text, rich, { from: 6, to: 7, insert: ' ' }).styles).toEqual(['h1', 'quote', 'bullet']);
  });
  it('Enter after a heading starts ordinary text, in a list the next item', () => {
    expect(edit(text, rich, { from: 6, insert: '\n' }).styles).toEqual(['h1', 'body', 'body', 'quote', 'bullet']);
    expect(edit(text, rich, { from: 18, insert: '\n' }).styles).toEqual(['h1', 'body', 'quote', 'bullet', 'bullet']);
  });
  it('Enter in the middle of a heading gives two', () => {
    expect(edit(text, rich, { from: 3, insert: '\n' }).styles).toEqual(['h1', 'h1', 'body', 'quote', 'bullet']);
  });
  it('Enter first on a line pushes it down', () => {
    expect(edit(text, rich, { from: 0, insert: '\n' }).styles).toEqual(['body', 'h1', 'body', 'quote', 'bullet']);
    expect(edit(text, rich, { from: 11, insert: '\n' }).styles).toEqual(['h1', 'body', 'quote', 'quote', 'bullet']);
  });
  it('p and P bring the paragraph along', () => {
    const slice = { text: 'Rubrik', lines: [H1], spans: [bold(0, 6)] };
    // p: the line break comes first, so the piece is one character in.
    const below = { text: '\nRubrik', lines: [BODY, H1], spans: [bold(1, 7)] };
    const p = edit(text, rich, { from: 10, insert: '\nRubrik' }, below);
    expect(p.styles).toEqual(['h1', 'body', 'h1', 'quote', 'bullet']);
    expect(p.spans).toEqual([bold(11, 17)]);
    const above = { ...slice, text: 'Rubrik\n', lines: [H1, BODY] };
    expect(edit(text, rich, { from: 11, insert: 'Rubrik\n' }, above).styles).toEqual(['h1', 'body', 'h1', 'quote', 'bullet']);
  });
  it('several edits at once', () => {
    const before = doc(text);
    const changes = ChangeSet.of([{ from: 0, insert: 'x\n' }, { from: 7, to: 11 }, { from: 18, insert: '\ny' }], before.length);
    const after = changes.apply(before);
    const next = follow(rich, changes, before, after);
    expect(after.toString()).toBe('x\nRubrik\ntvå\ntre\ny');
    expect(next.lines.map((p) => p.list ?? p.style)).toEqual(['body', 'h1', 'quote', 'bullet', 'bullet']);
  });
});

describe('undo', () => {
  it('a patch puts back what a change destroyed', () => {
    const text = 'Rubrik\nen fet rad\nslut';
    const rich: Rich = { lines: [H1, QUOTE, ITEM], spans: [bold(2, 13)] };
    const before = doc(text);
    for (let from = 0; from <= text.length; from++) {
      for (let to = from; to <= text.length; to++) {
        for (const insert of ['', 'x', '\n', 'x\ny']) {
          if (from === to && !insert) continue;
          const changes = ChangeSet.of({ from, to, insert: doc(insert) }, before.length);
          const after = changes.apply(before);
          const next = follow(rich, changes, before, after);
          const back = follow(next, changes.invert(before), after, before);
          const restored = applyPatch(back, patchOf(rich, before, from, to), before);
          expect(restored, `${from}-${to} ${JSON.stringify(insert)}`).toEqual(rich);
        }
      }
    }
  });
  it('cuts out pieces with their own numbering', () => {
    const rich: Rich = { ...plain(2), spans: [bold(1, 5)] };
    expect(cut(rich, doc('abc\ndef'), 2, 6)).toEqual({ text: 'c\nde', lines: [BODY, BODY], spans: [bold(0, 3)] });
  });
});
