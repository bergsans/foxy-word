import { describe, expect, it } from 'vitest';
import { compose, GROUPS, HELP, keyCaps, search } from '../src/shared/help';

describe('the fox’s knowledge', () => {
  it('has entries with their own names, in groups that exist', () => {
    expect(new Set(HELP.map((e) => e.id)).size).toBe(HELP.length);
    for (const entry of HELP) {
      expect(GROUPS, entry.id).toContain(entry.group);
      expect(entry.keys.length || entry.more, entry.id).toBeTruthy();
    }
  });
  it.each([
    ['hur tar jag bort ett stycke', 'delete-paragraph'],
    ['fetstil', 'bold'],
    ['göra text kursiv', 'italic'],
    ['spara som word', 'save-as'],
    ['mörkt läge', 'theme'],
    ['hur kommer jag ut', 'quit'],
    ['ångra', 'undo'],
    ['köra ett skript', 'scripts'],
    ['stavningskontroll', 'spell'],
    ['ciw', 'change-word'],
    ['styckeindelning', 'indent-style'],
    ['radnummer', 'line-numbers'],
    ['större text', 'zoom'],
    ['lämna helskärm', 'fullscreen'],
  ])('finds an answer to ”%s”', (question, id) => {
    expect(search(question).slice(0, 4).map((e) => e.id)).toContain(id);
  });
  it('finds nothing in nonsense', () => {
    expect(search('kvantfysik och blåbär')).toEqual([]);
  });
});

describe('composed commands', () => {
  it('follow Vim’s grammar', () => {
    expect(compose('radera', 'ordet')).toEqual({ keys: 'diw', text: 'Raderar ordet.' });
    expect(compose('radera', 'ordet', 3)).toEqual({ keys: 'd3w', text: 'Raderar 3 ord framåt.' });
    expect(compose('fetstil', 'meningen')).toEqual({ keys: '<Space>bis', text: 'Gör fet: meningen.' });
    expect(compose('kopiera', 'stycket', 2).keys).toBe('y2ap');
  });
});

describe('drawing keys', () => {
  it('splits them into caps', () => {
    expect(keyCaps('<Space>biw', true)).toEqual(['mellanslag', 'b', 'i', 'w']);
    expect(keyCaps('<Mod-b>', true)).toEqual(['⌘B']);
    expect(keyCaps('<Mod-S-s>', false)).toEqual(['Ctrl+Skift+S']);
    expect(keyCaps('<Mod-->', true)).toEqual(['⌘-']);
    expect(keyCaps('<C-r>', true)).toEqual(['⌃R']);
    expect(keyCaps(':%s/a/b/g<CR>', true)).toEqual([':%s/a/b/g', 'Retur']);
    expect(keyCaps('g<C-g>', false)).toEqual(['g', 'Ctrl+G']);
  });
});
