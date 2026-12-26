import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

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

  describe('--update', () => {
    const [origin, clone] = [join(home, 'origin'), join(home, 'min kopia')];
    const env = { ...process.env, PATH: `${join(home, 'bin')}:${process.env.PATH}`, SYSTEM: 'Darwin', SAID: said, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', ...Object.fromEntries(['AUTHOR', 'COMMITTER'].flatMap((who) => [[`GIT_${who}_NAME`, 'Fox'], [`GIT_${who}_EMAIL`, 'fox@example.org']])) };
    const git = (folder: string, ...args: string[]) => execFileSync('git', args, { cwd: folder, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const commit = (folder: string, name: string, files: Record<string, string>) => {
      for (const [file, text] of Object.entries(files)) writeFileSync(join(folder, file), text);
      git(folder, 'add', '.');
      git(folder, 'commit', '-m', name);
      return git(folder, 'rev-parse', 'HEAD');
    };
    const log = '# What is new\n\n';
    let built = '';
    beforeAll(() => {
      tool(join(home, 'bin', 'npm'), '#!/bin/sh\necho "$@" >> "$SAID"\n');
      mkdirSync(join(origin, 'scripts'), { recursive: true });
      cpSync('scripts/update.mjs', join(origin, 'scripts', 'update.mjs'));
      git(origin, 'init', '-b', 'main');
      built = commit(origin, 'The first one', { 'package.json': '{ "version": "0.5.0" }\n', 'package-lock.json': '{}\n', 'CHANGELOG.md': `${log}## 0.5.0\n\n- Old.\n` });
      git(home, 'clone', origin, clone);
    });
    const record = join(inside.Darwin, '..', 'built');
    const update = (...lines: string[]) => {
      writeFileSync(record, ['version 0.5.0', ...lines, ''].join('\n'));
      writeFileSync(said, '');
      const { status, stdout, stderr } = spawnSync(join(home, 'Darwin', 'foxy'), ['--update'], { cwd: texts, env, encoding: 'utf8' });
      return { status, text: stdout + stderr, did: readFileSync(said, 'utf8').trim().split('\n').filter(Boolean) };
    };
    const here = () => update(`folder ${clone}`, `commit ${built}`);

    it('does nothing when there is nothing new', () => {
      expect(here()).toMatchObject({ status: 0, did: [], text: expect.stringMatching(/Foxy Word 0\.5\.0 is the newest there is\.\n$/) });
    });
    it('fetches, tells what is new, and builds', () => {
      const next = commit(origin, 'A second hat', { 'package.json': '{ "version": "0.5.1" }\n', 'CHANGELOG.md': `${log}## 0.5.1\n\n- **A second hat**, for [the fox](docs/fox.md).\n\n## 0.5.0\n\n- Old.\n` });
      appendFileSync(join(clone, 'package-lock.json'), '\n'); // npm has been there.
      const { status, text, did } = here();
      expect(text).toContain('\n0.5.1\n\n- A second hat, for the fox.\n\nBuilding');
      expect({ status, did }).toEqual({ status: 0, did: ['install --no-audit --no-fund', 'run --silent app -- --quiet'] });
      expect(git(clone, 'rev-parse', 'HEAD')).toBe(next);
      // It was fetched but never put in.
      expect(here().did).toHaveLength(2);
      built = next;
      expect(here().did).toEqual([]);
    });
    it('tells what has been done, when nothing has been written about it', () => {
      commit(origin, 'Mend the hat', { 'hat.txt': 'A hat.\n' });
      expect(here().text).toContain('\n- Mend the hat\n');
    });
    it('does not build for what is only read', () => {
      built = git(clone, 'rev-parse', 'HEAD');
      commit(origin, 'A better README', { 'README.md': 'A hat.\n', 'CHANGELOG.md': `${log}## 0.5.1\n\n- Two hats.\n` });
      expect(here()).toMatchObject({ status: 0, did: [], text: expect.stringMatching(/is the newest there is\.\n$/) });
      expect(readFileSync(join(clone, 'README.md'), 'utf8')).toBe('A hat.\n');
    });
    it('leaves alone what somebody has changed themselves', () => {
      commit(clone, 'My own hat', { 'hat.txt': 'My hat.\n' });
      commit(origin, 'Another hat', { 'hat.txt': 'Another hat.\n' });
      expect(here()).toMatchObject({ status: 1, did: [], text: expect.stringContaining(`changes of your own in ${clone}`) });
      expect(readFileSync(join(clone, 'hat.txt'), 'utf8')).toBe('My hat.\n');
    });
    it('says what to do when there is nothing to build it from', () => {
      expect(update()).toMatchObject({ status: 1, did: [], text: expect.stringContaining('github.com/bergsans/foxy-word/releases') });
      rmSync(clone, { recursive: true });
      expect(here()).toMatchObject({ status: 1, did: [], text: expect.stringContaining(`git clone https://github.com/bergsans/foxy-word.git "${clone}"`) });
    });
    it('has a version, and says what else it can do', () => {
      const ask = (what: string) => execFileSync(join(home, 'Darwin', 'foxy'), [what], { env, encoding: 'utf8' });
      expect(ask('--version')).toBe('Foxy Word 0.5.0\n');
      expect(ask('--help')).toContain('foxy --update');
    });
  });
});
