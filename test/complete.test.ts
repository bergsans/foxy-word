import { describe, expect, it } from 'vitest';
import { complete, fitting, type Names } from '../src/renderer/complete';

const files: Record<string, string[]> = {
  '': ['Kapitel/', 'bilder/', '2026-12-22-odysseus.md', '2026-12-19-imitate.md', 'räven.md', 'Räven två.docx'],
  'Kapitel/': ['01-tangenten.md', '02-regnet.md'],
};
const names: Names = {
  list: async (folder) => {
    if (!files[folder]) throw new Error('no such folder');
    return files[folder].map((name) => ({ name: name.replace(/\/$/, ''), path: '', folder: name.endsWith('/') }));
  },
  open: () => ['01-tangenten.md', 'räven.md'],
  scripts: async () => ['tydligare.sh', 'wc.py'],
};
/** The lines that Tab gives, one after the other. */
const tab = async (line: string) => {
  const found = await complete(line, names);
  return found?.all.map((each) => line.slice(0, found.from) + each);
};

describe('Tab on the command line', () => {
  it('knows the files in the folder', async () => {
    expect(await tab('e rä')).toEqual(['e räven.md', 'e Räven två.docx']);
    expect(await tab('e ')).toHaveLength(6);
    expect(await tab('vs K')).toEqual(['vs Kapitel/']);
    expect(await tab('sp K')).toEqual(['sp Kapitel/']);
    expect(await tab('vs Kapitel/')).toEqual(['vs Kapitel/01-tangenten.md', 'vs Kapitel/02-regnet.md']);
    expect(await tab('w Kapitel/02')).toEqual(['w Kapitel/02-regnet.md']);
    expect(await tab('e! räven.')).toEqual(['e! räven.md']);
    expect(await tab('e nowhere/x')).toEqual([]);
  });
  it('finds a name by any part of it, when none begins like that', async () => {
    expect(await tab('e odys')).toEqual(['e 2026-12-22-odysseus.md']);
    expect(await tab('e två')).toEqual(['e Räven två.docx']);
    // A Mac writes the dots by themselves.
    expect(fitting(['räven.md'.normalize('NFD')], 'räv'.normalize('NFC'))).toHaveLength(1);
  });
  it('leaves what goes to the shell alone', async () => {
    expect(await tab('w !wc')).toBeUndefined();
    expect(await tab('r !date')).toBeUndefined();
    expect(await tab('%s/a/b')).toBeUndefined();
  });
  it('knows what other commands want', async () => {
    expect(await tab('b rä')).toEqual(['b räven.md']);
    expect(await tab('script ')).toEqual(['script tydligare.sh', 'script wc.py']);
    expect(await tab('colo e')).toEqual(['colo ember']);
    expect(await tab('set theme=')).toEqual(['set theme=auto', 'set theme=acme', 'set theme=ember', 'set theme=slate']);
    expect(await tab('set th')).toEqual(['set theme=']);
    expect(await tab('set typewriter nofo')).toEqual(['set typewriter nofox']);
    expect(await tab('set norel')).toEqual(['set norelativenumber']);
    expect(await tab('set num')).toEqual(['set number']);
  });
  it('knows the commands by their first letters', async () => {
    expect(await tab('gra')).toEqual(['grammar']);
    expect(await tab('vs')).toEqual(['vsplit']);
    expect(await tab('')).toBeUndefined();
  });
});
