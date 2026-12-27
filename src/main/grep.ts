// `:grep`: every text in a folder, searched with ripgrep. What is in a Word file has to be read
// first, and then it goes to the same ripgrep as the others, so that a pattern means one thing.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { basename, extname } from 'node:path';
import { decodeText, inLines, isCode, kindOf } from '../shared/document';
import { anyQuotes, type GrepRequest, type GrepResult, type Hit } from '../shared/grep';
import { locale, t } from '../shared/i18n';
import { docToParts } from '../renderer/formats/doc-read';
import { readDocx, readParts } from '../renderer/formats/docx-read';
import { rtfToParts } from '../renderer/formats/rtf-read';
import { searchPath } from './shell';

const TEXTS = ['*.md', '*.markdown', '*.mdown', '*.txt', '*.text', '*.tex', '*.latex'];
const WORD = ['*.docx', '*.doc', '*.rtf'];
/** More than anybody reads. */
const MOST = 2000;
/** The panel shows neither of these. */
const NEVER = ['!node_modules', '!~$*'];
const only = (globs: string[]): string[] => [...globs, ...NEVER].flatMap((glob) => ['--iglob', glob]);

let program: Promise<string> | undefined;
/** The one that came with the program, or one that is there already. */
const ripgrep = (): Promise<string> => (program ??= import('@vscode/ripgrep').then(({ rgPath }) => rgPath.replace(/app\.asar(?!\.unpacked)/, 'app.asar.unpacked'), () => 'rg').then((path) => (path === 'rg' || existsSync(path) ? path : 'rg')));

interface Run {
  code: number | null;
  said: string;
}
/** `line` is given each line that comes out, and says when that is enough. */
async function run(args: string[], stop: AbortSignal, line: (text: string) => boolean | void, input?: string): Promise<Run> {
  const [file, PATH] = [await ripgrep(), await searchPath()];
  return new Promise((resolve, reject) => {
    const child = spawn(file, ['--no-config', ...args], { signal: stop, windowsHide: true, env: { ...process.env, PATH } });
    let [rest, said] = [Buffer.alloc(0), ''];
    child.stdout.on('data', (chunk: Buffer) => {
      rest = Buffer.concat([rest, chunk]);
      let from = 0;
      for (let to; (to = rest.indexOf(10, from)) >= 0; from = to + 1) if (line(rest.toString('utf8', from, to))) {
        child.kill();
        break;
      }
      rest = rest.subarray(from);
    });
    child.stderr.on('data', (chunk: Buffer) => (said += chunk));
    child.stdin.on('error', () => {}); // It may have found enough already.
    child.stdin.end(input ?? '');
    child.on('error', (error: NodeJS.ErrnoException) => reject(error.code === 'ENOENT' ? new Error(t('grep.missing')) : error));
    child.on('close', (code) => resolve({ code, said }));
  });
}

/** What ripgrep says about a line that it has found, in as many pieces as there are places in it. */
interface Found {
  type: string;
  data: { path?: { text?: string; bytes?: string }; lines: { text?: string; bytes?: string }; line_number: number; submatches: { start: number; end: number }[] };
}
function hitsIn({ data: { path, lines, line_number: line, submatches } }: Found): Hit[] {
  const bytes = lines.bytes === undefined ? Buffer.from(lines.text ?? '') : Buffer.from(lines.bytes, 'base64');
  const said = (from: number, to: number) => bytes.toString('utf8', from, to);
  const end = said(0, bytes.length).replace(/\r?\n[^]*$/, '').length;
  return submatches.filter(({ start, end }) => end > start).map(({ start, end: stop }) => {
    const before = said(0, start);
    const match = said(start, stop).replace(/\r?\n[^]*$/, '');
    return { path: path?.text ?? '', line, from: before.length, before: before.slice(-90), match, after: said(stop, bytes.length).slice(0, Math.max(0, end - before.length - match.length)).slice(0, 160) };
  }).filter(({ match }) => match);
}

/** What ripgrep cannot read by itself, as the text that it shows, for as long as the file has not changed. */
const read = new Map<string, { modified: number; text: string }>();
async function textOf(path: string): Promise<string | undefined> {
  const info = await stat(path).catch(() => undefined);
  if (!info || info.size > 40e6) return undefined;
  const known = read.get(path);
  if (known?.modified === info.mtimeMs) return known.text;
  try {
    const bytes = new Uint8Array(await readFile(path));
    const kind = kindOf(bytes, path);
    const text = !bytes.length ? '' : kind === 'docx' ? readDocx(bytes).text : kind === 'doc' ? readParts(docToParts(bytes, new Set())).text : kind === 'rtf' ? readParts(rtfToParts(bytes, new Set())).text : kind === 'text' ? inLines(decodeText(bytes), isCode(path)) : undefined;
    if (text === undefined) return undefined;
    read.set(path, { modified: info.mtimeMs, text });
    if (read.size > 500) read.delete(read.keys().next().value!);
    return text;
  } catch {
    return undefined; // It cannot be opened either.
  }
}

let latest: AbortController | undefined;
export async function grep({ folder, pattern, capitals, flags, globs, unsaved }: GrepRequest): Promise<GrepResult> {
  latest?.abort();
  const { signal } = (latest = new AbortController());
  const now = new Map(unsaved.map(({ path, text }) => [path, text]));
  const hits: Hit[] = [];
  const how = (literally: boolean) => ['--json', '--no-messages', '--crlf', { smart: '--smart-case', same: '--case-sensitive', any: '--ignore-case' }[capitals], ...flags, ...(literally ? ['--fixed-strings'] : []), '--regexp', literally || flags.some((flag) => flag.includes('F')) ? pattern : anyQuotes(pattern)];
  const take = (into: (hit: Hit) => Hit | undefined) => (line: string) => {
    const found = JSON.parse(line) as Found;
    if (found.type === 'match') hits.push(...hitsIn(found).map(into).filter((hit) => hit !== undefined));
    return hits.length > MOST;
  };
  try {
    const everywhere = ['--no-ignore', '--sort', 'path'];
    // Word files, old texts from Windows and what is not saved yet, one after the other in one long text.
    const others = new Set<string>();
    await run(['--files', ...everywhere, ...only(globs.length ? globs : [...TEXTS, ...WORD]), '--', folder], signal, (path) => void ((now.has(path) || WORD.includes(`*${extname(path).toLowerCase()}`)) && others.add(path)));
    // Lines that are not made of whole characters, or that are more than one line here.
    await run(['--files-with-matches', '--text', '--invert-match', '--line-regexp', ...everywhere, ...only(globs.length ? globs : TEXTS), '--regexp', '[^\\x{2028}\\x{2029}]*', '--', folder], signal, (path) => void (path && others.add(path)));
    const pieces: { path: string; first: number }[] = [];
    let [text, line] = ['', 1];
    const add = (path: string, piece: string) => {
      const lines = piece.replace(/\r\n?/g, '\n');
      pieces.push({ path, first: line });
      text += `${lines}\n`;
      line += lines.split('\n').length;
    };
    for (const path of others) {
      const piece = now.get(path) ?? (await textOf(path));
      if (signal.aborted) break;
      if (piece) add(path, piece);
    }
    const search = async (literally = false): Promise<Run> => {
      const answer = await run([...how(literally), ...everywhere, ...only(globs.length ? globs : TEXTS), '--', folder], signal, take((hit) => (others.has(hit.path) ? undefined : hit)));
      if (pieces.length && (answer.code ?? 0) < 2) await run([...how(literally), '--', '-'], signal, take((hit) => {
        const { path, first } = pieces.findLast(({ first }) => first <= hit.line)!;
        return { ...hit, path, line: hit.line - first + 1 };
      }), text);
      return answer;
    };
    const { code, said } = await search();
    // `(` by itself is not a pattern, but it may very well be in a text.
    if (code === 2 && !hits.length && /regex parse error|error parsing|PCRE2/i.test(said)) await search(true);
    else if (code === 2 && !hits.length && said.trim()) return { ok: false, message: said.trim().split('\n').pop()!.replace(/^(?:rg|error): /, '') };
  } catch (error) {
    if (signal.aborted) return { ok: true, hits: [], more: false };
    return { ok: false, message: (error as Error).message };
  }
  const { compare } = new Intl.Collator(locale(), { numeric: true, sensitivity: 'base' });
  const more = hits.length > MOST;
  hits.length = Math.min(hits.length, MOST);
  hits.sort((a, b) => (a.path === b.path ? a.line - b.line || a.from - b.from : compare(basename(a.path), basename(b.path)) || compare(a.path, b.path)));
  return { ok: true, hits, more };
}
