// Where foxyrc is, and what it says.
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
export function writeRc(next: string): Promise<void> {
  text = next;
  writing = writing.catch(() => {}).then(async () => {
    await mkdir(dirname(rcPath()), { recursive: true });
    await writeFile(rcPath(), next);
  });
  return writing;
}

/** The file was saved as a document, from one of our own windows. */
export const rcSaved = (next: string): void => void (text = next);

/** Also when the file is changed in another editor. */
export function watchRc(changed: (text: string) => void): void {
  let timer: NodeJS.Timeout | undefined;
  try {
    watch(configFolder(), (_event, name) => {
      if (name !== 'foxyrc') return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        try {
          const now = readFileSync(rcPath(), 'utf8');
          if (now === text) return;
          text = now;
          changed(now);
        } catch {
          // It is being replaced, and there will be another event.
        }
      }, 120);
    });
  } catch {
    // The folder is not there yet. The settings are read again the next time.
  }
}
