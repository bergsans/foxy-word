// The words that somebody has added. They are in a file of their own in the way that Vim has it:
// one on each line, and `/!` after a word that is wrong though the lists say that it is right.

export interface OwnWords {
  right: ReadonlySet<string>;
  wrong: ReadonlySet<string>;
}
const lines = (text: string): string[] => text.split(/\r?\n/);
/** Without what may stand after the word, and without comments. */
const read = (line: string): { word: string; wrong: boolean } | undefined => {
  const [, word, marks = ''] = /^\s*([^\s/#][^/]*?)\s*(?:\/(\S*))?\s*$/.exec(line) ?? [];
  return word ? { word: word.normalize('NFC'), wrong: marks.includes('!') } : undefined;
};

export function readOwn(text: string): OwnWords {
  const own = { right: new Set<string>(), wrong: new Set<string>() };
  // As in Vim, the last line is the one that counts.
  for (const each of lines(text).map(read)) if (each) {
    own[each.wrong ? 'right' : 'wrong'].delete(each.word);
    own[each.wrong ? 'wrong' : 'right'].add(each.word);
  }
  return own;
}

/** The file after `zg` and `zw`, or after they have been taken back. */
export function changeOwn(text: string, word: string, to?: 'right' | 'wrong'): string {
  const kept = lines(text).filter((line) => read(line)?.word !== word.normalize('NFC'));
  while (kept.length && !kept[kept.length - 1].trim()) kept.pop();
  if (to) kept.push(to === 'wrong' ? `${word}/!` : word);
  return kept.length ? `${kept.join('\n')}\n` : '';
}

/** `Räven` at the beginning of a sentence is `räven`, and what belongs to Scruton is Scrutons. */
export function isIn(words: ReadonlySet<string>, written: string): boolean {
  if (!words.size) return false;
  const word = written.normalize('NFC').replace(/[\u00ad]/g, '').replace(/’/g, "'");
  const small = word.toLowerCase();
  const forms = [word, word[0].toLowerCase() + word.slice(1), ...(word === word.toUpperCase() ? [small, word[0] + small.slice(1)] : [])];
  return forms.some((form) => words.has(form) || (/'?s$/.test(form) && /^\p{Lu}/u.test(word) && words.has(form.replace(/'?s$/, ''))));
}
