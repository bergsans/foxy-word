// What is typed after `:grep`, and what comes back.

export interface GrepRequest {
  folder: string;
  pattern: string;
  /** Capital letters: `smart` pays attention to them when there are any in the pattern. */
  capitals: 'smart' | 'same' | 'any';
  /** As ripgrep knows them, such as -w. */
  flags: string[];
  /** Only files with names like these. */
  globs: string[];
  /** Texts that have been changed but not saved are searched as they are now. */
  unsaved: { path: string; text: string }[];
}
/** The words that were found, and those around them. */
export interface Hit {
  path: string;
  /** Counted from 1, and how far into it. */
  line: number;
  from: number;
  before: string;
  match: string;
  after: string;
}
export type GrepResult = { ok: true; hits: Hit[]; more: boolean } | { ok: false; message: string };

/** Everything after the flags is what to look for, spaces too, so that nobody has to think about quotation marks. */
export function readGrep(line: string): Pick<GrepRequest, 'pattern' | 'flags' | 'globs'> | { wrong: string } {
  let rest = line.trim();
  const [flags, globs]: string[][] = [[], []];
  for (let found; (found = /^(-\S*)(?:\s+|$)/.exec(rest)); ) {
    const [all, flag] = found;
    rest = rest.slice(all.length);
    if (flag === '--') break;
    if (flag === '-g') {
      const glob = /^(?:"([^"]*)"|'([^']*)'|(\S+))\s*/.exec(rest);
      if (!glob) return { wrong: flag };
      globs.push(glob[1] ?? glob[2] ?? glob[3]);
      rest = rest.slice(glob[0].length);
    } else if (/^-[FPSUiswx]+$/.test(flag)) flags.push(flag);
    else return { wrong: flag };
  }
  return { pattern: rest.replace(/^(["'])(.+)\1$/, '$2'), flags, globs };
}

/** The keyboard has one kind of apostrophe and one kind of quotation mark, but a text has others. */
export const anyQuotes = (pattern: string): string => pattern.replace(/\[(?:\\.|[^\]\\])*\]|\\.|['"]/gsu, (sign) => ({ "'": "['’]", '"': '["“”]' })[sign] ?? sign);

/** Where it is now, if the text has changed since. */
export function findHit(line: string, { from, before, match }: Hit): number | undefined {
  if (line.startsWith(match, from)) return from;
  const near = before.slice(-20);
  const at = line.indexOf(near + match);
  if (at >= 0) return at + near.length;
  return line.includes(match) ? line.indexOf(match) : undefined;
}
