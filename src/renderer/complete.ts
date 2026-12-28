// Tab on the command line: the names of files, and of whatever else a command wants to have.
import type { TreeEntry } from '../shared/api';
import { OPTIONS } from '../shared/options';

export interface Names {
  /** What there is in a folder, written as somebody would write it after `:e`. */
  list(folder: string, pictures?: boolean): Promise<TreeEntry[]>;
  /** The files that are open. */
  open(): string[];
  scripts(): Promise<string[]>;
}
/** The names that fit, and where in the line they go. */
export interface Fitting {
  from: number;
  all: string[];
}

/** Commands by what they want, in the short forms that Vim allows as well. */
const WANTS: [RegExp, 'file' | 'picture' | 'open' | 'script' | 'option' | 'theme'][] = [
  [/^pic(?:t(?:u(?:re?)?)?)?$/, 'picture'],
  [/^(?:e(?:d(?:it?)?)?|tabe(?:dit)?|tabnew|vs(?:p(?:l(?:it?)?)?)?|sp(?:l(?:it?)?)?|vne(?:w)?|r(?:e(?:ad?)?)?|w(?:r(?:i(?:te?)?)?)?|wq|x(?:it?)?|sav(?:e(?:as?)?)?|up(?:d(?:a(?:te?)?)?)?|exp(?:o(?:rt?)?)?)$/, 'file'],
  [/^(?:b(?:u(?:f(?:f(?:er?)?)?)?)?|bd(?:elete)?|bw(?:ipeout)?|tabc(?:lose)?)$/, 'open'],
  [/^scr(?:i(?:pt?)?)?$/, 'script'],
  [/^(?:set?|setl(?:ocal)?)$/, 'option'],
  [/^colo(?:rscheme)?$/, 'theme'],
];
/** What is worth finding by its first letters. */
const COMMANDS = 'buffer bdelete bnext bprevious clast cnext colorscheme copen cprevious DiffOrig edit enew export fonts grammar grep help ls make new note only picture qall quit read saveas script set settings tabedit toc vnew vsplit wall wqall write xit'.split(' ');

const same = (text: string): string => text.normalize('NFC').toLowerCase();
/** Those that begin with it. If there are none, those that have it somewhere, since many names begin with a date or a number. */
export function fitting(names: string[], typed: string): string[] {
  const wanted = same(typed);
  const first = names.filter((name) => same(name).startsWith(wanted));
  return first.length ? first : names.filter((name) => same(name).includes(wanted));
}

export async function complete(line: string, names: Names): Promise<Fitting | undefined> {
  const [, before, command, after = ''] = /^([\s:]*)([A-Za-z]*)(!?\s+)?/.exec(line)!;
  const from = before.length + command.length + after.length;
  if (!after) return command && before.length + command.length === line.length ? { from: before.length, all: COMMANDS.filter((name) => name.startsWith(command)) } : undefined;
  const typed = line.slice(from);
  const wants = WANTS.find(([pattern]) => pattern.test(command))?.[1];
  if (wants === 'file' || wants === 'picture') {
    if (typed.startsWith('!')) return undefined; // That is for the shell.
    const cut = Math.max(typed.lastIndexOf('/'), typed.lastIndexOf('\\')) + 1;
    const entries = await names.list(typed.slice(0, cut), wants === 'picture').catch(() => []);
    return { from: from + cut, all: fitting(entries.map(({ name, folder }) => (folder ? `${name}/` : name)), typed.slice(cut)) };
  }
  if (wants === 'open') return { from, all: fitting(names.open(), typed) };
  if (wants === 'script') return { from, all: fitting(await names.scripts(), typed) };
  if (wants === 'theme') return { from, all: fitting(valuesOf('theme') ?? [], typed) };
  if (wants !== 'option') return undefined;
  // `:set` takes several of them, and the last one is the one that somebody is writing.
  const word = /\S*$/.exec(typed)![0];
  const start = from + typed.length - word.length;
  const [, name, value] = /^([a-z]+)=(.*)$/i.exec(word) ?? [];
  if (name) return { from: start + name.length + 1, all: fitting(valuesOf(name) ?? [], value) };
  const all = OPTIONS.flatMap((option) => (option.type !== 'bool' ? [`${option.name}=`] : word.startsWith('no') ? [`no${option.name}`] : [option.name]));
  return { from: start, all: all.filter((each) => each.startsWith(word)) };
}
const valuesOf = (name: string): string[] | undefined => {
  const option = OPTIONS.find((each) => each.name === name || each.aliases?.includes(name));
  return option?.type === 'choice' ? option.choices : undefined;
};
