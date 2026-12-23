import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { differences } from '../src/shared/changes';

/** `[old|new]` for each of them, and that they lead from one text to the other. */
function told(a: string, b: string): string {
  const all = differences(a, b);
  expect([...all].reverse().reduce((text, { fromA, toA, fromB, toB }) => text.slice(0, fromA) + b.slice(fromB, toB) + text.slice(toA), a)).toBe(b);
  return all.map(({ fromA, toA, fromB, toB }) => `[${a.slice(fromA, toA)}|${b.slice(fromB, toB)}]`).join(' ').replace(/\n/g, '¶');
}

describe('what has changed', () => {
  it('is told in whole words', () => {
    expect(told('Räven satt på fönsterbrädan med svansen om tassarna och en hatt.', 'Räven satt på brädan med svansen runt tassarna, och hade en hatt.')).toBe('[fönsterbrädan|brädan] [om|runt] [|,] [| hade]');
    expect(told('En bok om en adlig ekorre.', 'Boken om en ekorre av adel.')).toBe('[En bok|Boken] [adlig |] [| av adel]');
    expect(told('Han har en hatt.', 'Han hade en stor hatt.')).toBe('[har|hade] [| stor]');
    expect(told('Inget.', 'Inget.')).toBe('');
  });
  it('sees paragraphs that have gone, come and moved', () => {
    expect(told('Ett.\n\nTvå.\n\nTre.\n', 'Ett.\n\nTre.\n')).toBe('[Två.¶¶|]');
    expect(told('Ett.\n\nTvå.\n\nTre.\n', 'Tvåan.\n\nTre.\n\nEtt.\n')).toMatch(/Tvåan/);
    expect(told('Ett stycke. Och ett till.\n', 'Ett stycke.\n\nOch ett till.\n')).toBe('[ |¶¶]');
    expect(told('Ett stycke.\n\nOch ett till.\n', 'Ett stycke. Och ett till.\n')).toBe('[¶¶| ]');
    expect(told('Räven satt på fönsterbrädan.\n\nDet här försvinner.\n\nSlut.\n', 'Räven satt på brädan.\n\nSlut.\nEtt nytt stycke.\n')).toBe('[fönsterbrädan|brädan] [¶Det här försvinner.¶|] [|Ett nytt stycke.¶]');
    // Everything is something else.
    expect(told('Räven satt på brädan.\nSlut.\n', 'En hare sprang förbi.\nOch en igelkott.\n')).toMatch(/^\[Räven .*¶\|En hare .*¶\]$/);
    expect(told('', 'Allt är nytt.')).toBe('[|Allt är nytt.]');
    expect(told('Allt.', '')).toBe('[Allt.|]');
    expect(told('a\nb', 'a\nb\nc')).toBe('[|¶c]');
  });
  it('does not take long, whatever has happened to the text', () => {
    const text = readFileSync('README.md', 'utf8').repeat(4);
    const start = performance.now();
    expect(told(text, text.replace('Vim', 'Emacs'))).toBe('[Vim|Emacs]');
    expect(performance.now() - start).toBeLessThan(150);
    told(text, text.split(' ').reverse().join(' '));
    told(text, text.split('\n').reverse().join('\n'));
    expect(performance.now() - start).toBeLessThan(5000);
  });
});
