// What pdf.js needs besides its code: typefaces for files that do not bring their own, tables
// for East Asian writing, and readers for a few kinds of pictures. Runs before every build.
import { cp, mkdir, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

export async function copyPdfjs(target = 'src/renderer/public/pdf') {
  const from = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
  await rm(target, { recursive: true, force: true });
  await mkdir(target, { recursive: true });
  for (const folder of ['standard_fonts', 'cmaps', 'iccs']) await cp(join(from, folder), join(target, folder), { recursive: true });
  // Scripts inside a PDF are never run, so the machine for them stays where it is.
  await cp(join(from, 'wasm'), join(target, 'wasm'), { recursive: true, filter: (file) => !/quickjs/i.test(file) });
}
