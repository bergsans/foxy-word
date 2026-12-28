// A computer made of nothing, so that the window can be worked on in an ordinary browser.
import type { Draft, FoxyApi, FoxState, OpenedFile, Script, TreeEntry } from '../shared/api';
import { answerWithoutModel } from '../shared/fox-brain';
import { starterRc } from '../shared/foxyrc';
import { language, languageOf, setLanguage, t, type Language } from '../shared/i18n';
import { newMeta, OPENABLE } from '../shared/document';
import { above, resolveName } from '../shared/paths';
import type { Hit } from '../shared/grep';
import hat from './assets/the-hat.svg?raw';
import { aboutText } from './document';
import { readDocx } from './formats/docx-read';
import { writeDocx } from './formats/docx-write';
import { fromMarkdown } from './formats/markdown';
import { isPicture } from './formats/pictures';

const encode = (text: string) => new TextEncoder().encode(text);

interface Shelf {
  home: string;
  novel: string;
  chapters: string;
  files: Record<string, string>;
}
const SHELVES: Record<Language, Shelf> = {
  sv: {
    home: 'Texter', novel: 'Romanen', chapters: 'Kapitel',
    files: {
      'Romanen/Kapitel/01-tangenten.md': `# Räven och tangenten

Någon hade stulit Esc-tangenten. *Igen.* Det satt ett litet mörkt hål uppe i vänstra hörnet, och ur hålet kom en svag doft av piptobak.

”Det var inte jag”, sade räven, innan någon hade frågat.

Han satt på fönsterbrädan med svansen om tassarna och en hatt som var ett nummer för liten. Den hade han köpt på en auktion, berättade han, av en ekorre som **påstod** sig vara adlig.

## Vad räven visste

- att man alltid kan ångra sig med \`u\`
- att en mening är ett objekt, och ett stycke likaså
- att Caps Lock aldrig har gjort någon glad

> Den som skriver långsamt hinner tänka. Den som skriver fort hinner ändra sig.

Klockan slog fyra. Regnet hade börjat igen, men lampan på skrivbordet var tänd, och det fanns fortfarande bläck kvar i flaskan.
`,
      'Romanen/Kapitel/02-regnet.md': '# Regnet\n\nDet regnade i tre dagar.\n',
      'Romanen/Kapitel/03-hatten.docx': `# Hatten

Problemet var hatten. Det hade varit hatten ända sedan auktionen.

”Den har krympt”, sade räven. *Hattar krymper inte*, sade ekorren som hade sålt den, och stängde dörren.

Så han bar den lite på sned, som om det hade varit meningen från början. Ingen skrattade. En gammal grävling frågade till och med var man kunde köpa en sådan hatt, och räven, som var **ett ärligt djur** för det mesta, sade att det hade varit den sista.

## Vad som låg i den

1. en biljett till ett tåg som hade slutat gå
2. en halv mening, skriven med blyerts
3. en mycket liten blixt

”Jag trodde att den hade gått över”, sade räven och satte på sig hatten igen.
`, 'Romanen/synopsis.md': '# Synopsis\n', 'Romanen/tidslinje.md': '# Tidslinje\n',
      'anteckningar.md': '# Anteckningar\n\nKöp te. Skriv klart.\n',
    },
  },
  en: {
    home: 'Writing', novel: 'The novel', chapters: 'Chapters',
    files: {
      'The novel/Chapters/01-the-key.md': `# The fox and the key

Someone had stolen the Esc key. *Again.* There was a small dark hole in the top left corner, and out of the hole came a faint smell of pipe tobacco.

“It was not me,” said the fox, before anybody had asked.

He sat on the window sill with his tail around his paws and a hat that was one size too small. He had bought it at an auction, he said, from a squirrel who **claimed** to be of noble birth.

## What the fox knew

- that you can always take it back with \`u\`
- that a sentence is an object, and so is a paragraph
- that Caps Lock never made anybody happy

> Write slowly and you have time to think. Write fast and you have time to change your mind.

The clock struck four. The rain had started again, but the lamp on the desk was lit, and there was still ink in the bottle.
`,
      'The novel/Chapters/02-the-rain.md': '# The rain\n\nIt rained for three days.\n',
      'The novel/Chapters/03-the-hat.docx': `# The hat

The problem was the hat. It had been the hat ever since the auction.

“It has shrunk,” said the fox. *Hats do not shrink,* said the squirrel who had sold it, and closed the door.

So he wore it a little to one side, as if that had been the idea all along. Nobody laughed. An old badger even asked where one could buy such a hat, and the fox, who was **an honest animal** most of the time, said that it had been the last one.

## What was in it

1. a ticket for a train that had stopped running
2. half a sentence, in pencil
3. a very small bolt of lightning

“I thought it had passed,” said the fox, and put the hat back on.
`, 'The novel/synopsis.md': '# Synopsis\n', 'The novel/timeline.md': '# Timeline\n',
      'notes.md': '# Notes\n\nBuy tea. Finish writing.\n',
    },
  },
};

/** All the grammar that this computer knows. */
const MENDED = [['nobody have', 'nobody has'], ['lining were', 'lining was'], ['like that belong', 'like that belongs'], ['På vad sätt', 'På vilket sätt']];

/** In the address: ?lang=en&rc=theme=slate&open=The%20novel/Chapters/01-the-key.md&fox=awake&empty */
export function pretend(): void {
  const query = new URLSearchParams(location.search);
  const system = query.get('lang') ?? 'en';
  setLanguage(languageOf('auto', system));
  const shelf = SHELVES[language()];
  const home = `/Users/robin/${shelf.home}`;
  const blog = `${home}/Here be Seaswines`;
  const files = new Map<string, { bytes: Uint8Array; modified: number }>();
  const folders = new Set([home, `${home}/${shelf.novel}`, `${home}/${shelf.novel}/${shelf.chapters}`, blog]);
  const put = (path: string, text: string) => files.set(path, { bytes: /\.docx$/.test(path) ? writeDocx(fromMarkdown(text, newMeta('EB Garamond', 'indent'))) : encode(text), modified: 1 });
  for (const [name, text] of Object.entries(shelf.files)) put(`${home}/${name}`, text);
  put(`${home}/${shelf.novel}/the-hat.svg`, hat);
  // A chapter in the other language, to have beside this one.
  const [theirs, there] = language() === 'sv' ? [SHELVES.en, 'På engelska'] : [SHELVES.sv, 'In Swedish'];
  folders.add(`${home}/${shelf.novel}/${there}`);
  const [name, chapter] = Object.entries(theirs.files)[2];
  put(`${home}/${shelf.novel}/${there}/${name.split('/').pop()}`, chapter);
  put(`${blog}/an-enchanted-world.md`, '# An enchanted world\n');
  put(`${blog}/hagoromo-chalks-and-vim.md`, '# Hagoromo chalks, Progress & Vim\n');
  put(`${blog}/when-bad-ux-is-good.md`, '# When bad UX is good\n');
  const [first] = Object.keys(shelf.files);
  const notes = Object.keys(shelf.files).at(-1)!;
  const rcPath = '/Users/robin/.config/foxy-word/foxyrc';
  put(rcPath, `${starterRc()}set language=${language()}\n` + (query.get('rc') ?? '').split(',').filter(Boolean).map((line) => `set ${line}\n`).join(''));
  const drafts = new Map<string, Draft>();
  const listeners = new Map<string, ((value: never) => void)[]>();
  const refused = new Set<string>();
  const emit = (event: string, value: unknown) => listeners.get(event)?.forEach((listener) => listener(value as never));
  const read = async (path: string): Promise<OpenedFile> => {
    const file = files.get(path);
    if (!file) throw new Error(t('error.missing', { path }));
    return { path, name: path.split('/').pop()!, ...file, writable: true };
  };
  const list = async (folder: string, pictures = false): Promise<TreeEntry[]> => {
    const inside = (path: string) => above(path) === folder;
    const wanted = (path: string) => inside(path) && (pictures ? isPicture(path) : OPENABLE.some((ending) => path.endsWith(ending)));
    const entry = (path: string, isFolder: boolean) => ({ path, name: path.split('/').pop()!, folder: isFolder });
    return [...[...folders].filter(inside).sort().map((path) => entry(path, true)), ...[...files.keys()].filter(wanted).sort().map((path) => entry(path, false))];
  };
  let brain: FoxState = { state: (query.get('fox') as 'absent') ?? 'absent', model: 'gemma-4-e2b', size: 3_349_516_256 };
  const scripts: Script[] = [
    { file: 'sort.sh', title: t('scripts.examples.sort.title'), about: t('scripts.examples.sort.about') },
    { file: 'outline.sh', title: t('scripts.examples.outline.title'), about: t('scripts.examples.outline.about') },
  ];
  const api: FoxyApi = {
    platform: 'mac',
    async start() {
      const open = query.get('open');
      return {
        system, fullscreen: true, rc: new TextDecoder().decode(files.get(rcPath)!.bytes), rcPath, words: '', version: '0.6.0', files: open ? [`${home}/${open}`] : [],
        recent: query.has('empty') ? [] : [
          { path: `${home}/${first}`, name: first.split('/').pop()!, opened: 1, ...aboutText(shelf.files[first]) },
          { path: `${blog}/hagoromo-chalks-and-vim.md`, name: 'hagoromo-chalks-and-vim.md', opened: 1, ending: 'And even if we were making constant progress, we would have to invent failure – just to do even better.', words: 1007 },
          { path: `${home}/${notes}`, name: notes, opened: 1, ...aboutText(shelf.files[notes]) },
        ],
        drafts: [...drafts.values()],
      };
    },
    async grep({ folder, pattern }) {
      const hits: Hit[] = [];
      for (const [path, { bytes }] of [...files].sort()) {
        if (!path.startsWith(`${folder}/`)) continue;
        const text = /\.docx$/.test(path) ? readDocx(bytes).text : new TextDecoder().decode(bytes);
        for (const [i, line] of text.split('\n').entries()) for (const { index, 0: match } of line.matchAll(new RegExp(pattern, 'gi'))) hits.push({ path, line: i + 1, from: index, before: line.slice(0, index), match, after: line.slice(index + match.length) });
      }
      return { ok: true, hits, more: false };
    },
    openDialog: async () => `${home}/${notes}`,
    pictureDialog: async () => [...files.keys()].filter(isPicture).slice(0, 1),
    picture: read,
    saveDialog: async (name) => `${home}/${name.split('/').pop()}`,
    read,
    find: (path) => read(path).catch(() => undefined),
    modified: async (path) => files.get(path)?.modified,
    look: async (path) => (files.has(path) ? 'file' : folders.has(path) ? 'folder' : undefined),
    keepPlace: () => {},
    async save({ path, bytes, mustBeNew }) {
      if (mustBeNew && files.has(path)) return { ok: false, reason: 'exists', message: t('error.exists') };
      files.set(path, { bytes, modified: Date.now() });
      emit('tree', above(path));
      return { ok: true, modified: files.get(path)!.modified };
    },
    // An empty sheet.
    printPdf: async () => encode('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\ntrailer<</Root 1 0 R>>'),
    typeset: async () => ({ ok: false, reason: 'missing', message: t('pdf.missingMac') }),
    openWindow: () => window.open(location.href),
    recent: async () => [{ path: `${home}/${notes}`, name: notes, opened: 1 }],
    note: () => {},
    openFolderDialog: async () => home,
    list,
    above,
    async change(change) {
      if (change.kind === 'trash') {
        files.delete(change.path);
        return { ok: true };
      }
      const path = 'path' in change ? `${above(change.path)}/${change.name}` : `${change.folder}/${change.name}`;
      if (change.kind === 'new-folder') folders.add(path);
      else if (change.kind === 'new-file') put(path, '');
      else if ('path' in change) {
        files.set(path, files.get(change.path)!);
        files.delete(change.path);
      }
      return { ok: true, path };
    },
    watch: () => {},
    resolve: (name, from) => resolveName(name, '/Users/robin', from ?? `${home}/.`),
    describe: () => {},
    frame: () => {},
    fullScreen: () => {},
    closeWindow: () => emit('command', 'new'),
    stay: () => {},
    askToSave: async () => 'discard',
    confirm: async () => true,
    writeRc: async (text) => void put(rcPath, text),
    writeWords: async () => {},
    writeDraft: async (draft) => void drafts.set(draft.id, draft),
    readDraft: async (id) => drafts.get(id),
    removeDraft: async (id) => void drafts.delete(id),
    async run({ command, script, input = '' }) {
      const lines = input.replace(/\n$/, '').split('\n');
      if (script === 'sort.sh' || command === 'sort') return { code: 0, stdout: `${lines.sort((a, b) => a.localeCompare(b, 'sv')).join('\n')}\n`, stderr: '' };
      if (command.startsWith('wc')) return { code: 0, stdout: `${lines.length} ${input.split(/\s+/).filter(Boolean).length} ${input.length}\n`, stderr: '' };
      return { code: 127, stdout: '', stderr: `${command}: command not found\n` };
    },
    stop: () => {},
    scripts: async () => scripts,
    openScriptFolder: () => {},
    pathOf: () => '',
    readClipboard: () => ({ text: '', html: '' }),
    glanceAtClipboard: async () => ({ text: '', html: '' }),
    writeClipboard: async ({ text }) => (await navigator.clipboard?.writeText(text).then(() => true, () => false)) ?? false,
    openLink: (url) => void window.open(url),
    foxState: async () => brain,
    foxFetch: (model) => {
      let done = 0;
      const total = 3_349_516_256;
      const timer = setInterval(() => {
        done += total / 40;
        brain = done < total ? { state: 'fetching', model, done, total } : { state: 'awake', model };
        if (done >= total) clearInterval(timer);
        emit('fox-state', brain);
      }, 100);
    },
    foxCancel: () => {},
    foxForget: async () => {},
    weigh: async () => undefined,
    refuse: (change) => void refused.add(change),
    isRefused: async (change) => refused.has(change),
    proofread: async (_model, _tongue, sentence) => ({ raw: MENDED.reduce((said, [wrong, right]) => said.replace(wrong, right), sentence) }),
    foxAsk: (_model, id, question) => setTimeout(() => emit('fox-answer', { id, raw: JSON.stringify({ about: 'foxy-word', ids: answerWithoutModel(question).entries.map((entry) => entry.id) }) }), 900),
    capsOff: () => {},
    contextMenu: () => {},
    on(event: string, listener: (value: never) => void) {
      listeners.set(event, [...(listeners.get(event) ?? []), listener]);
      return () => listeners.set(event, (listeners.get(event) ?? []).filter((other) => other !== listener));
    },
  };
  window.foxy = api;
}
