import { describe, expect, it } from 'vitest';
import { carryOver } from '../src/shared/carry';
import { BODY, type Para, type Slice } from '../src/shared/rich';

const H1: Para = { style: 'h1' };
const piece: Slice = {
  text: 'Rubrik\ncitron är gul\n\näpple är rött\nbanan',
  lines: [H1, BODY, BODY, { style: 'quote' }, { style: 'body', list: 'bullet' }],
  spans: [
    { from: 7, to: 13, mark: 'bold', value: '' }, // citron
    { from: 31, to: 35, mark: 'italic', value: '' }, // rött
  ],
};
const show = (s: Slice) => ({
  lines: s.lines.map((p) => p.list ?? p.style),
  spans: s.spans.map((x) => `${x.mark}:${s.text.slice(x.from, x.to)}`),
});

describe('text back from a script', () => {
  it('unchanged text keeps everything', () => {
    expect(carryOver(piece, piece.text)).toEqual(piece);
  });
  it('sorted lines bring their formatting along', () => {
    const sorted = piece.text.split('\n').sort((a, b) => a.localeCompare(b, 'sv')).join('\n');
    expect(sorted).toBe('\nbanan\ncitron är gul\nRubrik\näpple är rött');
    expect(show(carryOver(piece, sorted))).toEqual({
      lines: ['body', 'bullet', 'body', 'h1', 'quote'],
      spans: ['bold:citron', 'italic:rött'],
    });
  });
  it('a changed line keeps the formatting of the words that are left', () => {
    const next = carryOver(piece, 'Rubriken\nen citron är gul\n\näpple är mycket rött\nbanan');
    expect(show(next)).toEqual({
      lines: ['h1', 'body', 'body', 'quote', 'bullet'],
      spans: ['bold:citron', 'italic:rött'],
    });
  });
  it('capitals do not lose the bold', () => {
    const next = carryOver(piece, piece.text.toUpperCase());
    expect(show(next).lines).toEqual(['h1', 'body', 'body', 'quote', 'bullet']);
    expect(show(next).spans.join()).toContain('CITRON');
  });
  it('new and missing lines', () => {
    expect(show(carryOver(piece, 'Rubrik\nny rad\nbanan')).lines).toEqual(['h1', 'body', 'bullet']);
    expect(show(carryOver(piece, 'helt annat')).lines.length).toBe(1);
    expect(carryOver(piece, '').lines.length).toBe(1);
  });
});
