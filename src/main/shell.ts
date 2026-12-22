// Commands and scripts. Text goes in, and what the command prints comes out.
import { app } from 'electron';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { constants } from 'node:fs';
import { access, chmod, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import type { Script, ShellRequest, ShellResult } from '../shared/api';
import { locale, t } from '../shared/i18n';
import { configFolder } from './config';

const windows = process.platform === 'win32';
const OUTPUT_LIMIT = 30 * 1024 * 1024;

const usualShell = (): string => (windows ? process.env.ComSpec ?? 'cmd.exe' : process.env.SHELL ?? '/bin/sh');

let path: Promise<string> | undefined;
/**
 * A program that is started from the Dock does not get the PATH that the terminal has, so
 * the shell is asked for it. Otherwise nothing that Homebrew installed would be found.
 */
export function searchPath(): Promise<string> {
  path ??= new Promise((resolve) => {
    const own = process.env.PATH ?? '';
    if (windows) return resolve(own);
    const more = ['/opt/homebrew/bin', '/usr/local/bin', join(app.getPath('home'), '.local/bin'), '/usr/bin', '/bin'];
    execFile(usualShell(), ['-ilc', 'printf "\\n__FOXY__%s__FOXY__\\n" "$PATH"'], { timeout: 5000 }, (_error, stdout) => {
      const asked = /__FOXY__(.*?)__FOXY__/s.exec(stdout ?? '')?.[1] ?? own;
      resolve([...new Set([...asked.split(':'), ...own.split(':'), ...more])].filter(Boolean).join(':'));
    });
  });
  return path;
}

const running = new Map<string, ChildProcess>();
export function stop(key: string): void {
  const child = running.get(key);
  if (!child?.pid) return;
  // The shell and everything it has started.
  if (windows) execFile('taskkill', ['/pid', String(child.pid), '/t', '/f'], () => {});
  else {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      child.kill('SIGTERM');
    }
  }
}

/** How a script is started when it does not say so itself. */
const RUNNERS: Record<string, string[]> = {
  '.sh': ['sh'], '.bash': ['bash'], '.zsh': ['zsh'], '.py': [windows ? 'python' : 'python3'], '.js': ['node'], '.mjs': ['node'], '.rb': ['ruby'], '.pl': ['perl'], '.awk': ['awk', '-f'], '.sed': ['sed', '-f'],
  '.ps1': ['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File'], '.bat': [], '.cmd': [],
};

interface Command {
  file: string;
  args: string[];
  env?: Record<string, string>;
}
/** In Windows, everything goes through a console that is told to speak UTF-8. Otherwise ö comes back as something else. */
const inConsole = (words: string[], env?: Command['env']): Command => ({ file: 'cmd.exe', args: ['/d', ...(env ? ['/v:on'] : []), '/s', '/c', `"chcp 65001>nul & ${words.join(' ')}"`], env });
const quoted = (word: string): string => (/^[\w.\\/:-]+$/.test(word) ? word : `"${word}"`);

async function commandOf(request: ShellRequest): Promise<Command> {
  if (request.script) {
    const script = join(scriptFolder(), basename(request.script));
    const args = request.args ?? [];
    const executable = !windows && (await access(script, constants.X_OK).then(() => true, () => false));
    if (executable && /^#!/.test((await readFile(script, 'utf8')).slice(0, 2))) return { file: script, args };
    const runner = RUNNERS[extname(script).toLowerCase()] ?? (windows ? [] : ['sh']);
    if (windows) return inConsole([...runner, script, ...args].map(quoted));
    return { file: runner[0], args: [...runner.slice(1), script, ...args] };
  }
  const shell = request.shell || usualShell();
  const powerShell = /(^|[\\/])(powershell|pwsh)(\.exe)?$/i.test(shell);
  if (!windows) return { file: shell, args: [...(powerShell ? ['-NoProfile', '-Command'] : ['-c']), request.command] };
  // The language is only heard by a cmd that starts after it was chosen, and the exclamation
  // marks let the command through the first one without being read.
  if (/(^|[\\/])cmd(\.exe)?$/i.test(shell)) return inConsole(['cmd', '/d', '/s', '/c', '"!FOXY_COMMAND!"'], { FOXY_COMMAND: request.command });
  // Encoded, a command can have any quotation marks it likes.
  if (powerShell) return inConsole([quoted(shell), '-NoProfile', '-EncodedCommand', Buffer.from(request.command, 'utf16le').toString('base64')]);
  return { file: shell, args: ['-c', request.command] };
}

export async function run(key: string, request: ShellRequest): Promise<ShellResult> {
  try {
    const { file, args, env: more } = await commandOf(request);
    const env = { ...process.env, ...request.env, ...more, PATH: await searchPath() };
    const cwd = request.file ? dirname(request.file) : app.getPath('home');
    return await new Promise((resolve) => {
      const child = spawn(file, args, { cwd, env, detached: !windows, windowsHide: true, windowsVerbatimArguments: /cmd(\.exe)?$/i.test(file) && args[0] === '/d' });
      running.set(key, child);
      const out: Buffer[] = [];
      const err: Buffer[] = [];
      let size = 0;
      const collect = (into: Buffer[]) => (chunk: Buffer) => {
        size += chunk.length;
        if (size > OUTPUT_LIMIT) stop(key);
        else into.push(chunk);
      };
      child.stdout.on('data', collect(out));
      child.stderr.on('data', collect(err));
      child.stdin.on('error', () => {}); // The command may not care about its input.
      child.stdin.end(request.input ?? '');
      const done = (code: number | null, failed?: string) => {
        running.delete(key);
        resolve({ code, stdout: Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(err).toString('utf8'), failed });
      };
      child.on('error', (error: NodeJS.ErrnoException) => done(null, error.code === 'ENOENT' ? t('shell.notFound', { program: basename(file) }) : error.message));
      child.on('close', (code, signal) => done(code, size > OUTPUT_LIMIT ? t('shell.tooMuch') : signal ? t('shell.stopped') : undefined));
    });
  } catch (error) {
    return { code: null, stdout: '', stderr: '', failed: (error as Error).message };
  }
}

// ---------------------------------------------------------------- the user's own scripts

export const scriptFolder = (): string => join(configFolder(), 'scripts');

/** The first lines of comments in a script say what it is called and what it does. */
export function describeScript(file: string, source: string): Script {
  const notes = source.split(/\r?\n/).slice(0, 12).filter((line) => !line.startsWith('#!')).map((line) => /^\s*(?:#|\/\/|--|REM\b|::)\s?(.*)$/i.exec(line)?.[1].trim());
  const first = notes.findIndex((note) => note);
  const title = first >= 0 && first < 2 ? notes[first]! : file.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
  const about: string[] = [];
  if (first >= 0 && first < 2) for (const note of notes.slice(first + 1)) {
    if (!note) break;
    about.push(note);
  }
  return { file, title, about: about.join(' ') };
}

export async function scripts(): Promise<Script[]> {
  await exampleScripts();
  const names = (await readdir(scriptFolder()).catch(() => [])).filter((name) => !name.startsWith('.') && !/\.(md|txt)$|~$/i.test(name));
  const found = await Promise.all(names.map((name) => readFile(join(scriptFolder(), name), 'utf8').then((source) => describeScript(name, source)).catch(() => undefined)));
  return found.filter((script) => script !== undefined).sort((a, b) => a.title.localeCompare(b.title, locale()));
}

/** Three scripts to begin with. The comments at the top are what the list of scripts shows. */
function examples(): Record<string, string> {
  const about = (name: 'sort' | 'outline' | 'pdf') => `# ${t(`scripts.examples.${name}.title`)}\n# ${t(`scripts.examples.${name}.about`)}\n`;
  const file = (name: 'sort' | 'outline' | 'pdf') => t(`scripts.examples.${name}.file`);
  if (windows) return { [`${file('sort')}.ps1`]: `${about('sort')}$input | Where-Object { $_.Trim() } | Sort-Object\n` };
  return {
    [`${file('sort')}.sh`]: `#!/bin/sh\n${about('sort')}grep -v "^[[:space:]]*$" | sort -f\n`,
    [`${file('outline')}.sh`]: `#!/bin/sh\n${about('outline')}grep "^#"\n`,
    [`${file('pdf')}.sh`]: `#!/bin/sh\n${about('pdf')}[ -n "$1" ] || { echo "${t('scripts.examples.pdf.first')}" >&2; exit 1; }\npandoc "$1" -o "\${1%.*}.pdf"\n`,
  };
}
/** Something to start from, the first time only. What has been thrown away stays away. */
async function exampleScripts(): Promise<void> {
  const folder = scriptFolder();
  if (await access(folder).then(() => true, () => false)) return;
  await mkdir(folder, { recursive: true });
  for (const [name, source] of Object.entries(examples())) {
    await writeFile(join(folder, name), source);
    await chmod(join(folder, name), 0o755);
  }
}
