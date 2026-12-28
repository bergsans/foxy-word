// Paths, for the side of the program that cannot ask the operating system.

const isRoot = (path: string): boolean => path === '/' || /^[a-z]:[\\/]?$/i.test(path);

/** The folder above, or nothing at the top. */
export function above(path: string): string | undefined {
  if (isRoot(path)) return undefined;
  const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  if (cut < 0) return undefined;
  if (cut === 0) return '/';
  const folder = path.slice(0, cut);
  return /^[a-z]:$/i.test(folder) ? `${folder}\\` : folder;
}

/** A name as somebody types it on the command line, without the signs that only protect others. */
export function typedName(name: string, windows = false): string {
  const typed = name.trim().replace(/^(["'])(.*)\1$/, '$2');
  return windows ? typed : typed.replace(/\\(?=[\s'"()&])/g, ''); // As in Vim, and in a terminal.
}

/** Where a name typed on the command line leads: from the folder of the file, or from home. */
export function resolveName(name: string, home: string, from?: string, windows = false): string {
  const typed = typedName(name, windows);
  const absolute = windows ? /^([a-z]:[\\/]|[\\/]{2})/i.test(typed) : typed.startsWith('/');
  const base = absolute ? '' : /^~(?=$|[\\/])/.test(typed) ? home : ((from && above(from)) ?? home);
  const rest = absolute ? typed : typed.replace(/^~[\\/]?/, '');
  const separator = windows ? '\\' : '/';
  const parts: string[] = [];
  for (const part of `${base}${base ? separator : ''}${rest}`.split(windows ? /[\\/]+/ : /\/+/)) {
    if (part === '..') parts.pop();
    else if (part && part !== '.') parts.push(part);
  }
  return (windows ? '' : '/') + parts.join(separator);
}
