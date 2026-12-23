// Everything that travels with the program is free, and most of it asks for one thing: that its
// licence comes along. This gathers them in dist/licences.txt, from what the build has used. If
// something asks for more than that, the build stops, so that somebody can think about it.
import { existsSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

/** Pieces that are not packages, or that belong to somebody else than the package says. */
const OTHERS = [
  { name: 'ET Book', about: 'MIT, https://github.com/edwardtufte/et-book', files: ['src/renderer/assets/etbook/LICENSE.txt'] },
  { name: 'Go fonts', about: 'BSD-3-Clause, https://go.dev/blog/go-fonts', files: ['src/renderer/assets/go/LICENSE.txt'] },
  { name: 'Typefaces for PDF files that do not bring their own', about: 'BSD-3-Clause, from PDFium', folder: 'src/renderer/public/pdf/standard_fonts' },
  { name: 'Tables for East Asian writing', about: 'BSD-3-Clause, https://github.com/adobe-type-tools/cmap-resources', folder: 'src/renderer/public/pdf/cmaps' },
  { name: 'A colour profile', about: 'CC0-1.0', folder: 'src/renderer/public/pdf/iccs' },
  { name: 'Readers for pictures in PDF files', about: 'BSD-2-Clause, BSD-3-Clause, Apache-2.0 and MIT', folder: 'src/renderer/public/pdf/wasm' },
  { name: 'The Swedish word list', about: 'CC-BY-4.0, from SALDO and Språkbanken Text, https://spraakbanken.gu.se, changed', files: ['src/renderer/public/words/LICENSE-sv.txt'] },
  { name: 'The English word list', about: 'from SCOWL, http://wordlist.aspell.net, changed', files: ['src/renderer/public/words/LICENSE-en.txt'] },
  { name: 'ripgrep', about: 'MIT, https://github.com/BurntSushi/ripgrep', files: ['scripts/licences/ripgrep.txt'] },
  { name: 'llama.cpp', about: 'MIT, https://github.com/ggml-org/llama.cpp', like: 'node_modules/node-llama-cpp/LICENSE', copyright: 'Copyright (c) 2023-2026 The ggml authors' },
  // A plain Node goes along on Linux. See pack.mjs.
  ...(process.platform === 'linux' ? [{ name: 'Node.js', about: 'MIT, https://nodejs.org', files: [join(dirname(dirname(process.execPath)), 'LICENSE')] }] : []),
];
const NOTES = { '@fontsource/im-fell-english': '© 2007 Igino Marini (www.iginomarini.com), with Reserved Font Name IM FELL English Roman' };
const isLicence = (name) => /^(licen[cs]e|copying|notice)/i.test(name);
/** These ask for nothing but to come along. */
const EASY = /^\(?(0BSD|MIT|ISC|BSD-[23]-Clause|Apache-2\.0|OFL-1\.1|BlueOak-1\.0\.0|CC0-1\.0|Unlicense|Zlib|Python-2\.0| OR | AND )+\)?$/;

const packages = new Set();
/** A file that has become part of the program. */
export function used(file) {
  const folder = /^(.*[\\/]node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+)[\\/]/.exec(resolve(file.replace(/^\0/, '')))?.[1];
  if (folder && existsSync(join(folder, 'package.json'))) packages.add(folder);
}
/** For Vite, which knows best what it has used. */
export const watching = {
  name: 'licences',
  generateBundle(_options, bundle) {
    for (const part of Object.values(bundle)) for (const id of Object.keys(part.modules ?? {})) used(id);
  },
};
/** A package that goes along as it is, with everything that it needs. */
async function alongWith(name, from, seen = new Set()) {
  if (name === 'cmake-js') return; // Stays at home. See electron-builder.yml.
  for (let at = from; ; at = dirname(at)) {
    const folder = join(at, 'node_modules', name);
    if (existsSync(join(folder, 'package.json'))) {
      if (seen.has(folder)) return;
      seen.add(folder);
      packages.add(folder);
      const { dependencies, optionalDependencies } = JSON.parse(await readFile(join(folder, 'package.json'), 'utf8'));
      for (const next of Object.keys({ ...dependencies, ...optionalDependencies })) await alongWith(next, folder, seen);
      return;
    }
    if (at === dirname(at)) return; // Something for another kind of computer.
  }
}

const read = async (files) => (await Promise.all(files.map((file) => readFile(file, 'utf8')))).map((text) => text.replace(/\r\n/g, '\n').trim()).join('\n\n');
export async function writeLicences(target = 'dist/licences.txt') {
  for (const name of ['node-llama-cpp', '@vscode/ripgrep']) await alongWith(name, resolve('.'));
  const { devDependencies } = JSON.parse(await readFile('package.json', 'utf8'));
  for (const name of Object.keys(devDependencies)) if (name.startsWith('@fontsource/')) packages.add(resolve('node_modules', name));
  /** The same words are there once, below the names of all who use them. */
  const texts = new Map();
  const put = (name, about, text) => texts.set(text, [...(texts.get(text) ?? []), `${name} (${about})`]);
  for (const folder of packages) {
    const about = JSON.parse(await readFile(join(folder, 'package.json'), 'utf8'));
    const files = (await readdir(folder)).filter(isLicence).sort();
    if (!files.length) throw new Error(`${about.name} has no licence.`);
    if (!EASY.test(about.license)) throw new Error(`${about.name} is under ${about.license}. Can it be in the program? See scripts/licences.mjs.`);
    put(`${about.name} ${about.version}`, about.license, [NOTES[about.name], await read(files.map((file) => join(folder, file)))].filter(Boolean).join('\n\n'));
  }
  for (const { name, about, files, folder, like, copyright } of OTHERS) {
    const own = files ?? (folder ? (await readdir(folder)).filter(isLicence).sort().map((file) => join(folder, file)) : [like]);
    if (!own.every((file) => existsSync(file))) continue;
    const text = await read(own);
    if (/GNU (LESSER |AFFERO )?GENERAL PUBLIC LICENSE/.test(text) && name !== 'Node.js') throw new Error(`${name} is under the GPL.`);
    put(name, about, like ? text.replace(/^Copyright .*$/m, copyright) : text);
  }
  const line = '='.repeat(88);
  const parts = [...texts].map(([text, names]) => ({ names: names.sort((a, b) => a.localeCompare(b, 'en')), text })).sort((a, b) => a.names[0].localeCompare(b.names[0], 'en'));
  await writeFile(target, [
    'Foxy Word is free software under 0BSD. It is built from the work of others, which is free as\nwell, under the licences below. Electron and Chromium have theirs in files of their own.',
    ...parts.map(({ names, text }) => `${line}\n${names.join('\n')}\n${line}\n\n${text}`),
  ].join('\n\n\n') + '\n');
  return packages.size;
}
