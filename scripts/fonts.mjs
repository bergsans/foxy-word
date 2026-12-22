// Unpacks the typefaces from @fontsource (WOFF) to TrueType, which is what Word wants when a
// typeface travels inside a document. Runs before every build. Nothing here is committed.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { inflateSync } from 'node:zlib';

const FAMILIES = ['literata', 'eb-garamond', 'im-fell-english', 'ia-writer-quattro', 'courier-prime', 'atkinson-hyperlegible'];
const CUTS = ['400-normal', '700-normal', '400-italic', '700-italic'];

/** @param {Buffer} woff */
export function toTrueType(woff) {
  if (woff.toString('latin1', 0, 4) !== 'wOFF') throw new Error('Not a WOFF file');
  const count = woff.readUInt16BE(12);
  const tables = Array.from({ length: count }, (_, i) => {
    const at = 44 + i * 20;
    const [offset, packed, length, sum] = [4, 8, 12, 16].map((n) => woff.readUInt32BE(at + n));
    const data = woff.subarray(offset, offset + packed);
    return { tag: woff.subarray(at, at + 4), sum, data: packed < length ? inflateSync(data) : data };
  });
  const power = 2 ** Math.floor(Math.log2(count));
  const head = Buffer.alloc(12 + count * 16);
  woff.copy(head, 0, 4, 8);
  head.writeUInt16BE(count, 4);
  head.writeUInt16BE(power * 16, 6);
  head.writeUInt16BE(Math.log2(power), 8);
  head.writeUInt16BE((count - power) * 16, 10);
  const parts = [head];
  let position = head.length;
  tables.forEach(({ tag, sum, data }, i) => {
    const at = 12 + i * 16;
    tag.copy(head, at);
    head.writeUInt32BE(sum, at + 4);
    head.writeUInt32BE(position, at + 8);
    head.writeUInt32BE(data.length, at + 12);
    const padded = Buffer.alloc((data.length + 3) & ~3);
    data.copy(padded);
    parts.push(padded);
    position += padded.length;
  });
  return Buffer.concat(parts);
}

export async function unpackFonts(target = 'src/renderer/public/embed') {
  const require = createRequire(import.meta.url);
  await mkdir(target, { recursive: true });
  let done = 0;
  for (const family of FAMILIES) {
    const folder = dirname(require.resolve(`@fontsource/${family}/package.json`));
    for (const cut of CUTS) {
      const woff = await readFile(join(folder, 'files', `${family}-latin-${cut}.woff`)).catch(() => undefined);
      if (!woff) continue;
      await writeFile(join(target, `${family}-${cut}.ttf`), toTrueType(woff));
      done++;
    }
  }
  return done;
}
