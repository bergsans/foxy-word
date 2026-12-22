// The configuration file. It is a small part of Vim's own language: `set`,
// the `map` family and comments. The settings dialog edits the same file, and
// leaves everything it does not understand alone.
import { t } from './i18n';
import { defaults, findOption, readSet, splitArgs, writeSet, type OptionName, type OptionValue, type Settings } from './options';

export interface Mapping {
  mode: 'normal' | 'insert' | 'visual' | 'operatorPending' | undefined;
  from: string;
  to: string;
  noremap: boolean;
}

export interface Rc {
  settings: Settings;
  mappings: Mapping[];
  unmappings: { mode: Mapping['mode']; from: string }[];
  /** Options that belong to the Vim engine, passed on as they are. */
  engine: string[];
  problems: { line: number; message: string }[];
}

const MODES: Record<string, Mapping['mode']> = { n: 'normal', i: 'insert', v: 'visual', x: 'visual', o: 'operatorPending' };

/** `<leader>` is the space bar, and `<C-Space>` and friends are left alone. */
const expand = (keys: string): string => keys.replace(/<leader>/gi, '<Space>');

export function parseRc(text: string): Rc {
  const rc: Rc = { settings: defaults(), mappings: [], unmappings: [], engine: [], problems: [] };
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim().replace(/^:/, '');
    if (!line || line.startsWith('"') || line.startsWith('#')) return;
    const problem = (message: string) => rc.problems.push({ line: index + 1, message });

    const [, command, rest = ''] = /^(\S+)\s*(.*)$/s.exec(line)!;
    if (/^se(t|tl|tlocal|tg|tglobal)?$/.test(command)) {
      // A trailing comment is allowed after `set`, as in Vim.
      for (const arg of splitArgs(rest.replace(/\s+"\s.*$/, ''))) {
        const result = readSet(arg, rc.settings);
        if (result.kind === 'change') (rc.settings as unknown as Record<string, OptionValue>)[result.name] = result.value;
        else if (result.kind === 'unknown') rc.engine.push(arg);
        else if (result.kind === 'error') problem(result.message);
      }
      return;
    }
    const map = /^([nvxio]?)(nore)?map$/.exec(command);
    if (map) {
      const keys = /^(?:<(?:silent|buffer|nowait|unique|expr)>\s*)*(\S+)\s+(.+)$/s.exec(rest);
      if (!keys) return void problem(t('rc.map', { command }));
      rc.mappings.push({ mode: MODES[map[1]], from: expand(keys[1]), to: expand(keys[2].trim()), noremap: !!map[2] });
      return;
    }
    const unmap = /^([nvxio]?)unmap$/.exec(command);
    if (unmap) {
      if (!rest) return void problem(t('rc.unmap', { command }));
      rc.unmappings.push({ mode: MODES[unmap[1]], from: expand(rest) });
      return;
    }
    if (/^let$/.test(command) && /mapleader/.test(rest)) return; // The leader is always the space bar.
    problem(t('rc.unknown', { command }));
  });
  return rc;
}

/** Changes one setting in the file and keeps the rest of it, comments included. */
export function updateRc(text: string, name: OptionName, value: OptionValue): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const written = writeSet(name, value);
  const isDefault = findOption(name)!.default === value;

  let found = -1;
  lines.forEach((line, index) => {
    const match = /^(\s*:?set?\s+)(.*)$/.exec(line);
    if (!match) return;
    const comment = /\s+"\s.*$/.exec(match[2])?.[0] ?? '';
    const args = splitArgs(match[2].slice(0, match[2].length - comment.length));
    if (args.some((arg) => settingOf(arg) === name)) found = index;
  });

  if (found >= 0) {
    const [, head, body] = /^(\s*:?set?\s+)(.*)$/.exec(lines[found])!;
    const comment = /\s+"\s.*$/.exec(body)?.[0] ?? '';
    const args = splitArgs(body.slice(0, body.length - comment.length)).map((arg) => {
      const option = settingOf(arg);
      if (option === name) return written;
      const result = readSet(arg, defaults());
      return result.kind === 'change' && /[\s"'\\]/.test(arg) ? writeSet(result.name, result.value) : arg;
    });
    lines[found] = head + args.join(' ') + comment;
    return lines.join(eol);
  }
  if (isDefault) return text;
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  return [...lines, `set ${written}`, ''].join(eol);
}

function settingOf(arg: string): OptionName | undefined {
  const result = readSet(arg, defaults());
  return result.kind === 'change' || result.kind === 'show' ? result.name : undefined;
}

/** What the file says before anybody has written in it: some settings to try, all of them switched off. */
export function starterRc(): string {
  const said = (name: 'title' | 'how' | 'theme' | 'linewidth' | 'focus' | 'typewriter' | 'window' | 'keys' | 'script') => t(`rc.starter.${name}`);
  const example = (set: string, about = '') => `" ${set}${about && `${' '.repeat(Math.max(1, 29 - set.length))}" ${about}`}`;
  return [
    `" ${said('title')}`,
    `" ${said('how')}`,
    '',
    example('set theme=ember', said('theme')),
    example('set fontsize=21'),
    example('set linewidth=60', said('linewidth')),
    example('set focus=paragraph', said('focus')),
    example('set typewriter', said('typewriter')),
    example('set norelativenumber'),
    example('set nofullscreen', said('window')),
    '',
    `" ${said('keys')}`,
    example('imap jj <Esc>'),
    example(`nmap <leader>v :%!${said('script')}<CR>`),
    '',
  ].join('\n');
}
