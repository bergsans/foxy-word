import { describe, expect, it } from 'vitest';
import type { OpenedFile } from '../src/shared/api';
import { resolveName } from '../src/shared/paths';
import { Album } from '../src/renderer/pictures';

/** A computer that writes down which files somebody has asked about. */
function computer(files: string[] = [], windows = false) {
  const asked: string[] = [];
  const api = {
    modified: async (path: string) => (asked.push(path), files.includes(path) ? 1 : undefined),
    find: async (path: string): Promise<OpenedFile | undefined> => (files.includes(path) ? { path, name: path, bytes: new Uint8Array(), modified: 1, writable: true } : undefined),
    resolve: (name: string, from?: string) => resolveName(name, windows ? 'C:\\Users\\robin' : '/home/robin', from, windows),
  };
  return { album: new Album(api, () => {}), asked };
}

describe('where the pictures of a text are', () => {
  it('is said from where the text is', () => {
    const { album, asked } = computer();
    for (const address of ['hat.png', 'hats/the%20hat.png', '../hat.jpg', '/hats/hat.svg', '~/hat.gif', 'file:///hats/a%20hat.webp', 'hat.png?raw=true#top', '50%.png']) album.see(address, '/texts/one/a.md');
    expect(asked).toEqual(['/texts/one/hat.png', '/texts/one/hats/the hat.png', '/texts/hat.jpg', '/hats/hat.svg', '/home/robin/hat.gif', '/hats/a hat.webp', '/texts/one/50%.png']);
  });
  it('is not on another computer, and it is only pictures', () => {
    for (const windows of [false, true]) {
      const { album, asked } = computer([], windows);
      for (const address of ['https://example.org/hat.png', '//example.org/hat.png', '\\\\example.org\\hats\\hat.png', '%5C%5Cexample.org%5Chat.png', '/%5Cexample.org/hat.png', 'file:////example.org/hats/hat.png', 'data:image/png;base64,AAAA', 'javascript:hat.png', 'a.md', 'hat', '']) album.see(address, windows ? 'C:\\texts\\a.md' : '/texts/a.md');
      expect(asked).toEqual([]);
    }
  });
  it('is nowhere before the text is somewhere', () => {
    const { album, asked } = computer();
    album.see('hat.png', undefined);
    album.see('/hats/hat.png', undefined);
    expect(asked).toEqual(['/hats/hat.png']);
  });
  it('is asked about once, and again when somebody has been away', async () => {
    const { album, asked } = computer();
    album.see('hat.png', '/a.md');
    album.see('hat.png', '/a.md');
    album.see('./hat.png', '/b.md');
    expect(asked).toEqual(['/hat.png']);
    await album.again();
    expect(asked).toEqual(['/hat.png', '/hat.png']);
    album.clear();
    await album.again();
    expect(asked).toHaveLength(2);
  });
  it('a name without an ending is looked for with the usual ones', async () => {
    const { album, asked } = computer();
    await album.gather(['hat', 'coat.png'], '/texts/a.tex');
    expect(asked.sort()).toEqual(['/texts/coat.png', '/texts/hat.jpeg', '/texts/hat.jpg', '/texts/hat.png']);
  });
});
