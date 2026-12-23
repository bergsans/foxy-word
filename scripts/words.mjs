// Makes the word lists for the spelling: Swedish from SALDO, and from how words are really
// written in newspapers and novels, British English from SCOWL, and both from the lists in
// scripts/words. The result is in the repository, so this is only for whoever wants to change
// it. `npm run words` fetches 500 MB the first time, and needs curl, unzip and tar. What those
// who made the lists ask for in return is beside the result, in LICENSE-sv.txt and LICENSE-en.txt.
import { spawn, spawnSync } from 'node:child_process';
import { createReadStream, existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { createInterface } from 'node:readline';
import { build } from 'esbuild';
import { graphOf, writeGraph } from './words/graph.mjs';

const FROM = 'release/words'; // Not in the repository.
const TO = 'src/renderer/public/words';
const SALDO = 'https://svn.spraakbanken.gu.se/sb-arkiv/pub/lmf/saldom/saldom.xml';
const COUNTS = ['svt-2012.csv', 'svt-2016.csv', 'svt-2019.csv', 'svt-2021.csv', 'svt-2022.csv', 'svt-2023.csv', 'GP2004.txt', 'GP2008.txt', 'PRESS98.txt', 'ROM99.txt', 'ROMI.txt'].map((name) => `https://svn.spraakbanken.gu.se/sb-arkiv/pub/frekvens/stats_${name}.zip`);
const SCOWL = 'https://downloads.sourceforge.net/wordlist/scowl-2020.12.07.tar.gz';

await mkdir(FROM, { recursive: true });
await mkdir(TO, { recursive: true });
async function fetched(url) {
  const file = join(FROM, basename(url));
  if (!existsSync(file)) {
    console.log('fetches', url);
    if (spawnSync('curl', ['-fsSL', '-o', `${file}.part`, url], { stdio: 'inherit' }).status) throw new Error(`Could not fetch ${url}`);
    await rename(`${file}.part`, file);
  }
  return file;
}
/** The program's own reader, so that what is written here and what is read there cannot differ. */
await build({ entryPoints: ['src/shared/spelling/graph.ts'], bundle: true, format: 'esm', outfile: join(FROM, 'graph.mjs'), logLevel: 'warning' });
const { ASIDE, FIRST, LAST, MIDDLE, WORD, WordGraph } = await import(`../${FROM}/graph.mjs`);
const inOrder = (words) => [...words].filter(([word, is]) => word && is).sort(([a], [b]) => (a < b ? -1 : 1));
const reader = (bytes) => new WordGraph(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));

/** `word`, `first-`, `-last`, `!not`, `~rude` and `~rude*` from the lists written by hand. */
async function byHand(name) {
  const all = (await readFile(`scripts/words/${name}.txt`, 'utf8')).split('\n').filter((line) => !line.startsWith('#')).join(' ').split(/\s+/).filter(Boolean);
  const marked = (sign) => all.filter((word) => word.startsWith(sign)).map((word) => word.slice(1));
  const rude = new Set(marked('~'));
  const begins = [...rude].filter((word) => word.endsWith('*')).map((word) => word.slice(0, -1));
  return {
    words: all.filter((word) => !/^[!~-]|-$/.test(word)), first: all.filter((word) => /-$/.test(word)).map((word) => word.slice(0, -1)), last: marked('-'), not: marked('!'),
    isRude: (word) => rude.has(word.toLowerCase()) || begins.some((start) => word.toLowerCase().startsWith(start)),
  };
}
const LETTERS = 'abcdefghijklmnopqrstuvwxyzåäöé';
/** Everything that is one slip of the hand away. */
function* slips(word) {
  for (let i = 0; i <= word.length; i++) {
    const [before, after] = [word.slice(0, i), word.slice(i)];
    if (after) yield before + after.slice(1);
    if (after.length > 1 && after[0] !== after[1]) yield before + after[1] + after[0] + after.slice(2);
    for (const letter of LETTERS) {
      yield before + letter + after;
      if (after && letter !== after[0]) yield before + letter + after.slice(1);
    }
  }
}

// ---------------------------------------------------------------- British English

/** SCOWL sorts words by how common they are, from 10 to 95. */
async function british() {
  const archive = await fetched(SCOWL);
  const folder = join(FROM, 'scowl-2020.12.07', 'final');
  if (!existsSync(folder)) spawnSync('tar', ['xzf', archive, '-C', FROM], { stdio: 'inherit' });
  const lists = readdirSync(folder).map((file) => ({ file, ...(/^(?<where>.+?)-(?<kind>.+)\.(?<size>\d+)$/.exec(file)?.groups ?? {}) }));
  // Whoever has something can say so with an 's, which is taken care of in the program.
  const read = (file) => readFileSync(join(folder, file), 'latin1').split('\n').filter((word) => word && !/'s$/.test(word));
  const rude = new Set(['offensive.1', 'offensive.2', 'profane.1', 'profane.3'].flatMap((file) => readFileSync(join(folder, '../misc', file), 'latin1').split('\n')));
  const { words: more, not, isRude } = await byHand('en');
  const how = { 10: 7, 20: 6, 35: 5, 40: 4, 50: 3, 55: 2, 60: 1, 70: 0, 80: 0 };
  const words = new Map();
  const near = (word, least) => {
    for (const other of slips(word)) if ((words.get(other) ?? 0) >= (WORD | least)) return true;
    return false;
  };
  const american = new Set(lists.filter(({ where, kind, size }) => where === 'american' && kind === 'words' && size <= 70).flatMap(({ file }) => read(file)));
  for (const { file, where, kind, size } of lists.sort((a, b) => a.size - b.size)) {
    if (!/^(english|british|british_z|british_variant_[12]|special)$/.test(where) || kind === 'roman-numerals') continue;
    const variant = /variant/.test(where); // Such as mown, sawn and misspelt, which dictionaries have as the second or third way.
    if (size > ({ abbreviations: 60, words: 80 }[kind] ?? 70) || (variant && size > 60)) continue;
    for (const word of read(file)) {
      // Rare words are more often a slip than what somebody meant.
      if ((/2$/.test(where) && american.has(word)) || (size >= 70 && near(word, size > 70 ? 3 : 5))) continue;
      words.set(word, Math.max(words.get(word) ?? 0, WORD | (where === 'special' ? 2 : /2$/.test(where) || (variant && size > 50) ? 1 : how[size])));
    }
  }
  for (const word of more) words.set(word, Math.max(words.get(word) ?? 0, WORD | 3));
  for (const word of not) words.delete(word);
  for (const [word, is] of words) if (rude.has(word) || isRude(word)) words.set(word, is | ASIDE);
  // Spelt like this in America. They are wrong here, even if there is a word like it in another language.
  const seen = new Set();
  for (const { file, where, kind, size } of lists) if (/^american(_variant_1)?$/.test(where) && kind === 'words' && size <= 70) for (const word of read(file)) if (!words.has(word)) seen.add(word);
  for (const word of [...seen, ...not]) words.set(word, ASIDE);
  return words;
}

// ---------------------------------------------------------------- Swedish

/** SALDO has every form of 130,000 words, and what they look like in compounds. */
async function saldo() {
  const words = new Map();
  const is = (word, what) => words.set(word, (words.get(word) ?? 0) | what);
  let [inside, kind, word] = [false, '', ''];
  for await (const line of createInterface({ input: createReadStream(await fetched(SALDO), 'utf8') })) {
    if (line.includes('<LexicalEntry>') || line.includes('<WordForm>')) inside = line.includes('<WordForm>');
    const [, name, value] = /att="(writtenForm|partOfSpeech|msd)" val="([^"]*)"/.exec(line) ?? [];
    if (!inside) {
      if (name === 'partOfSpeech') kind = value;
    } else if (name === 'writtenForm') word = value.replace(/&amp;/g, '&').replace(/&apos;/g, "'");
    else if (name === 'msd' && value !== 'sms') {
      const compound = { ci: FIRST, cm: MIDDLE, c: FIRST | MIDDLE }[value];
      if (compound) is(word.replace(/-$/, ''), compound);
      // Something that is several words, such as `i morse`, is written as several words.
      else if (/\s/.test(word)) word.split(/\s+/).forEach((part) => is(part, WORD));
      else is(word, WORD | (!/\d-[2-9]$/.test(value) && (/^(nn|av|nl|pm)$/.test(kind) || (kind === 'vb' && value.includes('part'))) ? LAST : 0));
    }
  }
  return words;
}

/** How often every word is written, small letters and capitals apart, and in how many of the collections. */
async function counted() {
  const all = new Map();
  let total = 0;
  const kept = join(FROM, 'counts.tsv'); // Adding up takes a minute.
  if (existsSync(kept)) for (const line of (await readFile(kept, 'utf8')).split('\n')) {
    const [key, count, places] = line.split('\t');
    if (key) all.set(key, { count: Number(count), places: Number(places) });
    else total = Number(count);
  }
  else for (const url of COUNTS) {
    const file = await fetched(url);
    const here = new Map();
    for await (const line of createInterface({ input: spawn('unzip', ['-p', file]).stdout })) {
      const columns = line.split('\t');
      const count = Number(columns[file.includes('svt') ? 7 : 4]);
      if (!(count > 0) || !/\p{L}/u.test(columns[0])) continue;
      // The names have been marked as names.
      const key = `${columns[1].startsWith('PM') ? '=' : ''}${columns[0]}`;
      here.set(key, (here.get(key) ?? 0) + count);
      total += count;
    }
    for (const [key, count] of here) {
      const sum = all.get(key);
      if (sum) [sum.count, sum.places] = [sum.count + count, sum.places + 1];
      else all.set(key, { count, places: 1 });
    }
  }
  if (!existsSync(kept)) await writeFile(kept, [`\t${total}`, ...[...all].filter(([, { count }]) => count > 1).map(([key, { count, places }]) => `${key}\t${count}\t${places}`)].join('\n'));
  const words = new Map();
  const names = new Map();
  for (const [key, { count, places }] of all) {
    const capital = /^\p{Lu}[^\p{Lu}]*$/u.test(key);
    const [map, word] = key[0] === '=' ? [names, key.slice(1)] : [words, capital ? key.toLowerCase() : key];
    const sum = map.get(word) ?? { small: 0, count: 0, places: 0 };
    map.set(word, { small: sum.small + (capital ? 0 : count), count: sum.count + count, places: Math.max(sum.places, places) });
  }
  return { words, names, total };
}

/** In how many compounds a word of one, two, three or four letters has to be seen, first and last. */
const LEAST = [[], [Infinity, Infinity], [25, Infinity], [6, 10], [1, 2], [0, 0]];

/** The forms of a word that ends like this. */
function bent(word) {
  const forms = (...endings) => endings.map((ending) => word + ending);
  if (/(ig|isk|ad|ögd|bent|filig|sitsig)$/.test(word)) {
    const neuter = /ad$/.test(word) ? `${word.slice(0, -1)}t` : /ögd$/.test(word) ? `${word.slice(0, -1)}t` : /(isk|ig)$/.test(word) ? `${word}t` : word;
    return [...forms('', 'a', 'e', 's', 'as', 'het', 'heten', 'heter'), neuter, ...(/(ig|isk)$/.test(word) ? forms('are', 'ast', 'aste') : [])];
  }
  if (/are$/.test(word)) return forms('', 'n', 'ns', 's', 'na', 'nas').map((form) => form.replace(/arena/, 'arna'));
  if (/ing$/.test(word)) return forms('', 's', 'en', 'ens', 'ar', 'arna', 'arnas', 'ars');
  if (/(inriktad|styrd)$/.test(word)) return forms('', 'a');
  if (word === 'år') return ['år', 'års', 'året', 'årets', 'åren', 'årens'];
  if (word === 'ö') return ['ö', 'ön', 'öns', 'öar', 'öarna', 'öarnas', 'ös'];
  if (word === 'häxa') return ['häxa', 'häxan', 'häxor', 'häxorna'];
  return /(vänlig|driven)$/.test(word) ? forms('', 'a') : forms('', 's');
}

async function swedish(english) {
  const words = await saldo();
  const { words: count, names, total } = await counted();
  const { words: more, first, last, not, isRude } = await byHand('sv');
  const often = (word) => count.get(word)?.count ?? 0;
  const is = (word, what) => words.set(word, (words.get(word) ?? 0) | what);
  const known = (word) => ((words.get(word) ?? 0) & WORD) > 0;
  for (const word of not) words.delete(word);

  // A short word is part of compounds only if people really use it like that.
  const used = { first: new Map(), last: new Map() };
  const once = (map, word) => map.set(word, (map.get(word) ?? 0) + 1);
  for (const [word, { small, count: n, places }] of count) {
    if (n < 3 || places < 2 || small * 2 < n || known(word) || !/^[a-zåäöéü]{5,}$/.test(word)) continue;
    let best = 0;
    for (let i = 2; i < word.length - 1; i++) if ((words.get(word.slice(0, i)) ?? 0) & FIRST && (words.get(word.slice(i)) ?? 0) & LAST && Math.min(i, word.length - i) > Math.min(best, word.length - best)) best = i;
    if (!best) continue;
    once(used.first, word.slice(0, best));
    once(used.last, word.slice(best));
  }
  const NOT_LAST = /^(nen|ien|let|len|tet|era|ism|ren|sen|kan|kar|ret|net|ten|rar|ens|ans|ats|ade|are|het|sel|men|bon|vis|ande|ades|ning|arna|erna|orna)$/;
  for (const [word, what] of words) {
    const n = word.length;
    const [least1, least2] = LEAST[Math.min(n, 5)];
    let now = what;
    if ((used.first.get(word) ?? 0) < least1) now &= ~(FIRST | MIDDLE);
    if ((used.last.get(word) ?? 0) < least2 || NOT_LAST.test(word)) now &= ~LAST;
    words.set(word, now);
  }
  for (const word of first) is(word, FIRST | MIDDLE);
  for (const word of last.flatMap(bent)) is(word, LAST);
  for (const word of more) is(word, WORD);

  // What people write, and SALDO does not have. If there is a word that is almost the same, and
  // much more common, it is a misspelling.
  const graph = reader(await writeGraph(join(FROM, 'sv.words'), graphOf(inOrder(words)), ''));
  /** How common the most common word is that lies one slip away. */
  const rival = new Map();
  for (const [word, { count: n }] of count) if (n >= 12 && known(word)) for (const other of slips(word)) if (often(other) * 3 <= n && (count.has(other) || words.has(other)) && (rival.get(other) ?? 0) < n) rival.set(other, n);
  const outdone = (word, n, times) => (rival.get(word) ?? 0) >= n * times;
  const found = { compounds: 0, words: 0, names: 0 };
  const people = new Map();
  const wrong = new Set(not);
  const fresh = [];
  for (const [word, { small, count: n, places }] of count) {
    if (n < 4 || places < 2 || known(word) || wrong.has(word) || !/^[a-zåäöéèüáàíóøæ]{4,}(-[a-zåäöéü]+)*$/.test(word) || /och(-|$)|^och/.test(word)) continue;
    if (small < 0.3 * n) {
      people.set(word[0].toUpperCase() + word.slice(1), { count: n, places });
      continue;
    }
    if (word.includes('-') && (known(word.replaceAll('-', '')) || graph.joined(word.replaceAll('-', '')))) continue; // Divided at the end of a line.
    const joined = graph.joined(word);
    if ((names.get(word[0].toUpperCase() + word.slice(1))?.count ?? 0) > n) continue;
    if (!joined && (n < 10 || places < 4 || (english.get(word) ?? 0) >= (WORD | 2))) continue;
    if (!outdone(word, n, joined ? 4 : 3)) fresh.push([word, joined]);
  }
  for (const [word, joined] of fresh) {
    is(word, WORD);
    found[joined ? 'compounds' : 'words']++;
  }
  // And what does not occur a single time in a hundred million words is more likely to be a slip.
  let dropped = 0;
  for (const [word, what] of words) {
    if (!(what & WORD) || /\P{Ll}/u.test(word) || word.length < 3) continue;
    if (often(word) || more.includes(word)) continue;
    if (outdone(word, 1, 2500)) {
      words.set(word, what & ~WORD);
      dropped++;
    }
  }

  for (const [name, { count: n, places }] of names) {
    const sum = people.get(name);
    people.set(name, { count: n + (sum?.count ?? 0), places: Math.max(places, sum?.places ?? 0) });
  }
  // Even well-known names are misspelt.
  const slipped = new Set();
  for (const [name, { count: n }] of people) if (n >= 800) for (const other of slips(name)) if ((people.get(other)?.count ?? n) * 100 <= n) slipped.add(other);
  for (const [name, { count: n, places }] of people) {
    if (slipped.has(name) || n < 8 || places < 3 || !/^\p{Lu}[\p{L}'’]*$/u.test(name) || name === name.toUpperCase() || known(name) || known(name.toLowerCase())) continue;
    if (/s$/.test(name) && people.has(name.slice(0, -1))) continue; // Something that belongs to somebody.
    is(name, WORD);
    found.names++;
  }

  const steps = [0.01, 0.1, 0.5, 2, 10, 50, 300]; // Times in a million words.
  for (const [word, what] of words) if (what & WORD) words.set(word, what | steps.filter((step) => ((often(word) + (names.get(word)?.count ?? 0)) / total) * 1e6 >= step).length);
  for (const word of not) words.set(word, ASIDE);
  for (const [word, is] of words) if (is & WORD && isRude(word)) words.set(word, is | ASIDE);
  console.log('Swedish:', found, 'dropped', dropped);
  return words;
}

const en = await british();
const sv = await swedish(en);
const said = (file) => readFileSync(join(FROM, 'scowl-2020.12.07', file), 'latin1').replace(/\r\n/g, '\n').replace(/\s+$/, '');
const line = '-'.repeat(88);
await writeFile(join(TO, 'LICENSE-en.txt'), `en.words, the English word list of Foxy Word

It is made from SCOWL 2020.12.07 by Kevin Atkinson, http://wordlist.aspell.net, and it is a
modified version: only British words have been kept, some words have been added and others
left out, and all of it has a format of its own. scripts/words.mjs in the source of Foxy Word
does it. This is what SCOWL says about its copyright. After that comes the document of the UK
Advanced Cryptics Dictionary, which is part of SCOWL and wants it to be included.

${line}

${said('Copyright')}

${line}

${said('r/ukacd/readme.txt')}
`);
for (const [name, words, about] of [
  ['en', en, 'SCOWL 2020.12.07, http://wordlist.aspell.net, changed'],
  ['sv', sv, 'SALDO and word counts from Språkbanken Text, https://spraakbanken.gu.se, CC BY 4.0, changed'],
]) {
  const list = inOrder(words);
  const bytes = await writeGraph(join(TO, `${name}.words`), graphOf(list), about);
  console.log(`${name}: ${list.filter(([, what]) => what & WORD).length} words, ${(bytes.length / 1e6).toFixed(1)} MB`);
}
