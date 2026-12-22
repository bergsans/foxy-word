// Files on this computer: reading, saving without risk, drafts, recent files and folders.
import { app, shell } from 'electron';
import { randomBytes } from 'node:crypto';
import { constants, watch, type FSWatcher } from 'node:fs';
import { access, chmod, mkdir, open, readdir, readFile, realpath, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import type { Draft, FileChange, FileChangeResult, OpenedFile, Recent, SaveRequest, SaveResult, TreeEntry } from '../shared/api';

const LIMIT = 80 * 1024 * 1024;
/** What the file panel shows. */
export const OPENABLE = ['.md', '.markdown', '.mdown', '.txt', '.text', '.docx'];

export async function readDocument(path: string): Promise<OpenedFile> {
  const info = await stat(path).catch(() => undefined);
  if (!info) throw new Error(`Filen finns inte: ${path}`);
  if (info.isDirectory()) throw new Error(`Det är en mapp: ${path}`);
  if (info.size > LIMIT) throw new Error(`${basename(path)} är för stor för Foxy Word`);
  if (/\.doc$/i.test(path)) throw new Error('Det är ett gammalt Word-format. Öppna filen i Word eller LibreOffice och spara den som .docx.');
  const bytes = await readFile(path);
  const writable = await access(path, constants.W_OK).then(() => true, () => false);
  return { path, name: basename(path), format: extname(path).toLowerCase() === '.docx' ? 'docx' : 'md', bytes: new Uint8Array(bytes), modified: info.mtimeMs, writable };
}

/** Writes beside the file and then changes places, so that there is always a whole file on disk. */
async function writeWhole(path: string, bytes: Uint8Array, mode?: number): Promise<void> {
  const beside = join(dirname(path), `.${basename(path)}.${randomBytes(4).toString('hex')}.tmp`);
  try {
    const file = await open(beside, 'wx', mode);
    try {
      await file.writeFile(bytes);
      await file.sync();
    } finally {
      await file.close();
    }
    if (mode !== undefined) await chmod(beside, mode);
    await rename(beside, path);
  } catch (error) {
    await unlink(beside).catch(() => {});
    throw error;
  }
}

export async function saveDocument({ path, bytes, modified, mustBeNew }: SaveRequest): Promise<SaveResult> {
  try {
    // A link stays a link: it is the file it points at that is changed.
    const target = await realpath(path).catch(() => path);
    const before = await stat(target).catch(() => undefined);
    if (before && mustBeNew) return { ok: false, reason: 'exists', message: 'Filen finns redan' };
    if (before && modified !== undefined && Math.abs(before.mtimeMs - modified) > 1.5) return { ok: false, reason: 'changed', message: 'Filen har ändrats' };
    await mkdir(dirname(target), { recursive: true });
    if (before && !(await access(target, constants.W_OK).then(() => true, () => false))) throw Object.assign(new Error(), { code: 'EACCES' });
    try {
      await writeWhole(target, bytes, before ? before.mode & 0o777 : undefined);
    } catch (error) {
      // Some folders let you change a file but not put another one there.
      if (!before || !/^(EACCES|EPERM|EXDEV)$/.test((error as NodeJS.ErrnoException).code ?? '')) throw error;
      await writeFile(target, bytes);
    }
    return { ok: true, modified: (await stat(target)).mtimeMs };
  } catch (error) {
    return { ok: false, reason: 'failed', message: explain(error, path) };
  }
}

const REASONS: Record<string, string> = {
  EACCES: 'du har inte rätt att skriva där', EPERM: 'du har inte rätt att skriva där', ENOSPC: 'disken är full', EROFS: 'disken går inte att skriva på',
  ENAMETOOLONG: 'namnet är för långt', EISDIR: 'det är en mapp', EEXIST: 'det finns redan något med det namnet', ENOENT: 'den finns inte längre', EBUSY: 'filen används av ett annat program',
};
export const explain = (error: unknown, path: string): string => `${basename(path)}: ${REASONS[(error as NodeJS.ErrnoException).code ?? ''] ?? (error as Error).message}`;

// ---------------------------------------------------------------- drafts and recent files

const data = (...parts: string[]) => join(app.getPath('userData'), ...parts);
const draftId = (id: string): string => {
  if (!/^[\w-]{8,64}$/.test(id)) throw new Error('Unknown draft');
  return id;
};
type DraftNote = Omit<Draft, 'data'>;

export async function writeDraft(draft: Draft): Promise<void> {
  const { data: bytes, ...note } = draft;
  await mkdir(data('drafts'), { recursive: true });
  await writeWhole(data('drafts', `${draftId(draft.id)}.${draft.format}`), bytes);
  await writeWhole(data('drafts', `${draft.id}.json`), Buffer.from(JSON.stringify(note)));
}
export async function readDraft(id: string): Promise<Draft | undefined> {
  try {
    const note = JSON.parse(await readFile(data('drafts', `${draftId(id)}.json`), 'utf8')) as DraftNote;
    return { ...note, data: new Uint8Array(await readFile(data('drafts', `${id}.${note.format === 'docx' ? 'docx' : 'md'}`))) };
  } catch {
    return undefined;
  }
}
export async function removeDraft(id: string): Promise<void> {
  for (const ending of ['json', 'md', 'docx']) await rm(data('drafts', `${draftId(id)}.${ending}`), { force: true });
}
export async function drafts(): Promise<DraftNote[]> {
  const names = await readdir(data('drafts')).catch(() => []);
  const notes = await Promise.all(names.filter((n) => n.endsWith('.json')).map((n) => readFile(data('drafts', n), 'utf8').then((text) => JSON.parse(text) as DraftNote).catch(() => undefined)));
  return notes.filter((note) => note !== undefined).sort((a, b) => b.saved - a.saved);
}

export async function recent(): Promise<Recent[]> {
  try {
    const list = JSON.parse(await readFile(data('recent.json'), 'utf8')) as Recent[];
    const there = await Promise.all(list.map((file) => access(file.path).then(() => true, () => false)));
    return list.filter((_, i) => there[i]);
  } catch {
    return [];
  }
}
export async function remember(path: string): Promise<void> {
  await changeRecent((list) => {
    const known = list.find((file) => file.path === path);
    return [{ ...known, path, name: basename(path), opened: Date.now() }, ...list.filter((file) => file !== known)].slice(0, 20);
  });
  app.addRecentDocument(path);
}
export const noteRecent = (path: string, { ending, shape, words }: Pick<Recent, 'ending' | 'shape' | 'words'>): Promise<void> =>
  changeRecent((list) => list.map((file) => (file.path === path ? { ...file, ending: ending?.slice(0, 200), shape: shape?.slice(0, 400), words } : file)));

/** One change at a time, since opening and saving can come close after each other. */
let changing: Promise<void> = Promise.resolve();
function changeRecent(change: (list: Recent[]) => Recent[]): Promise<void> {
  changing = changing.then(async () => writeWhole(data('recent.json'), Buffer.from(JSON.stringify(change(await recent()))))).catch(() => {});
  return changing;
}

// ---------------------------------------------------------------- folders

const byName = new Intl.Collator('sv', { numeric: true, sensitivity: 'base' });

export async function listFolder(folder: string): Promise<TreeEntry[]> {
  const entries = await readdir(folder, { withFileTypes: true });
  const out: TreeEntry[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const path = join(folder, entry.name);
    const isFolder = entry.isDirectory() || (entry.isSymbolicLink() && (await stat(path).catch(() => undefined))?.isDirectory() === true);
    // On a Mac, some folders are programs or documents of other programs.
    if (isFolder && /\.(app|bundle|photoslibrary|framework|pages|key|numbers|rtfd)$/i.test(entry.name)) continue;
    if (isFolder || OPENABLE.includes(extname(entry.name).toLowerCase())) out.push({ name: entry.name, path, folder: isFolder });
  }
  return out.sort((a, b) => Number(b.folder) - Number(a.folder) || byName.compare(a.name, b.name));
}

/** A name, and not a way to somewhere else. */
const plainName = (name: string): string => {
  const wanted = name.trim();
  if (!wanted || wanted === '.' || wanted === '..' || /[\\/\0]/.test(wanted)) throw new Error('Namnet får inte innehålla / eller \\');
  return wanted;
};

export async function changeFiles(change: FileChange, emptyWord: () => Uint8Array): Promise<FileChangeResult> {
  const subject = 'path' in change ? change.path : change.folder;
  try {
    if (change.kind === 'trash') {
      await shell.trashItem(change.path);
      return { ok: true };
    }
    let name = plainName(change.name);
    if (change.kind === 'new-file' && !extname(name)) name += '.md';
    const path = join(change.kind === 'rename' ? dirname(change.path) : change.folder, name);
    const there = await stat(path).catch(() => undefined);
    // Only the case of the letters may differ from what is there, when a name is changed.
    if (there && !(change.kind === 'rename' && path.toLowerCase() === change.path.toLowerCase())) return { ok: false, message: `${name} finns redan.` };
    if (change.kind === 'new-folder') await mkdir(path);
    else if (change.kind === 'rename') await rename(change.path, path);
    else await writeFile(path, extname(name).toLowerCase() === '.docx' ? emptyWord() : '', { flag: 'wx' });
    return { ok: true, path };
  } catch (error) {
    return { ok: false, message: explain(error, subject) };
  }
}

/** Tells when something changes in any of the folders. Each window watches its own. */
export class FolderWatch {
  private readonly watchers = new Map<string, FSWatcher>();
  private readonly waiting = new Map<string, NodeJS.Timeout>();
  constructor(private readonly changed: (folder: string) => void) {}

  set(folders: string[]): void {
    for (const [folder, watcher] of this.watchers) {
      if (folders.includes(folder)) continue;
      watcher.close();
      this.watchers.delete(folder);
    }
    for (const folder of folders.slice(0, 200)) {
      if (this.watchers.has(folder)) continue;
      try {
        const watcher = watch(folder, () => {
          clearTimeout(this.waiting.get(folder));
          this.waiting.set(folder, setTimeout(() => this.changed(folder), 150));
        });
        watcher.on('error', () => watcher.close());
        this.watchers.set(folder, watcher);
      } catch {
        // Then the list is right only when it is opened again.
      }
    }
  }
}
