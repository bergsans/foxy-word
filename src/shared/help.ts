// Everything the fox knows. He never writes anything himself: the language model only gets to
// point at entries in this list, or put together a Vim command from the tables at the end, and
// the program shows the text that is in locales/ under that name. That is what makes it
// impossible to talk him into anything else.
import { find, language, t, type Language, type Phrase } from './i18n';

export interface HelpEntry {
  id: string;
  readonly title: string;
  /** Different ways to do it, written as in Vim. `<Mod-b>` is Cmd+B on a Mac and Ctrl+B elsewhere. */
  readonly keys: string[];
  /** One or two sentences more, when the title is not enough. */
  readonly more?: string;
  /** Other words people might use. */
  readonly words: string;
  group: HelpGroup;
  only?: 'md' | 'docx';
}
export type HelpGroup = 'start' | 'modes' | 'move' | 'change' | 'select' | 'format' | 'paragraphs' | 'search' | 'spell' | 'files' | 'look' | 'scripts' | 'fox';
export const GROUPS: HelpGroup[] = ['start', 'modes', 'move', 'change', 'select', 'format', 'paragraphs', 'search', 'spell', 'files', 'look', 'scripts', 'fox'];

type Id<K> = K extends `help.entries.${infer Name}.title` ? Name : never;
/** The {{holes}} in the keys are words that differ between languages. */
const entry = (id: Id<Phrase>, group: HelpGroup, keys: string[], only?: 'md' | 'docx'): HelpEntry => ({
  id, group, only,
  get title() { return t(`help.entries.${id}.title`); },
  get more() { return find(`help.entries.${id}.more`); },
  get words() { return find(`help.entries.${id}.words`) ?? ''; },
  get keys() { return keys.map((each) => each.replace(/\{\{(\w+)\}\}/g, (_, name: string) => (name === 'language' ? (language() === 'sv' ? 'en' : 'sv') : (find(`help.examples.${name}`) ?? '')))); },
});

export const HELP: HelpEntry[] = [
  // start
  entry('start', 'start', ['i', '<Esc>', ':w<CR>']),
  entry('menu', 'start', ['<Space>', '<Mod-k>']),
  entry('grammar', 'start', ['dap', 'ciw', 'yis']),
  entry('count', 'start', ['3dd', '5j', '2dw']),
  entry('repeat', 'start', ['.']),
  entry('undo', 'start', ['u', '<Mod-z>']),
  entry('redo', 'start', ['<C-r>', '<Mod-S-z>']),
  entry('commandline', 'start', [':']),
  entry('complete', 'start', [':e {{chapter}}<Tab>', ':set th<Tab>']),
  entry('cancel', 'start', ['<Esc>']),
  entry('swedish', 'start', ['ö', 'ä', 'Ö', 'Ä', 'å', 'Å']),
  entry('language', 'start', [':set language={{language}}<CR>']),

  // modes
  entry('insert', 'modes', ['i', 'a']),
  entry('insert-ends', 'modes', ['I', 'A']),
  entry('open-line', 'modes', ['o', 'O']),
  entry('escape', 'modes', ['<Esc>', '<CapsLock>', '<C-c>']),
  entry('capslock', 'modes', [':set capslock=normal<CR>']),
  entry('replace-mode', 'modes', ['R']),
  entry('one-command', 'modes', ['<C-o>']),

  // move
  entry('move', 'move', ['h', 'j', 'k', 'l']),
  entry('words', 'move', ['w', 'b', 'e']),
  entry('line-ends', 'move', ['0', '$']),
  entry('sentences', 'move', ['(', ')']),
  entry('paragraphs', 'move', ['{', '}']),
  entry('document-ends', 'move', ['gg', 'G']),
  entry('go-to-line', 'move', ['12G', ':12<CR>']),
  entry('find-character', 'move', ['fk', 'tk', ';']),
  entry('scroll', 'move', ['<C-d>', '<C-u>', '<C-f>', '<C-b>']),
  entry('center', 'move', ['zz', 'zt', 'zb']),
  entry('jump-back', 'move', ['<C-o>', '<C-i>']),
  entry('headings', 'move', ['gO', '<Space>O', ':toc<CR>']),
  entry('headings-next', 'move', [']]', '[[']),
  entry('marks', 'move', ['ma', "'a"]),

  // change
  entry('delete-char', 'change', ['x']),
  entry('delete-word', 'change', ['daw', 'dw']),
  entry('delete-sentence', 'change', ['das']),
  entry('delete-paragraph', 'change', ['dap', 'dd']),
  entry('delete-to-end', 'change', ['D']),
  entry('delete-all', 'change', [':%d<CR>']),
  entry('change-word', 'change', ['ciw']),
  entry('change-sentence', 'change', ['cis']),
  entry('change-paragraph', 'change', ['cip', 'cc']),
  entry('change-quotes', 'change', ['ci(', 'ci"']),
  entry('replace-char', 'change', ['ra']),
  entry('copy', 'change', ['yiw', 'yy', '<Mod-c>']),
  entry('paste', 'change', ['p', 'P', '<Mod-v>']),
  entry('cut', 'change', ['dd', 'diw', '<Mod-x>']),
  entry('move-paragraph', 'change', ['<A-Up>', '<A-Down>', ']e', '[e']),
  entry('move-section', 'change', ['<A-Up>', '<A-Down>', ']e', '[e']),
  entry('swap', 'change', ['xp', 'ddp']),
  entry('clips', 'change', ['<Space>y']),
  entry('registers', 'change', ['"ayy', '"ap']),
  entry('join', 'change', ['J']),
  entry('case', 'change', ['~', 'gUiw', 'guiw']),
  entry('macro', 'change', ['qa', 'q', '@a']),
  entry('soft-break', 'change', ['<S-CR>'], 'docx'),

  // select
  entry('visual', 'select', ['v', 'V']),
  entry('visual-paragraph', 'select', ['viw', 'vis', 'vip']),
  entry('select-all', 'select', ['ggVG', '<Mod-a>']),
  entry('visual-block', 'select', ['<C-v>']),
  entry('reselect', 'select', ['gv']),

  // format
  entry('bold', 'format', ['<Space>biw', 'B', '<Mod-b>']),
  entry('italic', 'format', ['<Space>iiw', 'I', '<Mod-i>']),
  entry('underline', 'format', ['<Space>uiw', '<Mod-u>']),
  entry('strike', 'format', ['<Space>siw']),
  entry('highlight', 'format', ['<Space>hiw']),
  entry('code', 'format', ['<Space>ciw']),
  entry('clear', 'format', ['<Space>r'], 'docx'),
  entry('heading', 'format', ['<Space>1', '<Space>2', '<Space>3']),
  entry('body', 'format', ['<Space>0']),
  entry('quote', 'format', ['<Space>q']),
  entry('font', 'format', ['<Space>f']),
  entry('font-size', 'format', ['+', '-', '<Space>f'], 'docx'),
  entry('align', 'format', ['<Space>al', '<Space>ac', '<Space>ar', '<Space>aj']),
  entry('note', 'format', ['<Space>N', '<Mod-A-f>', ':note<CR>']),
  entry('picture', 'format', ['<Space>P', ':picture {{picture}}<CR>']),
  entry('picture-size', 'format', ['+', '-', ':picture 50%<CR>']),
  entry('link', 'format', ['[{{text}}]({{address}})']),

  // paragraphs
  entry('indent-style', 'paragraphs', ['<Space>p', ':set paragraphs=space<CR>'], 'docx'),
  entry('indent', 'paragraphs', ['>>', '<<']),
  entry('bullets', 'paragraphs', ['<Space>l']),
  entry('numbers', 'paragraphs', ['<Space>o']),
  entry('end-list', 'paragraphs', ['<CR>']),
  entry('reflow', 'paragraphs', ['gqip'], 'md'),
  entry('page-break', 'paragraphs', ['<Mod-CR>'], 'docx'),
  entry('typography', 'paragraphs', []),

  // search
  entry('search', 'search', ['/{{fox}}<CR>', '<Mod-f>']),
  entry('search-word', 'search', ['*', '#']),
  entry('clear-search', 'search', ['<Esc>', ':noh<CR>']),
  entry('substitute', 'search', [':%s/{{old}}/{{new}}/g<CR>']),
  entry('substitute-selection', 'search', [':s/{{old}}/{{new}}/g<CR>']),
  entry('grep', 'search', [':grep {{fox}}<CR>', '<Space>/']),
  entry('grep-next', 'search', [':cn<CR>', ':cp<CR>', ':copen<CR>']),

  // spelling
  entry('spell', 'spell', ['<Space>S', ':set nospell<CR>']),
  entry('spell-next', 'spell', [']s', '[s']),
  entry('spell-fix', 'spell', ['z=', '1z=']),
  entry('spell-add', 'spell', ['zg', 'zug', 'zw']),
  entry('spell-language', 'spell', [':set spelllang=en<CR>']),
  entry('look-up', 'spell', ['K', ':set keywordprg=dict://%s<CR>']),
  entry('proofread', 'spell', ['<Space>g', '<Mod-S-g>', ':grammar<CR>']),

  // files
  entry('save', 'files', [':w<CR>', '<Space>w', '<Mod-s>']),
  entry('save-as', 'files', [':w {{chapter}}.docx<CR>', '<Mod-S-s>']),
  entry('changes', 'files', ['<Space>d', ':DiffOrig<CR>', ']c', '[c']),
  entry('quit', 'files', [':q<CR>', ':wq<CR>', 'ZZ']),
  entry('files', 'files', ['<Space>e', '<Mod-S-e>']),
  entry('files-change', 'files', ['a', 'A', 'r', 'd']),
  entry('open', 'files', ['<Mod-o>', ':e {{name}}.md<CR>']),
  entry('tabs', 'files', [':e {{name}}.md<CR>', '<Mod-o>']),
  entry('tabs-next', 'files', ['gt', 'gT', '3gt', ':bn<CR>', ':bp<CR>']),
  entry('tabs-other', 'files', ['<Space><Space>', '<C-6>', '<C-o>']),
  entry('tabs-list', 'files', [':ls<CR>', ':b {{name}}<CR>']),
  entry('split', 'files', [':vs {{name}}.md<CR>', '<Space>V', '<C-w>w', ':only<CR>']),
  entry('new', 'files', ['<Space>n', '<Mod-n>', ':e {{name}}.md<CR>']),
  entry('first-page', 'files', ['j', 'k', '<CR>', '1']),
  entry('formats', 'files', []),
  entry('pdf', 'files', [':export text.pdf<CR>']),
  entry('pdf-beside', 'files', ['<Space>v', ':make<CR>', '<C-w>l']),
  entry('pdf-open', 'files', ['<Mod-o>', ':e {{name}}.pdf<CR>']),
  entry('latex', 'files', [':w {{name}}.tex<CR>', ':e {{name}}.tex<CR>']),
  entry('insert-file', 'files', [':r {{name}}.md<CR>']),
  entry('drafts', 'files', ['<Space>n']),
  entry('autosave', 'files', [':set autosave<CR>']),
  entry('resume', 'files', [':set resume<CR>']),
  entry('terminal', 'files', []),
  entry('update', 'files', []),
  entry('words-count', 'files', ['g<C-g>']),

  // look
  entry('settings', 'look', ['<Space>,', '<Mod-,>']),
  entry('foxyrc', 'look', [':e $FOXYRC<CR>']),
  entry('map', 'look', [':nmap Q :wq<CR>']),
  entry('theme', 'look', ['<Space>t', ':set theme=ember<CR>']),
  entry('zoom', 'look', ['+', '-', '<Mod-+>', '<Mod-->']),
  entry('fullscreen', 'look', ['<F11>', '<Space>F']),
  entry('focus', 'look', ['<Space>z', ':set focus=sentence<CR>']),
  entry('typewriter', 'look', [':set typewriter<CR>']),
  entry('line-numbers', 'look', [':set nonumber<CR>', ':set norelativenumber<CR>']),
  entry('cursorline', 'look', [':set nocursorline<CR>']),
  entry('quiet', 'look', [':set noquiet<CR>']),
  entry('line-width', 'look', [':set linewidth=80<CR>', ':set lineheight=1.8<CR>']),
  entry('conceal', 'look', [':set noconceal<CR>'], 'md'),

  // scripts
  entry('filter', 'scripts', ['!ipsort<CR>', ':%!sort<CR>']),
  entry('pipe-out', 'scripts', [':w !wc<CR>', ":'<,'>w !node<CR>"]),
  entry('shell', 'scripts', [':!ls<CR>']),
  entry('insert-output', 'scripts', [':r !date<CR>']),
  entry('scripts', 'scripts', ['<Space>x', ':script {{name}}<CR>']),
  entry('aftersave', 'scripts', [':set aftersave={{script}}.sh<CR>']),
  entry('formatprg', 'scripts', [':set formatprg="prettier --parser markdown"<CR>']),

  // fox
  entry('fox', 'fox', ['<F1>', '<Space>?', ':help {{topic}}<CR>']),
  entry('fox-private', 'fox', []),
  entry('fox-model', 'fox', [':set model=gemma-4-e4b<CR>']),
  entry('preload', 'fox', [':set nopreload<CR>']),
  entry('fox-hide', 'fox', [':set nofox<CR>']),
];

export const helpById = new Map(HELP.map((entry) => [entry.id, entry]));

// ---------------------------------------------------------------- composed commands

/** Verbs and targets that the fox may combine freely, because every combination works. */
export const VERBS = {
  delete: 'd', change: 'c', copy: 'y', select: 'v', bold: '<Space>b', italic: '<Space>i', underline: '<Space>u', capitals: 'gU', small: 'gu',
} as const;
/** What the target is called in Vim, once and several times. */
export const TARGETS = {
  word: ['iw', (n: number) => `${n}w`], sentence: ['is', (n: number) => `${n}is`], paragraph: ['ap', (n: number) => `${n}ap`],
  rest: ['$'], brackets: ['i('], quotes: ['i"'],
} as const;
export type Verb = keyof typeof VERBS;
export type Target = keyof typeof TARGETS;

export interface Composed {
  keys: string;
  text: string;
}
export function compose(verb: Verb, target: Target, times = 1): Composed {
  const n = Math.max(1, Math.min(99, Math.round(times) || 1));
  const [once, more] = TARGETS[target];
  return { keys: VERBS[verb] + (n > 1 && more ? more(n) : once), text: t(`compose.verbs.${verb}`, { what: t(`compose.targets.${target}`, { count: more ? n : 1 }) }) };
}

// ---------------------------------------------------------------- showing keys

const ARROWS: Record<string, string> = { Up: '↑', Down: '↓', Left: '←', Right: '→', CapsLock: 'Caps Lock' };
const nameOf = (key: string): string | undefined => ARROWS[key] ?? (key === 'Shift' ? undefined : find(`keys.${key}`));
/**
 * Where Ctrl is the only key for shortcuts, Vim needs most of them in normal mode. Those that
 * collide take Shift as well, as they do in a terminal.
 */
export const VIM_NEEDS = new Set([...'abcdefghijlmnoprtuvwxy']);
/** Splits a key sequence into caps to draw: `<Space>biw` becomes space, b, i, w. */
export function keyCaps(keys: string, mac: boolean): string[] {
  // A whole command line is easier to read in one piece.
  const command = /^([:/])(.+?)(?:<(CR|Tab)>)?$/.exec(keys);
  if (command) return [command[1] + command[2], ...(command[3] ? [t(`keys.${command[3] as 'CR' | 'Tab'}`)] : [])];
  if (/^\[/.test(keys)) return [keys];
  return (keys.match(/<[^<>\s]+>|./gsu) ?? []).map((key) => {
    const named = /^<(.+)>$/.exec(key)?.[1];
    if (!named) return key;
    const parts = named === '--' ? ['-'] : named.split(/-(?=.)/);
    const base = parts.pop()!;
    if (!mac && parts.length === 1 && parts[0] === 'Mod' && VIM_NEEDS.has(base)) parts.push('S');
    const label = nameOf(base) ?? (parts.length ? base.toUpperCase() : base);
    const mods = parts.map((mod) =>
      mac ? { C: '⌃', S: '⇧', A: '⌥', M: '⌘', Mod: '⌘' }[mod] : { C: 'Ctrl+', S: `${t('keys.Shift')}+`, A: 'Alt+', M: 'Win+', Mod: 'Ctrl+' }[mod]);
    return mods.join('') + label;
  });
}

// ---------------------------------------------------------------- looking things up

/** Words that say nothing about what the question is about, in all the languages. */
const STOP = new Set(('jag vill hur kan man gör göra att en ett det den de som på i och för med till av är om min mitt mina du dig mig ska skulle vad var när ha få får har så inte något någon tar ta vägen två tre fyra fem sex sju åtta nio tio '
  + 'the how do does i to a an of my it is in on and or what where when can want not with for me you this that make get two three four five six seven eight nine ten').split(' '));
const fold = (text: string): string => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const tokens = (text: string): string[] => (text.toLowerCase().match(/[\p{L}\d]+/gu) ?? []).filter((w) => !STOP.has(w)).map(fold);
/** Words have endings, in Swedish above all, so the beginning is what is compared. */
const alike = (a: string, b: string): number => {
  if (a === b) return 1;
  const short = Math.min(a.length, b.length);
  let same = 0;
  while (same < short && a[same] === b[same]) same++;
  return same >= 4 && same >= short - 2 ? 0.75 : same >= 3 && same === short && short >= 4 ? 0.6 : 0;
};
type Index = { entries: { entry: HelpEntry; title: string[]; words: string[]; more: string[] }[]; rarity: Map<string, number> };
const indexes = new Map<Language, Index>();
function index(): Index {
  let made = indexes.get(language());
  if (!made) {
    const entries = HELP.map((entry) => ({ entry, title: tokens(entry.title), words: tokens(entry.words), more: tokens(entry.more ?? '') }));
    const rarity = new Map<string, number>();
    for (const { title, words } of entries) for (const word of new Set([...title, ...words])) rarity.set(word, (rarity.get(word) ?? 0) + 1);
    indexes.set(language(), (made = { entries, rarity }));
  }
  return made;
}

/** Finds entries by plain comparison of words. Quick enough to run on every key press. */
export function search(query: string, format?: 'md' | 'docx', limit = 8): HelpEntry[] {
  const wanted = tokens(query);
  const raw = query.trim();
  const { entries, rarity } = index();
  const scored = entries.map(({ entry, title, words, more }) => {
    let score = 0;
    for (const word of wanted) {
      const best = (list: string[], weight: number) =>
        list.reduce((top, other) => Math.max(top, (alike(word, other) * weight) / Math.sqrt(rarity.get(other) ?? 1)), 0);
      score += Math.max(best(title, 4), best(words, 3), best(more, 1));
    }
    if (raw && entry.keys.some((keys) => keys === raw || keys.replace(/<Space>/g, ' ').trim() === raw || keys.replace(/<CR>$/, '') === raw)) score += 12;
    if (entry.only && format && entry.only !== format) score *= 0.4;
    return { entry, score };
  });
  return scored.filter((s) => s.score > 0.7).sort((a, b) => b.score - a.score).slice(0, limit).map((s) => s.entry);
}
