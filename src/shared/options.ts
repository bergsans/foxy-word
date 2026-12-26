// Every setting in Foxy Word. The same table drives `:set` on the command line, the foxyrc file
// and the settings dialog. What a setting is called and what it does is in locales/, under its name.
import { find, LANGUAGE_NAMES, t, type Language } from './i18n';

export interface Settings {
  language: 'auto' | Language;
  theme: 'auto' | 'acme' | 'ember' | 'slate';
  docfont: string;
  mdfont: string;
  fontsize: number;
  lineheight: number;
  linewidth: number;
  number: boolean;
  relativenumber: boolean;
  cursorline: boolean;
  quiet: boolean;
  focus: 'off' | 'paragraph' | 'sentence';
  typewriter: boolean;
  conceal: boolean;
  paragraphs: 'indent' | 'space';
  typography: boolean;
  quotes: 'auto' | Language;
  spell: boolean;
  spelllang: 'auto' | Language;
  autosave: boolean;
  resume: boolean;
  latex: boolean;
  displaylines: boolean;
  clipboard: 'unnamed' | 'off';
  ignorecase: boolean;
  smartcase: boolean;
  swedishkeys: boolean;
  clickinsert: boolean;
  capslock: 'escape' | 'normal';
  clock: boolean;
  fullscreen: boolean;
  fox: boolean;
  model: string;
  preload: boolean;
  shell: string;
  formatprg: string;
  keywordprg: string;
  aftersave: string;
}

export type OptionName = keyof Settings;
export type OptionValue = string | number | boolean;
export type Group = 'look' | 'writing' | 'keys' | 'fox' | 'scripts';
export const OPTION_GROUPS: Group[] = ['look', 'writing', 'keys', 'fox', 'scripts'];

interface Common {
  name: OptionName;
  /** Short names, as in Vim. */
  aliases?: string[];
  group: Group;
}
export type OptionDef = Common &
  (
    | { type: 'bool'; default: boolean }
    | { type: 'number'; default: number; min: number; max: number; step: number }
    | { type: 'choice'; default: string; choices: string[] }
    | { type: 'text'; default: string; placeholder?: string; font?: boolean }
  );

export const OPTIONS: OptionDef[] = [
  { name: 'language', aliases: ['lang'], type: 'choice', default: 'en', group: 'look', choices: ['auto', ...LANGUAGE_NAMES] },
  { name: 'theme', aliases: ['colorscheme', 'colo'], type: 'choice', default: 'auto', group: 'look', choices: ['auto', 'acme', 'ember', 'slate'] },
  { name: 'docfont', type: 'text', default: 'ET Book', font: true, group: 'look' },
  { name: 'mdfont', type: 'text', default: 'Go Mono', font: true, group: 'look' },
  { name: 'fontsize', aliases: ['fs'], type: 'number', default: 19, min: 11, max: 44, step: 1, group: 'look' },
  { name: 'lineheight', aliases: ['lh'], type: 'number', default: 1.6, min: 1.1, max: 2.4, step: 0.05, group: 'look' },
  { name: 'linewidth', aliases: ['lw'], type: 'number', default: 66, min: 36, max: 140, step: 2, group: 'look' },
  { name: 'number', aliases: ['nu'], type: 'bool', default: true, group: 'look' },
  { name: 'relativenumber', aliases: ['rnu'], type: 'bool', default: true, group: 'look' },
  { name: 'cursorline', aliases: ['cul'], type: 'bool', default: true, group: 'look' },
  { name: 'clock', type: 'bool', default: true, group: 'look' },
  { name: 'fullscreen', aliases: ['fu'], type: 'bool', default: true, group: 'look' },
  { name: 'quiet', type: 'bool', default: true, group: 'writing' },
  { name: 'focus', type: 'choice', default: 'off', group: 'writing', choices: ['off', 'paragraph', 'sentence'] },
  { name: 'typewriter', aliases: ['tws'], type: 'bool', default: false, group: 'writing' },
  { name: 'paragraphs', aliases: ['para'], type: 'choice', default: 'indent', group: 'writing', choices: ['indent', 'space'] },
  { name: 'typography', aliases: ['typo'], type: 'bool', default: true, group: 'writing' },
  { name: 'quotes', type: 'choice', default: 'auto', group: 'writing', choices: ['auto', ...LANGUAGE_NAMES] },
  { name: 'conceal', type: 'bool', default: true, group: 'writing' },
  { name: 'spell', type: 'bool', default: true, group: 'writing' },
  { name: 'spelllang', aliases: ['spl'], type: 'choice', default: 'auto', group: 'writing', choices: ['auto', ...LANGUAGE_NAMES] },
  { name: 'autosave', aliases: ['aw'], type: 'bool', default: false, group: 'writing' },
  { name: 'resume', type: 'bool', default: false, group: 'writing' },
  { name: 'latex', aliases: ['tex'], type: 'bool', default: true, group: 'writing' },
  { name: 'displaylines', type: 'bool', default: true, group: 'keys' },
  { name: 'swedishkeys', aliases: ['swe'], type: 'bool', default: true, group: 'keys' },
  { name: 'clickinsert', aliases: ['ci'], type: 'bool', default: true, group: 'keys' },
  { name: 'capslock', type: 'choice', default: 'escape', group: 'keys', choices: ['escape', 'normal'] },
  { name: 'clipboard', aliases: ['cb'], type: 'choice', default: 'unnamed', group: 'keys', choices: ['unnamed', 'off'] },
  { name: 'ignorecase', aliases: ['ic'], type: 'bool', default: true, group: 'keys' },
  { name: 'smartcase', aliases: ['scs'], type: 'bool', default: true, group: 'keys' },
  { name: 'fox', type: 'bool', default: true, group: 'fox' },
  { name: 'model', type: 'text', default: 'gemma-4-e2b', group: 'fox', placeholder: 'gemma-4-e2b' },
  { name: 'preload', type: 'bool', default: true, group: 'fox' },
  { name: 'formatprg', aliases: ['fp'], type: 'text', default: '', group: 'scripts', placeholder: 'prettier --parser markdown' },
  { name: 'keywordprg', aliases: ['kp'], type: 'text', default: '', group: 'scripts', placeholder: 'https://svenska.se/?q=%s' },
  { name: 'aftersave', type: 'text', default: '', group: 'scripts' },
  { name: 'shell', aliases: ['sh'], type: 'text', default: '', group: 'scripts' },
];

const byName = new Map<string, OptionDef>();
for (const option of OPTIONS) {
  byName.set(option.name, option);
  for (const alias of option.aliases ?? []) byName.set(alias, option);
}

export const findOption = (name: string): OptionDef | undefined => byName.get(name.toLowerCase());

/** What the settings window calls it, and one sentence about what it does. */
export const labelOf = (name: OptionName): string => t(`options.${name}.label`);
export const helpOf = (name: OptionName): string => t(`options.${name}.help`);
export const placeholderOf = (option: OptionDef): string => find(`options.${option.name}.placeholder`) ?? (option.type === 'text' ? (option.placeholder ?? '') : '');
export const choiceLabel = (name: OptionName, choice: string): string => find(`options.${name}.choices.${choice}`) ?? choice;

export const defaults = (): Settings =>
  Object.fromEntries(OPTIONS.map((o) => [o.name, o.default])) as unknown as Settings;

export type SetResult =
  | { kind: 'change'; name: OptionName; value: OptionValue }
  | { kind: 'show'; name: OptionName }
  | { kind: 'error'; message: string }
  /** Not one of ours. The Vim engine has a few options of its own. */
  | { kind: 'unknown'; name: string };

/** Splits the arguments of `:set` on spaces, minding quotes and backslashes. */
export function splitArgs(line: string): string[] {
  const out: string[] = [];
  let current = '';
  let quote = '';
  let started = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '\\' && i + 1 < line.length && /[\s"'\\]/.test(line[i + 1])) {
      current += line[++i];
      started = true;
    } else if (quote) {
      if (ch === quote) quote = '';
      else current += ch;
    } else if ((ch === '"' || ch === "'") && (!started || current.endsWith('='))) {
      quote = ch;
      started = true;
    } else if (/\s/.test(ch)) {
      if (started) out.push(current);
      current = '';
      started = false;
    } else {
      current += ch;
      started = true;
    }
  }
  if (started) out.push(current);
  return out;
}

/** Reads one argument of `:set`: `name`, `noname`, `name!`, `name?`, `name=value`, `name&`. */
export function readSet(arg: string, settings: Settings): SetResult {
  const match = /^([\p{L}]+)(?:([!?&])|([+-]?)[=:](.*))?$/su.exec(arg);
  if (!match) return { kind: 'error', message: t('set.unclear', { what: arg }) };
  const [, word, mark, sign, raw] = match;

  let option = findOption(word);
  let negated = false;
  if (!option && /^no/i.test(word)) {
    option = findOption(word.slice(2));
    negated = option?.type === 'bool';
    if (option && !negated) return { kind: 'error', message: t('set.notOff', { name: option.name }) };
  }
  if (!option) return { kind: 'unknown', name: word };
  const { name } = option;

  if (mark === '?') return { kind: 'show', name };
  if (mark === '&') return { kind: 'change', name, value: option.default };

  if (option.type === 'bool') {
    if (raw !== undefined) {
      const value = { on: true, true: true, '1': true, på: true, off: false, false: false, '0': false, av: false }[raw.toLowerCase()];
      return value === undefined
        ? { kind: 'error', message: t('set.onOrOff', { name }) }
        : { kind: 'change', name, value };
    }
    return { kind: 'change', name, value: mark === '!' ? !settings[name] : !negated };
  }
  if (raw === undefined) return { kind: 'show', name };

  if (option.type === 'number') {
    const amount = Number(raw.replace(',', '.'));
    if (raw.trim() === '' || Number.isNaN(amount)) return { kind: 'error', message: t('set.number', { name }) };
    const base = settings[name] as number;
    const value = sign === '+' ? base + amount : sign === '-' ? base - amount : amount;
    if (value < option.min || value > option.max)
      return { kind: 'error', message: t('set.between', { name, min: option.min, max: option.max }) };
    return { kind: 'change', name, value: Math.round(value * 100) / 100 };
  }
  if (option.type === 'choice') {
    const wanted = raw.toLowerCase();
    const choice = option.choices.find((value) => value === wanted || choiceLabel(name, value).toLowerCase() === wanted) ?? option.choices.find((value) => value === /^([a-z]{2})[_-]/.exec(wanted)?.[1]); // en_gb
    return choice
      ? { kind: 'change', name, value: choice }
      : { kind: 'error', message: t('set.oneOf', { name, choices: option.choices.join(', ') }) };
  }
  return { kind: 'change', name, value: raw.trim() };
}

/** Writes a setting the way it is typed after `:set`. */
export function writeSet(name: OptionName, value: OptionValue): string {
  if (typeof value === 'boolean') return value ? name : `no${name}`;
  const text = String(value);
  return `${name}=${/[\s"'\\]/.test(text) ? `"${text.replace(/["\\]/g, '\\$&')}"` : text}`;
}
