import { describe, expect, it } from 'vitest';
import { LANGUAGE_NAMES, setLanguage } from '../src/shared/i18n';
import { defaults, OPTIONS, readSet, splitArgs, writeSet } from '../src/shared/options';
import { parseRc, starterRc, updateRc } from '../src/shared/foxyrc';

describe(':set', () => {
  const s = defaults();
  it('switches booleans on, off and over', () => {
    expect(readSet('spell', s)).toEqual({ kind: 'change', name: 'spell', value: true });
    expect(readSet('nospell', s)).toEqual({ kind: 'change', name: 'spell', value: false });
    expect(readSet('spell!', s)).toEqual({ kind: 'change', name: 'spell', value: false });
    expect(readSet('nornu', s)).toEqual({ kind: 'change', name: 'relativenumber', value: false });
  });
  it('knows Vim’s short names', () => {
    expect(readSet('nu', s)).toMatchObject({ name: 'number' });
    expect(readSet('rnu?', s)).toEqual({ kind: 'show', name: 'relativenumber' });
  });
  it('reads numbers, also relative ones, and refuses silly ones', () => {
    expect(readSet('fontsize=22', s)).toMatchObject({ value: 22 });
    expect(readSet('fontsize+=2', s)).toMatchObject({ value: 21 });
    expect(readSet('fontsize-=2', s)).toMatchObject({ value: 17 });
    expect(readSet('lineheight=1,5', s)).toMatchObject({ value: 1.5 });
    expect(readSet('fontsize=900', s)).toMatchObject({ kind: 'error' });
    expect(readSet('fontsize=stor', s)).toMatchObject({ kind: 'error' });
  });
  it('reads choices by value and by Swedish label', () => {
    expect(readSet('theme=ember', s)).toMatchObject({ value: 'ember' });
    expect(readSet('theme=skiffer', s)).toMatchObject({ value: 'slate' });
    expect(readSet('theme=rosa', s)).toMatchObject({ kind: 'error' });
    expect(readSet('spl=en_gb', s)).toEqual({ kind: 'change', name: 'spelllang', value: 'en' });
  });
  it('leaves the engine’s own options to the engine', () => {
    expect(readSet('textwidth=72', s)).toEqual({ kind: 'unknown', name: 'textwidth' });
  });
  it('splits on spaces but not inside names of typefaces', () => {
    expect(splitArgs('nu mdfont="iA Writer Quattro" fs=20')).toEqual(['nu', 'mdfont=iA Writer Quattro', 'fs=20']);
    expect(splitArgs('mdfont=Courier\\ Prime')).toEqual(['mdfont=Courier Prime']);
  });
  it('writes what it reads', () => {
    for (const option of OPTIONS) {
      const value = option.type === 'text' ? 'a "b" \\c d' : option.default;
      const [arg] = splitArgs(writeSet(option.name, value));
      expect(readSet(arg, s), option.name).toEqual({ kind: 'change', name: option.name, value });
    }
  });
});

describe('foxyrc', () => {
  it('reads settings, mappings and comments', () => {
    const rc = parseRc('" hej\nset fs=22 nornu " större\nimap jj <Esc>\nnnoremap <leader>x :w<CR>\nset textwidth=70\nskrutt\n');
    expect(rc.settings).toMatchObject({ fontsize: 22, relativenumber: false });
    expect(rc.mappings).toEqual([
      { mode: 'insert', from: 'jj', to: '<Esc>', noremap: false },
      { mode: 'normal', from: '<Space>x', to: ':w<CR>', noremap: true },
    ]);
    expect(rc.engine).toEqual(['textwidth=70']);
    expect(rc.problems).toEqual([{ line: 6, message: 'Känner inte igen ”skrutt”' }]);
  });
  it.each(LANGUAGE_NAMES)('starts without problems and without changing anything (%s)', (name) => {
    setLanguage(name);
    const rc = parseRc(starterRc());
    setLanguage('sv');
    expect(rc.problems).toEqual([]);
    expect(rc.settings).toEqual(defaults());
  });
  it('changes a setting in place and keeps comments', () => {
    const before = '" mitt\nset nu fs=20 mdfont="Courier Prime" " bra\nimap jj <Esc>\n';
    const after = updateRc(before, 'fontsize', 24);
    expect(after).toBe('" mitt\nset nu fontsize=24 mdfont="Courier Prime" " bra\nimap jj <Esc>\n');
    expect(parseRc(after).settings).toMatchObject({ fontsize: 24, mdfont: 'Courier Prime' });
  });
  it('adds a setting at the end, but not when it is the default', () => {
    expect(updateRc('" x\n\n', 'autosave', true)).toBe('" x\nset autosave\n');
    expect(updateRc('" x\n', 'autosave', false)).toBe('" x\n');
    expect(updateRc('set autosave\n', 'autosave', false)).toBe('set noautosave\n');
  });
  it('does not touch a setting that is commented out', () => {
    expect(updateRc(starterRc(), 'fontsize', 21)).toContain('" set fontsize=21');
    expect(updateRc(starterRc(), 'fontsize', 21).endsWith('set fontsize=21\n')).toBe(true);
  });
});
