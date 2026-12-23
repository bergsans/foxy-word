// Where foxyrc is, and what it says. Beside it are the words that somebody has added to the spelling.
import { app } from 'electron';
import { readFileSync, watch } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { parseRc, starterRc } from '../shared/foxyrc';
import type { Settings } from '../shared/options';

/** Beside the other dotfiles, so that it can be kept with them. */
export const configFolder = (): string =>
  process.env.FOXY_CONFIG ?? join(process.platform === 'win32' ? app.getPath('appData') : (process.env.XDG_CONFIG_HOME ?? join(app.getPath('home'), '.config')), 'foxy-word');
export const rcPath = (): string => join(configFolder(), 'foxyrc');
export const wordsPath = (): string => join(configFolder(), 'words.txt');

let text: string | undefined;
export function readRc(): string {
  if (text !== undefined) return text;
  try {
    text = readFileSync(rcPath(), 'utf8');
  } catch {
    text = starterRc();
    void writeRc(text).catch(() => {});
  }
  return text;
}
export const settings = (): Settings => parseRc(readRc()).settings;

let writing: Promise<void> = Promise.resolve();
function write(file: string, next: string): Promise<void> {
  writing = writing.catch(() => {}).then(async () => {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, next);
  });
  return writing;
}
export function writeRc(next: string): Promise<void> {
  text = next;
  return write(rcPath(), next);
}

let words: string | undefined;
export function readWords(): string {
  try {
    words ??= readFileSync(wordsPath(), 'utf8');
  } catch {
    words = ''; // Nobody has added any.
  }
  return words;
}
export function writeWords(next: string): Promise<void> {
  words = next;
  return write(wordsPath(), next);
}

/** The file was saved as a document, from one of our own windows. */
export const rcSaved = (next: string): void => void (text = next);

/** Also when the files are changed in another editor. */
export function watchConfig(changed: { rc: (text: string) => void; words: (text: string) => void }): void {
  const timers: Record<string, NodeJS.Timeout> = {};
  const look = async (name: string) => {
    // What is on its way to the file from here is newer than what the file says.
    for (let last; last !== writing; ) await (last = writing).catch(() => {});
    try {
      if (name === 'foxyrc') {
        const now = readFileSync(rcPath(), 'utf8');
        if (now !== text) changed.rc((text = now));
      } else {
        const now = readFileSync(wordsPath(), 'utf8');
        if (now !== words) changed.words((words = now));
      }
    } catch {
      // It is being replaced, and there will be another event.
    }
  };
  try {
    watch(configFolder(), (_event, name) => {
      if (name !== 'foxyrc' && name !== 'words.txt') return;
      clearTimeout(timers[name]);
      timers[name] = setTimeout(() => void look(name), 120);
    });
  } catch {
    // The folder is not there yet. The settings are read again the next time.
  }
}
