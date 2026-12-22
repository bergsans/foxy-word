// Sets text with LaTeX, if the computer has it. The work is done in a folder of its own, and
// what is in the text may not start other programs.
import { app } from 'electron';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { constants, rmSync } from 'node:fs';
import { access, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, delimiter, dirname, join } from 'node:path';
import type { TypesetRequest, TypesetResult } from '../shared/api';
import { t } from '../shared/i18n';
import { searchPath } from './shell';

const windows = process.platform === 'win32';
const PATIENCE = 120_000;
/** Tectonic fetches what a document needs, the first time it is needed. */
const PATIENCE_ON_THE_LINE = 600_000;
const room = () => join(app.getPath('temp'), `foxy-word-${process.pid}`);

const places = new Map<string, string>();
/** Looks again every time until it is found, since it may have been installed in the meantime. */
async function find(names: string[]): Promise<string | undefined> {
  const folders = [...(await searchPath()).split(delimiter), '/Library/TeX/texbin', '/opt/homebrew/bin', '/usr/local/bin'];
  for (const name of names) {
    if (places.has(name)) return name;
    for (const folder of new Set(folders)) {
      const file = join(folder, windows ? `${name}.exe` : name);
      if (!(await access(file, constants.X_OK).then(() => true, () => false))) continue;
      places.set(name, file);
      return name;
    }
  }
  return undefined;
}

/** There are several kinds of LaTeX. Some documents say which one they want, and others show it. */
function enginesFor(source: string): string[] {
  const all = ['pdflatex', 'xelatex', 'lualatex'];
  const asked = /^%\s*!TEX\s+(?:TS-)?program\s*=\s*(\w+)/im.exec(source)?.[1].toLowerCase();
  if (asked && all.includes(asked)) return [asked, ...all.filter((name) => name !== asked).reverse()];
  if (/\\ifPDFTeX/.test(source)) return all;
  return /\\usepackage(\[[^\]]*\])?\{[^}]*(fontspec|unicode-math|polyglossia|xeCJK|luatexja)/.test(source) ? ['xelatex', 'lualatex'] : all;
}

const running = new Map<string, ChildProcess>();
function stop(key: string): void {
  const child = running.get(key);
  running.delete(key);
  if (!child?.pid) return;
  if (windows) execFile('taskkill', ['/pid', String(child.pid), '/t', '/f'], () => {});
  else try {
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    child.kill('SIGKILL');
  }
}

/** What went wrong, and on which line, from what LaTeX has written about it. */
function complaint(log: string): { message: string; line?: number } {
  const [, line, first] = /^(?:error: )?(?:\.[\\/])?text\.tex:(\d+): (.*)$/m.exec(log) ?? [];
  const plain = /^(?:! |error: )(.*)$/m.exec(log)?.[1];
  const [, at, until] = /^l\.(\d+) (.*)$/m.exec(log) ?? [];
  const message = (first ?? plain ?? t('pdf.unknown')).replace(/^(LaTeX|Package \w+) Error: /, '').replace(/^==> /, '').trim();
  // The command that it does not know is the last one that it has read.
  const unknown = /^Undefined control sequence\.?$/.test(message) && /\\(?:[\p{L}@]+|.)\s*$/u.exec(until ?? '')?.[0].trim();
  return { message: unknown ? `${message.replace(/\.$/, '')} ${unknown}` : message, line: Number(line ?? at) || undefined };
}

/** A new text takes the place of one that is not ready yet, if it is for the same thing. */
export async function typeset(window: number, { id, purpose, source, path, files = [] }: TypesetRequest): Promise<TypesetResult> {
  const key = purpose === 'save' ? `${window} ${id}` : `${window} ${purpose}`;
  stop(key);
  const engine = await find(enginesFor(source));
  const program = engine ? ((await find(['latexmk'])) ?? engine) : await find(['tectonic']);
  if (!program) return { ok: false, reason: 'missing', message: t(process.platform === 'darwin' ? 'pdf.missingMac' : 'pdf.missing') };

  const folder = join(room(), `${id}-${purpose}`.replace(/\W/g, '-'));
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, 'text.tex'), source);
  for (const { name, bytes } of files) {
    const parts = name.split('/');
    if (parts.some((part) => /^\.{0,2}$/.test(part) || part !== basename(part))) continue; // It has to stay in there.
    const place = join(folder, ...parts);
    await mkdir(dirname(place), { recursive: true });
    await writeFile(place, bytes);
  }
  await rm(join(folder, 'text.pdf'), { force: true });
  const before = await access(join(folder, 'text.aux')).then(() => true, () => false);

  const common = ['-interaction=nonstopmode', '-halt-on-error', '-file-line-error'];
  const own = path ? dirname(path) : undefined;
  const args = program === 'tectonic'
    ? ['-X', 'compile', '--keep-logs', ...(own ? ['-Z', `search-path=${own}`] : []), 'text.tex']
    : program === 'latexmk'
      ? ['-norc', engine === 'pdflatex' ? '-pdf' : `-${engine}`, ...common, '-latexoption=-no-shell-escape', 'text.tex']
      : [...common, '-no-shell-escape', 'text.tex'];
  // An empty entry at the end means the usual places as well.
  const from = [folder, ...(own ? [own] : []), ''].join(delimiter);
  const env = { ...process.env, PATH: [dirname(places.get(program)!), await searchPath()].join(delimiter), TEXINPUTS: from, BIBINPUTS: from, BSTINPUTS: from, openout_any: 'p', max_print_line: '1000' };

  let late = false;
  const once = () => new Promise<{ code: number | null; said: string; stopped: boolean }>((resolve) => {
    const child = spawn(places.get(program)!, args, { cwd: folder, env, detached: !windows, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    running.set(key, child);
    let said = '';
    const hear = (chunk: Buffer) => (said = (said + chunk.toString('utf8')).slice(-200_000));
    child.stdout.on('data', hear);
    child.stderr.on('data', hear);
    const clock = setTimeout(() => {
      late = true;
      stop(key);
    }, program === 'tectonic' ? PATIENCE_ON_THE_LINE : PATIENCE);
    const done = (code: number | null) => {
      clearTimeout(clock);
      const stopped = running.get(key) !== child;
      if (!stopped) running.delete(key);
      resolve({ code, said, stopped });
    };
    child.on('error', () => done(null));
    child.on('close', done);
  });

  let result = await once();
  if (before && !result.stopped && result.code !== 0) {
    // What was written down the last time may be about something that is no longer in the text.
    for (const file of await readdir(folder)) if (/^text\.(?!tex$)/.test(file)) await rm(join(folder, file), { force: true });
    result = await once();
  }
  const log = async () => `${await readFile(join(folder, 'text.log'), 'latin1').then((bytes) => Buffer.from(bytes, 'latin1').toString('utf8'), () => '')}\n${result.said}`;
  // Without latexmk, somebody has to see that the references have found their places.
  for (let turn = 0; turn < 2 && !result.stopped && program === engine && result.code === 0 && /Rerun to get|rerun LaTeX|No file text\.toc/i.test(await log()); turn++) result = await once();
  if (late) return { ok: false, reason: 'failed', message: t('pdf.late') };
  if (result.stopped) return { ok: false, reason: 'stopped', message: '' };
  // When something is wrong in the text there is no PDF. A missing list of references is not that wrong.
  const pdf = await readFile(join(folder, 'text.pdf')).catch(() => undefined);
  if (pdf?.length) return { ok: true, pdf: new Uint8Array(pdf) };
  return { ok: false, reason: 'failed', ...complaint(await log()) };
}

/** When the program quits there is no time to wait for anything. */
export function cleanUp(): void {
  for (const key of [...running.keys()]) stop(key);
  try {
    rmSync(room(), { recursive: true, force: true });
  } catch {
    // The system empties this place by itself.
  }
}
