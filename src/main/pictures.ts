// Pictures from this computer, as files that a web page can show.
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, extname, join } from 'node:path';
import { promisify } from 'node:util';
import { readDocument } from './files';

/** What a telephone and a scanner make. The window knows neither, but a Mac does. */
const OTHERS = /\.(?:hei[cf]|tiff?)$/i;

export async function readPicture(path: string): Promise<{ path: string; name: string; bytes: Uint8Array }> {
  const { name, bytes } = await readDocument(path);
  if (!OTHERS.test(path) || process.platform !== 'darwin') return { path, name, bytes };
  const folder = await mkdtemp(join(tmpdir(), 'foxy-'));
  try {
    const kind = /tiff?$/i.test(path) ? 'png' : 'jpeg';
    const target = join(folder, `${basename(path, extname(path))}.${kind === 'png' ? 'png' : 'jpg'}`);
    await promisify(execFile)('/usr/bin/sips', ['-s', 'format', kind, path, '--out', target]);
    return { path, name: basename(target), bytes: new Uint8Array(await readFile(target)) };
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
