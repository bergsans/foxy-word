// A computer made of nothing, so that the window can be worked on in an ordinary browser.
import type { Draft, FoxyApi, FoxState, OpenedFile, Script, TreeEntry } from '../shared/api';
import { answerWithoutModel } from '../shared/fox-brain';
import { STARTER_RC } from '../shared/foxyrc';
import { formatOf } from './document';

const encode = (text: string) => new TextEncoder().encode(text);

export function pretend(): void {
  const query = new URLSearchParams(location.search);
  const home = '/Users/robin/Texter';
  const files = new Map<string, { bytes: Uint8Array; modified: number }>();
  const folders = new Set([home, `${home}/Romanen`, `${home}/Romanen/Kapitel`, `${home}/Brev`]);
  const put = (path: string, text: string) => files.set(path, { bytes: encode(text), modified: 1 });
  put(`${home}/Romanen/Kapitel/01-tangenten.md`, `# Räven och tangenten

Någon hade stulit Esc-tangenten. *Igen.* Det satt ett litet mörkt hål uppe i vänstra hörnet, och ur hålet kom en svag doft av piptobak.

”Det var inte jag”, sade räven, innan någon hade frågat.

Han satt på fönsterbrädan med svansen om tassarna och en hatt som var ett nummer för liten. Den hade han köpt på en auktion, berättade han, av en ekorre som **påstod** sig vara adlig.

## Vad räven visste

- att man alltid kan ångra sig med \`u\`
- att en mening är ett objekt, och ett stycke likaså
- att Caps Lock aldrig har gjort någon glad

> Den som skriver långsamt hinner tänka. Den som skriver fort hinner ändra sig.

Klockan slog fyra. Regnet hade börjat igen, men lampan på skrivbordet var tänd, och det fanns fortfarande bläck kvar i flaskan.
`);
  put(`${home}/Romanen/Kapitel/02-regnet.md`, '# Regnet\n\nDet regnade i tre dagar.\n');
  put(`${home}/Romanen/synopsis.md`, '# Synopsis\n');
  put(`${home}/Romanen/tidslinje.md`, '# Tidslinje\n');
  put(`${home}/Brev/memoarer.md`, '# Mina memoarer\n');
  put(`${home}/anteckningar.md`, '# Anteckningar\n\n1. Köp te\n2. Skriv klart\n');
  const rcPath = '/Users/robin/.config/foxy-word/foxyrc';
  put(rcPath, STARTER_RC + (query.get('rc') ?? '').split(',').filter(Boolean).map((line) => `set ${line}\n`).join(''));
  const above = (path: string) => path.replace(/\/[^/]+$/, '') || undefined;
  const drafts = new Map<string, Draft>();
  const listeners = new Map<string, ((value: never) => void)[]>();
  const emit = (event: string, value: unknown) => listeners.get(event)?.forEach((listener) => listener(value as never));
  const read = async (path: string): Promise<OpenedFile> => {
    const file = files.get(path);
    if (!file) throw new Error(`Filen finns inte: ${path}`);
    return { path, name: path.split('/').pop()!, format: formatOf(path), ...file, writable: true };
  };
  const list = async (folder: string): Promise<TreeEntry[]> => {
    const inside = (path: string) => above(path) === folder;
    const entry = (path: string, isFolder: boolean) => ({ path, name: path.split('/').pop()!, folder: isFolder });
    return [...[...folders].filter(inside).sort().map((path) => entry(path, true)), ...[...files.keys()].filter(inside).sort().map((path) => entry(path, false))];
  };
  let brain: FoxState = { state: (query.get('fox') as 'absent') ?? 'absent', model: 'gemma-4-e2b', size: 3_349_516_256 };
  const scripts: Script[] = [
    { file: 'sortera.sh', title: 'Sortera raderna', about: 'I bokstavsordning' },
    { file: 'rubriker.sh', title: 'Bara rubrikerna', about: 'Gör en disposition av texten' },
  ];
  const api: FoxyApi = {
    platform: 'mac',
    async start() {
      const open = query.get('open');
      return {
        rc: new TextDecoder().decode(files.get(rcPath)!.bytes), rcPath, version: '0.1.0', file: open ? await read(`${home}/${open}`) : undefined,
        recent: query.has('empty') ? [] : [
          { path: `${home}/Romanen/Kapitel/01-tangenten.md`, name: '01-tangenten.md', opened: 1, ending: 'Regnet hade börjat igen, men lampan på skrivbordet var tänd, och det fanns fortfarande bläck kvar i flaskan.', shape: [3, 31, 10, 33, 3, 10, 10, 9, 14, 29], words: 134 },
          { path: `${home}/Brev/memoarer.md`, name: 'rävens-memoarer.docx', opened: 1, ending: 'Och det var allt jag tänkte säga om hatten.', shape: [2, 44, 61, 12, 38, 70, 22, 5, 81, 47, 30, 64, 18, 9], words: 2503 },
          { path: `${home}/anteckningar.md`, name: 'anteckningar.md', opened: 1, ending: 'Köp te. Skriv klart.', shape: [1, 2, 3, 2, 6, 2, 2], words: 18 },
        ],
        drafts: [...drafts.values()],
      };
    },
    openDialog: async () => `${home}/anteckningar.md`,
    saveDialog: async (name) => `${home}/${name.split('/').pop()}`,
    read,
    async save({ path, bytes, mustBeNew }) {
      if (mustBeNew && files.has(path)) return { ok: false, reason: 'exists', message: 'Filen finns redan' };
      files.set(path, { bytes, modified: Date.now() });
      emit('tree', above(path));
      return { ok: true, modified: files.get(path)!.modified };
    },
    exportPdf: async () => ({ ok: true, modified: 1 }),
    openWindow: () => window.open(location.href),
    recent: async () => [{ path: `${home}/anteckningar.md`, name: 'anteckningar.md', opened: 1 }],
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
    resolve: (name, from) => (name.startsWith('/') ? name : `${from ? above(from) : home}/${name}`),
    describe: () => {},
    frame: () => {},
    fullScreen: () => {},
    closeWindow: () => emit('command', 'new'),
    askToSave: async () => 'discard',
    confirm: async () => true,
    writeRc: async (text) => void put(rcPath, text),
    writeDraft: async (draft) => void drafts.set(draft.id, draft),
    readDraft: async (id) => drafts.get(id),
    removeDraft: async (id) => void drafts.delete(id),
    async run({ command, script, input = '' }) {
      const lines = input.replace(/\n$/, '').split('\n');
      if (script === 'sortera.sh' || command === 'sort') return { code: 0, stdout: `${lines.sort((a, b) => a.localeCompare(b, 'sv')).join('\n')}\n`, stderr: '' };
      if (command.startsWith('wc')) return { code: 0, stdout: `${lines.length} ${input.split(/\s+/).filter(Boolean).length} ${input.length}\n`, stderr: '' };
      return { code: 127, stdout: '', stderr: `${command}: command not found\n` };
    },
    stop: () => {},
    scripts: async () => scripts,
    openScriptFolder: () => {},
    readClipboard: async () => ({ text: '', html: '' }),
    writeClipboard: ({ text }) => void navigator.clipboard?.writeText(text).catch(() => {}),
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
    foxAsk: (_model, id, question) => setTimeout(() => emit('fox-answer', { id, raw: JSON.stringify({ about: 'foxy-word', ids: answerWithoutModel(question).entries.map((entry) => entry.id) }) }), 900),
    capsOff: () => {},
    spelling: () => {},
    on(event: string, listener: (value: never) => void) {
      listeners.set(event, [...(listeners.get(event) ?? []), listener]);
      return () => listeners.set(event, (listeners.get(event) ?? []).filter((other) => other !== listener));
    },
  };
  window.foxy = api;
}
