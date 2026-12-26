import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** The command `foxy`, beside a program that only writes down what it is given. */
describe.skipIf(process.platform === 'win32')('foxy in the terminal', () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'foxy-')));
  const tool = (path: string, text: string) => {
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, text);
    chmodSync(path, 0o755);
  };
  const said = join(home, 'said');
  tool(join(home, 'bin', 'uname'), '#!/bin/sh\necho $SYSTEM\n');
  tool(join(home, 'bin', 'open'), '#!/bin/sh\nprintf "%s\\n" "$@" > "$SAID"\n');
  // A Mac and Windows take `linux` and `Linux` for the same folder.
  tool(join(home, 'program', 'foxy-word'), '#!/bin/sh\nprintf "%s\\n" "$@" > "$SAID.new"\nmv "$SAID.new" "$SAID"\n');
  const app = join(home, 'Applications', 'Foxy Word.app');
  const inside = { Darwin: join(app, 'Contents', 'Resources', 'foxy'), Linux: join(home, 'program', 'resources', 'foxy') };
  for (const [system, path] of Object.entries(inside)) {
    mkdirSync(join(path, '..'), { recursive: true });
    cpSync('build/foxy', path);
    mkdirSync(join(home, system));
    symlinkSync(path, join(home, system, 'foxy'));
  }
  const texts = join(home, 'Mina texter');
  mkdirSync(texts);
  for (const name of ['räven.md', 'brev.docx', 'lista.txt']) writeFileSync(join(texts, name), '');
  const foxy = async (system: 'Darwin' | 'Linux', ...names: string[]) => {
    writeFileSync(said, '');
    execFileSync(join(home, system, 'foxy'), names, { cwd: texts, env: { ...process.env, PATH: `${join(home, 'bin')}:${process.env.PATH}`, SYSTEM: system, SAID: said } });
    for (let i = 0; i < 100 && !readFileSync(said, 'utf8'); i++) await new Promise((r) => setTimeout(r, 20));
    return readFileSync(said, 'utf8').trim().split('\n');
  };

  it('hands over files the way that a Mac does it', async () => {
    expect(await foxy('Darwin', 'räven.md', 'brev.docx')).toEqual(['-a', app, join(texts, 'räven.md'), join(texts, 'brev.docx')]);
    expect(await foxy('Darwin')).toEqual(['-a', app]);
  });
  it('takes another way for what a Mac would refuse', async () => {
    expect(await foxy('Darwin', 'ny text.md', 'räven.md')).toEqual(['-n', '-a', app, '--args', join(texts, 'ny text.md'), join(texts, 'räven.md')]);
    expect(await foxy('Darwin', 'lista.txt')).toEqual(['-n', '-a', app, '--args', join(texts, 'lista.txt')]);
    expect(await foxy('Darwin', '.')).toEqual(['-n', '-a', app, '--args', `${texts}/.`]);
  });
  it('starts the program on Linux, and does not wait for it', async () => {
    expect(await foxy('Linux', 'räven.md', '/tmp/a b.md')).toEqual([join(texts, 'räven.md'), '/tmp/a b.md']);
  });
});
