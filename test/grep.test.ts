import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { grep } from '../src/main/grep';
import { newMeta } from '../src/shared/document';
import { findHit, readGrep, type GrepRequest } from '../src/shared/grep';
import { writeDocx } from '../src/renderer/formats/docx-write';
import { fromMarkdown } from '../src/renderer/formats/markdown';

vi.mock('electron', () => ({ app: { getPath: () => '/', isPackaged: false } }));

describe('what is typed after :grep', () => {
  it('is what to look for, spaces and all, after the flags', () => {
    expect(readGrep('  den gamla räven ')).toEqual({ pattern: 'den gamla räven', flags: [], globs: [] });
    expect(readGrep('"den  gamla"')).toEqual({ pattern: 'den  gamla', flags: [], globs: [] });
    expect(readGrep('-w -sF räv')).toEqual({ pattern: 'räv', flags: ['-w', '-sF'], globs: [] });
    expect(readGrep("-g '*.tex' -g !draft* x")).toEqual({ pattern: 'x', flags: [], globs: ['*.tex', '!draft*'] });
    expect(readGrep('-- -foo')).toEqual({ pattern: '-foo', flags: [], globs: [] });
    expect(readGrep('--pre=rm x')).toEqual({ wrong: '--pre=rm' });
    expect(readGrep('-g')).toEqual({ wrong: '-g' });
    expect(readGrep('')).toEqual({ pattern: '', flags: [], globs: [] });
  });
  it('is found again when the line has changed', () => {
    const hit = { path: '', line: 1, from: 4, before: 'Den ', match: 'räv', after: 'en' };
    expect(findHit('Den räven', hit)).toBe(4);
    expect(findHit('Sade: Den räven', hit)).toBe(10);
    expect(findHit('En räv', hit)).toBe(3);
    expect(findHit('Ingen här', hit)).toBeUndefined();
  });
});

describe('searching every text in a folder', () => {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'foxy-')));
  for (const name of ['kapitel', 'node_modules', '.gömt']) mkdirSync(join(folder, name));
  const put = (name: string, content: string | Uint8Array) => writeFileSync(join(folder, name), content);
  put('a.md', '# Räven\n\nEn räv, och en räv till. RÄV!\n');
  put('kapitel/b.tex', 'En \\emph{räv} i LaTeX.\r\nSlut.\r\n');
  put('kapitel/c.docx', writeDocx(fromMarkdown('# Hatten\n\nHatten hade tillhört en **rä**v, sades det.\n\n- en räv i en lista\n', newMeta('ET Book', 'indent'))));
  put('gammal.txt', Buffer.from('En räv från förr.', 'latin1'));
  put('kod.js', 'räv()');
  put('node_modules/d.md', 'räv');
  put('.gömt/e.md', 'räv');
  put('trasig.docx', 'räv');
  put('~$c.docx', 'räv');
  put('.gitignore', 'a.md\n');
  copyFileSync('test/fixtures/article.pdf', join(folder, 'article.pdf'));
  const look = async (pattern: string, more: Partial<GrepRequest> = {}) => {
    const found = await grep({ folder, pattern, capitals: 'smart', flags: [], globs: [], unsaved: [], ...more });
    return found.ok ? found.hits.map(({ path, line, from, before, match, after }) => `${relative(folder, path).replaceAll('\\', '/')}:${line}:${from} ${before.slice(-8)}[${match}]${after.slice(0, 8)}`) : found.message;
  };
  it('finds each place, in Word files too', async () => {
    expect(await look('räv')).toEqual([
      'a.md:1:2 # [Räv]en', 'a.md:3:3 En [räv], och en', 'a.md:3:15  och en [räv] till. R', 'a.md:3:25 v till. [RÄV]!', 'kapitel/b.tex:1:9 n \\emph{[räv]} i LaTe',
      'kapitel/c.docx:2:24 hört en [räv], sades ', 'kapitel/c.docx:3:3 en [räv] i en li', 'gammal.txt:1:3 En [räv] från fö',
    ]);
  });
  it('goes by capital letters when there are any, and by the flags', async () => {
    expect(await look('RÄV')).toEqual(['a.md:3:25 v till. [RÄV]!']);
    expect(await look('RÄV', { capitals: 'any' })).toHaveLength(8);
    expect(await look('räv', { flags: ['-w'], capitals: 'same' })).toHaveLength(6);
    expect(await look('räv', { globs: ['*.docx'] })).toHaveLength(2);
    expect(await look('räv', { globs: ['*.tex', '*.js'] })).toEqual(['kapitel/b.tex:1:9 n \\emph{[räv]} i LaTe', 'kod.js:1:0 [räv]()']);
  });
  it('counts the lines as they are when the text is open', async () => {
    put('lines.md', 'A hat.\u2028\u2028A pipe, a weasel.\nA weasel.\n');
    expect(await look('weasel')).toEqual(['lines.md:3:10 pipe, a [weasel].', 'lines.md:4:2 A [weasel].']);
    rmSync(join(folder, 'lines.md'));
  });
  it('takes a pattern, and otherwise the words as they stand', async () => {
    expect(await look('^#? ?h?atten|slut\\.$')).toEqual(['kapitel/b.tex:2:0 [Slut.]', 'kapitel/c.docx:1:0 [Hatten]', 'kapitel/c.docx:2:0 [Hatten] hade ti']);
    expect(await look('räv}')).toEqual(['kapitel/b.tex:1:9 n \\emph{[räv}] i LaTeX']);
    expect(await look('(räv')).toEqual([]);
    put('p.md', 'Någon (räven) kom.\n');
    expect(await look('(räv')).toEqual(['p.md:1:6 Någon [(räv]en) kom.']);
  });
  it('takes one kind of quotation mark for another', async () => {
    put('q.md', 'It’s “over”.\n');
    expect(await look(`it's "over"`)).toEqual(['q.md:1:0 [It’s “over”].']);
    expect(await look(`["]over`)).toEqual([]);
    expect(await look(`it's`, { flags: ['-F'] })).toEqual([]);
  });
  it('searches what is not saved as it is now', async () => {
    const path = join(folder, 'a.md');
    expect(await look('räv', { unsaved: [{ path, text: 'Nytt.\nEn enda räv.\n' }], globs: ['*.md'] })).toEqual(['a.md:2:8 En enda [räv].', 'p.md:1:7 Någon ([räv]en) kom.']);
    expect(await look('räv', { unsaved: [{ path: `${folder}-other/x.md`, text: 'räv' }], globs: ['p.md'] })).toHaveLength(1);
    expect(await look('räv', { unsaved: [{ path, text: 'räv' }], globs: ['*.tex'] })).toHaveLength(1);
  });
});
