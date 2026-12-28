// The part of Foxy Word that is a program among other programs: windows, files, commands
// and the language model. The window itself is an ordinary web page with no rights at all,
// and asks for everything through the list in shared/api.ts.
import { app, BrowserWindow, clipboard, ClipboardItem, dialog, ipcMain, Menu, nativeTheme, protocol, screen, session, shell, type IpcMainEvent, type IpcMainInvokeEvent, type MenuItemConstructorOptions } from 'electron';
import { readFileSync, writeFileSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { dirname, extname, isAbsolute, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Draft, FileChange, FoxyApi, OpenTexts, Recent, SaveRequest, ShellRequest, StartInfo, TypesetRequest } from '../shared/api';
import { kindFor, newMeta, OPENABLE, type FileKind } from '../shared/document';
import { language, languageOf, setLanguage, t } from '../shared/i18n';
import type { GrepRequest } from '../shared/grep';
import { defaults } from '../shared/options';
import type { Place } from '../shared/place';
import { BODY } from '../shared/rich';
import { writeDocx, writeParts } from '../renderer/formats/docx-write';
import { PICTURES } from '../renderer/formats/pictures';
import { writeRtf } from '../renderer/formats/rtf-write';
import { capsOff } from './caps';
import { configFolder, rcPath, rcSaved, readRc, readWords, settings, watchConfig, writeRc, writeWords } from './config';
import { changeFiles, drafts, FolderWatch, listFolder, look, modified, noteRecent, readDocument, readDraft, recent, remember, removeDraft, saveDocument, writeDraft } from './files';
import { Fox } from './fox';
import { grep } from './grep';
import { cleanUp, typeset } from './latex';
import { closeMemory, forgetWindow, isRefused, keepOpen, keepPlace, movePlaces, openIn, openLastTime, placeOf, refuse } from './memory';
import { buildMenu } from './menu';
import { readPicture } from './pictures';
import { run, scriptFolder, scripts, searchPath, stop } from './shell';

const mac = process.platform === 'darwin';
const here = dirname(fileURLToPath(import.meta.url));
const devUrl = process.env.FOXY_DEV_URL;
const HOME = devUrl ?? 'app://foxy/';

if (process.env.FOXY_DATA) app.setPath('userData', process.env.FOXY_DATA);
app.setName('Foxy Word');

// ---------------------------------------------------------------- the page

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true } }]);
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json', '.mjs': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm',
};
/** Only what came with the program may run, and nothing may be sent anywhere. */
const POLICY = [
  // pdf.js reads some kinds of pictures with WebAssembly, which comes with the program as well.
  "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "worker-src 'self'", "style-src 'self' 'unsafe-inline'", "font-src 'self'", "img-src 'self' blob: data:", "connect-src 'self'",
  "form-action 'none'", "base-uri 'none'", "frame-ancestors 'none'",
].join('; ');
function serve(): void {
  const root = join(here, 'renderer');
  protocol.handle('app', async (request) => {
    const { host, pathname } = new URL(request.url);
    const file = normalize(join(root, decodeURIComponent(pathname === '/' ? '/index.html' : pathname)));
    if (host !== 'foxy' || !file.startsWith(root)) return new Response(null, { status: 403 });
    try {
      return new Response(new Uint8Array(await readFile(file)), { headers: { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-security-policy': POLICY, 'x-content-type-options': 'nosniff' } });
    } catch {
      return new Response(null, { status: 404 });
    }
  });
}

// ---------------------------------------------------------------- windows

interface Open {
  window: BrowserWindow;
  /** What it starts with. */
  files: string[];
  watch: FolderWatch;
  dirty: boolean;
  /** It is still making a file. */
  busy: boolean;
  mayClose: boolean;
  /** The page is there to listen. */
  ready: boolean;
  /** Its texts are there. If the page falls over before that, it begins again without them. */
  begun?: boolean;
}
const windows = new Map<number, Open>();
let quitting = false;

const boundsFile = () => join(app.getPath('userData'), 'window.json');
function lastBounds(): Partial<Electron.Rectangle> {
  try {
    const bounds = JSON.parse(readFileSync(boundsFile(), 'utf8')) as Electron.Rectangle;
    const { workArea } = screen.getDisplayMatching(bounds);
    const visible = bounds.x < workArea.x + workArea.width - 80 && bounds.x + bounds.width > workArea.x + 80 && bounds.y >= workArea.y - 5 && bounds.y < workArea.y + workArea.height - 60;
    return visible ? bounds : { width: bounds.width, height: bounds.height };
  } catch {
    return {};
  }
}

/** `again`: what was open in a window the last time. */
function createWindow(files: string[] = [], again?: OpenTexts): BrowserWindow {
  const wanted = settings();
  const others = windows.size;
  const dark = wanted.theme === 'ember' || wanted.theme === 'slate' || (wanted.theme === 'auto' && nativeTheme.shouldUseDarkColors);
  const last = lastBounds();
  const room = screen.getPrimaryDisplay().workAreaSize;
  const window = new BrowserWindow({
    width: Math.min(1240, room.width), height: Math.min(840, room.height), ...last, ...(others && last.x !== undefined ? { x: last.x + 24 * others, y: last.y! + 24 * others } : {}),
    minWidth: 480, minHeight: 360, show: false, title: 'Foxy Word', autoHideMenuBar: true,
    backgroundColor: wanted.theme === 'slate' ? '#353a45' : dark ? '#35302a' : '#fffff0',
    icon: process.platform === 'linux' ? join(here, 'icon.png') : undefined,
    // On a Mac, `fullscreen: false` would mean that the window may never fill the screen.
    ...(mac ? { titleBarStyle: 'hidden' as const, trafficLightPosition: { x: 12, y: 8 } } : { fullscreen: wanted.fullscreen }),
    webPreferences: { preload: join(here, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, additionalArguments: [`--foxy-home=${app.getPath('home')}`] },
  });
  const { id } = window.webContents;
  const open: Open = { window, files, dirty: false, busy: false, mayClose: false, ready: false, watch: new FolderWatch((folder) => send(window, 'tree', folder)) };
  windows.set(id, open);
  if (again) keepOpen(id, again, false);

  window.once('ready-to-show', () => {
    window.show();
    if (mac && wanted.fullscreen) window.setFullScreen(true);
  });
  // The page leaves room for the buttons that a Mac puts on a window, but not in full screen.
  const full = () => send(window, 'fullscreen', window.isFullScreen());
  for (const event of ['enter-full-screen', 'leave-full-screen', 'resize', 'focus'] as const) window.on(event as 'resize', full);
  const keepBounds = () => {
    if (!window.isFullScreen() && !window.isMinimized()) try {
      writeFileSync(boundsFile(), JSON.stringify(window.getNormalBounds()));
    } catch {
      // Then it opens in the middle of the screen next time.
    }
  };
  window.on('close', (event) => {
    keepBounds();
    if (open.mayClose || !(open.dirty || open.busy)) return;
    event.preventDefault();
    send(window, 'close');
  });
  window.on('closed', () => {
    open.watch.set([]);
    windows.delete(id);
    // What was in the last one comes back the next time. The others have been closed for good.
    if (windows.size && !quitting) forgetWindow(id);
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    openLink(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(HOME)) event.preventDefault();
  });
  // Over the text, the page asks for it instead, since it knows how the words are spelt.
  window.webContents.on('context-menu', (_event, { selectionText }) => contextMenu(window, { selected: !!selectionText }));
  window.webContents.on('did-start-loading', () => (open.ready = false));
  // If the page falls over, the drafts are still there. Start it again.
  window.webContents.on('render-process-gone', (_event, { reason }) => reason !== 'clean-exit' && !window.isDestroyed() && window.webContents.reload());
  void window.loadURL(devUrl ?? 'app://foxy/index.html');
  return window;
}

const send = (window: BrowserWindow, event: string, ...values: unknown[]): void => {
  if (!window.isDestroyed()) window.webContents.send(`foxy:${event}`, ...values);
};
const toAll = (event: string, ...values: unknown[]): void => windows.forEach(({ window }) => send(window, event, ...values));
const front = (): BrowserWindow | undefined => BrowserWindow.getFocusedWindow() ?? [...windows.values()].at(-1)?.window;
const openLink = (url: string): void => {
  if (/^(https?|mailto|dict):/i.test(url)) void shell.openExternal(url).catch(() => {}); // There may be nothing here that opens it.
};

function contextMenu(window: BrowserWindow, { selected, wrong, word }: Parameters<FoxyApi['contextMenu']>[0]): void {
  const items: MenuItemConstructorOptions[] = [];
  const act = (id: string) => () => send(window, 'command', id);
  if (wrong) {
    items.push(...wrong.suggestions.map((label, i) => ({ label, click: act(`correct-${i + 1}`) })));
    if (!wrong.suggestions.length) items.push({ label: t('spell.none'), enabled: false });
    items.push({ type: 'separator' }, { label: t('dialog.addWord', { word: wrong.word }), click: act('learn') }, { type: 'separator' });
  }
  if (word) items.push({ label: t('dialog.lookUp', { word: word.length > 30 ? `${word.slice(0, 28)}…` : word }), click: act('look-up-there') }, { type: 'separator' });
  // A Mac lets a program read the clipboard without asking when it is one of the computer's own commands that wants it.
  const own = (role: 'cut' | 'copy' | 'paste' | 'pasteAndMatchStyle', label: string): MenuItemConstructorOptions => (mac ? { label, role } : { label, click: () => window.webContents[role]() });
  if (selected) items.push(own('cut', t('bar.cut')), own('copy', t('bar.copy')));
  items.push(own('paste', t('bar.paste')), own('pasteAndMatchStyle', t('bar.pastePlain')));
  if (selected) items.push({ type: 'separator' }, { label: t('menu.items.bold'), click: act('bold') }, { label: t('menu.items.italic'), click: act('italic') }, { label: t('bar.script'), click: act('scripts') });
  Menu.buildFromTemplate(items).popup({ window });
}

// ---------------------------------------------------------------- the clipboard

/** Whatever is read has to wait for what was written just before. */
let writing: Promise<unknown> = Promise.resolve();
/** The last time it was read, somebody had to say yes to it first, or it had to come from a telephone. */
let slow = false;
/** How the programs that keep passwords say that something is not to be collected. */
const SECRET = ['org.nspasteboard.ConcealedType', 'x-kde-passwordManagerHint', 'ExcludeClipboardContentFromMonitorProcessing'];
const NOTHING: { text: string; html: string; picture?: Uint8Array; id?: string } = { text: '', html: '' };
/** Beside a picture that comes from here. */
const OURS = 'electron application/osclipboard;format="se.claesmagnusberg.foxy-word"';
const within = <T>(ms: number, work: Promise<T>, otherwise: T): Promise<T> => Promise.race([work, new Promise<T>((done) => setTimeout(done, ms, otherwise))]);
const holds = (type: string): Promise<boolean> => clipboard.has(type).catch(() => false);

/** `idly`: nobody has asked to paste anything yet. */
async function onClipboard(idly: boolean): Promise<typeof NOTHING> {
  await within(500, writing, undefined);
  if (idly && (slow || (await Promise.all(SECRET.map((name) => holds(`electron application/osclipboard;format="${name}"`)))).includes(true))) return NOTHING;
  const began = performance.now();
  const text = await clipboard.readText().catch(() => '');
  // Programs that copy text often put a picture of it there as well. One by itself is fetched when somebody pastes it.
  const drawn = !text.trim() && (await holds('image/png'));
  if (drawn && idly) return NOTHING;
  const items = drawn || (await holds('text/html')) ? await clipboard.read().catch(() => []) : [];
  const get = async (type: string) => (await items.find(({ types }) => types.includes(type))?.getType(type).catch(() => undefined)) as Blob | undefined;
  const html = await (await get('text/html'))?.text();
  const picture = drawn ? await (await get('image/png'))?.arrayBuffer().then((data) => new Uint8Array(data)) : undefined;
  const id = picture && (await (await get(OURS))?.text());
  slow ||= performance.now() - began > 600;
  return { text, html: html ?? '', ...(picture && { picture, id }) };
}

// ---------------------------------------------------------------- what the page may ask for

/** Only our own page, in the main frame of one of our own windows. */
function asker(event: IpcMainEvent | IpcMainInvokeEvent): Open {
  const open = windows.get(event.sender.id);
  if (!open || event.senderFrame !== event.sender.mainFrame || !event.senderFrame?.url.startsWith(HOME)) throw new Error('Not allowed');
  return open;
}
const answer = <A extends unknown[], R>(name: string, work: (open: Open, ...args: A) => R | Promise<R>): void =>
  ipcMain.handle(`foxy:${name}`, (event, ...args) => work(asker(event), ...(args as A)));
const obey = <A extends unknown[]>(name: string, work: (open: Open, ...args: A) => void): void =>
  void ipcMain.on(`foxy:${name}`, (event, ...args) => work(asker(event), ...(args as A)));
const path = (value: unknown): string => {
  if (typeof value !== 'string' || !isAbsolute(value) || value.includes('\0')) throw new Error('That is not a path');
  return value;
};

/** Menus and questions in the language that is chosen in foxyrc. */
function speak(): void {
  const wanted = languageOf(settings().language, app.getLocale());
  if (wanted !== language()) fox.letSleep(); // He has read his list in the other language.
  setLanguage(wanted);
  Menu.setApplicationMenu(mac ? buildMenu((id) => front() && send(front()!, 'command', id), () => {}) : null);
}

const fox = new Fox((state) => toAll('fox-state', state), () => settings().preload);
/** So that nobody has to wait for him. If the model has not been fetched, nothing happens. */
const wakeFox = (): void => {
  if (settings().preload) void fox.state(settings().model);
};
const emptyWord = (name: string) => {
  const { docfont, paragraphs } = settings();
  const empty = { text: '', lines: [BODY], spans: [], meta: newMeta(docfont, paragraphs) };
  return kindFor(name) === 'docx' ? writeDocx(empty) : writeRtf(writeParts(empty)).bytes;
};

function listen(): void {
  answer('start', async (open): Promise<StartInfo> => {
    const { window } = open;
    const files = open.files.splice(0); // Only the first time. After that the window decides for itself.
    const again = open.begun === false ? undefined : openIn(window.webContents.id);
    open.begun = false;
    open.ready = true;
    return { system: app.getLocale(), fullscreen: window.isFullScreen(), rc: readRc(), rcPath: rcPath(), words: readWords(), version: app.getVersion(), files, again, recent: await recent(), drafts: await drafts() };
  });

  // Files
  answer('openDialog', async ({ window }) => {
    const { filePaths } = await dialog.showOpenDialog(window, {
      title: t('dialog.open'), buttonLabel: t('dialog.open'), properties: ['openFile'],
      // On a Mac, a file that is not on the list goes grey and cannot be chosen, and nothing says why.
      ...(!mac && { filters: [{ name: t('dialog.documents'), extensions: OPENABLE.map((e) => e.slice(1)) }, { name: t('dialog.allFiles'), extensions: ['*'] }] }),
    });
    return filePaths[0];
  });
  answer('pictureDialog', async ({ window }) => {
    const { filePaths } = await dialog.showOpenDialog(window, { title: t('dialog.picture'), buttonLabel: t('dialog.insert'), properties: ['openFile', 'multiSelections'], filters: [{ name: t('dialog.pictures'), extensions: PICTURES }] });
    return filePaths;
  });
  answer('picture', (_open, file: string) => readPicture(path(file)));
  answer('saveDialog', async ({ window }, name: string, kind: FileKind) => {
    const kinds = [
      { name: 'Markdown', extensions: ['md'] }, { name: t('dialog.word'), extensions: ['docx'] }, { name: t('dialog.oldWord'), extensions: ['doc'] }, { name: 'RTF', extensions: ['rtf'] },
      { name: 'LaTeX', extensions: ['tex'] }, { name: 'PDF', extensions: ['pdf'] },
    ];
    // The first one is what the system adds to a name without an ending.
    const first = kinds.find(({ extensions: [ending] }) => ending === kind) ?? kinds.find(({ extensions: [ending] }) => name.toLowerCase().endsWith(`.${ending}`)) ?? kinds[0];
    const { filePath } = await dialog.showSaveDialog(window, {
      title: t('dialog.save'), buttonLabel: t('dialog.save'), defaultPath: isAbsolute(name) ? name : join(app.getPath('documents'), name),
      filters: kind === 'pdf' ? [first] : [first, ...kinds.filter((each) => each !== first)],
    });
    return filePath || undefined;
  });
  answer('read', async (_open, file: string, aside = false) => {
    const opened = await readDocument(path(file));
    if (opened.path !== rcPath() && !aside) void remember(opened.path);
    return { ...opened, place: placeOf(opened.path) };
  });
  answer('look', (_open, file: string) => look(path(file)));
  answer('modified', (_open, file: string) => modified(path(file)));
  obey('keepPlace', (_open, file: string, { at, near, before }: Place) => keepPlace(path(file), { at: Number(at), near: String(near).slice(0, 100), before: Number(before) }));
  answer('find', (_open, file: string) => readDocument(path(file)).catch(() => undefined));
  answer('save', async (open, request: SaveRequest) => {
    const result = await saveDocument({ ...request, path: path(request.path) });
    if (result.ok && request.path === rcPath()) {
      const text = new TextDecoder().decode(request.bytes);
      rcSaved(text);
      speak();
      wakeFox();
      windows.forEach((other) => other !== open && send(other.window, 'rc', text));
    }
    // A PDF that has been made here is finished. It is the text that somebody comes back to.
    if (result.ok && OPENABLE.includes(extname(request.path).toLowerCase()) && !/\.pdf$/i.test(request.path)) void remember(request.path);
    return result;
  });
  answer('printPdf', async ({ window }) => {
    // The colour behind the page would show in the margins of the paper.
    const behind = window.getBackgroundColor();
    window.setBackgroundColor('#ffffff');
    try {
      return new Uint8Array(await window.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true, generateTaggedPDF: true }));
    } finally {
      window.setBackgroundColor(behind);
    }
  });
  answer('typeset', ({ window }, request: TypesetRequest) => typeset(window.webContents.id, { ...request, source: String(request.source), path: request.path && path(request.path) }));
  answer('recent', () => recent());
  obey('note', (_open, file: string, about: Pick<Recent, 'ending' | 'words'>) => void noteRecent(path(file), about));
  obey('openWindow', () => createWindow());

  // The file panel
  answer('openFolderDialog', async ({ window }) => (await dialog.showOpenDialog(window, { title: t('dialog.chooseFolder'), buttonLabel: t('dialog.choose'), properties: ['openDirectory', 'createDirectory'] })).filePaths[0]);
  answer('list', (_open, folder: string, pictures = false) => listFolder(path(folder), pictures ? PICTURES.map((ending) => `.${ending}`) : OPENABLE));
  answer('change', async (_open, change: FileChange) => {
    path('path' in change ? change.path : change.folder);
    const result = await changeFiles(change, emptyWord);
    if (result.ok && result.path && change.kind === 'rename') movePlaces(change.path, result.path);
    return result;
  });
  obey('watch', (open, folders: string[]) => open.watch.set(folders.map(path)));

  // The window
  obey('describe', (open, state: Parameters<FoxyApi['describe']>[0]) => {
    open.dirty = state.dirty;
    open.busy = !!state.busy;
    if (open.window.isDestroyed()) return;
    if (state.open) {
      open.begun = true;
      const { id } = open.window.webContents;
      const current = ({ texts, current }: OpenTexts) => texts[current]?.path;
      const [before, now] = [openIn(id), current(state.open)];
      // The first page has the one that somebody was in last at the top.
      if (now && now !== rcPath() && !(before && current(before) === now)) void remember(now);
      keepOpen(id, state.open);
    }
    open.window.setTitle(state.title);
    if (mac) {
      open.window.setRepresentedFilename(state.path ?? '');
      open.window.setDocumentEdited(state.dirty);
    }
  });
  obey('frame', ({ window }, _visible: boolean, colours: { paper: string }) => /^#[0-9a-f]{6}$/i.test(colours.paper) && window.setBackgroundColor(colours.paper));
  obey('fullScreen', ({ window }, on?: boolean) => window.setFullScreen(on ?? !window.isFullScreen()));
  obey('closeWindow', (open) => {
    open.mayClose = true;
    open.window.close();
    if (quitting) app.quit();
  });
  obey('stay', () => (quitting = false));
  answer('askToSave', async ({ window }, title: string) => {
    const { response } = await dialog.showMessageBox(window, { type: 'none', message: t('dialog.wantToSave', { name: title }), detail: t('dialog.otherwiseLost'), buttons: [t('dialog.save'), t('dialog.dontSave'), t('dialog.cancel')], defaultId: 0, cancelId: 2 });
    if (response === 2) quitting = false;
    return (['save', 'discard', 'cancel'] as const)[response];
  });
  answer('confirm', async ({ window }, message: string, detail: string, yes: string, no: string) => (await dialog.showMessageBox(window, { type: 'none', message, detail, buttons: [yes, no], defaultId: 1, cancelId: 1 })).response === 0);

  // Settings and drafts
  answer('writeRc', async (open, text: string) => {
    await writeRc(String(text));
    speak();
    wakeFox();
    windows.forEach((other) => other !== open && send(other.window, 'rc', text));
  });
  answer('writeWords', async (open, text: string) => {
    await writeWords(String(text));
    windows.forEach((other) => other !== open && send(other.window, 'words', text));
  });
  answer('writeDraft', (_open, draft: Draft) => writeDraft(draft));
  answer('readDraft', (_open, id: string) => readDraft(id));
  answer('removeDraft', (_open, id: string) => removeDraft(id));

  // Commands
  answer('grep', (_open, request: GrepRequest) => grep({
    folder: path(request.folder), pattern: String(request.pattern), capitals: request.capitals, flags: request.flags.map(String).filter((flag) => /^-[FPSUiswx]+$/.test(flag)), globs: request.globs.map(String),
    unsaved: request.unsaved.map((each) => ({ path: path(each.path), text: String(each.text) })),
  }));
  answer('run', ({ window }, request: ShellRequest) => run(`${window.webContents.id}:${request.id}`, request));
  obey('stop', ({ window }, id: number) => stop(`${window.webContents.id}:${id}`));
  answer('scripts', () => scripts());
  obey('openScriptFolder', () => void scripts().then(() => shell.openPath(scriptFolder())));

  // The window stands still until it gets an answer, so it always has to get one. On a Mac somebody may have to think about it first.
  ipcMain.on('foxy:readClipboard', (event) => {
    const say = (it: typeof NOTHING) => void (event.returnValue = it);
    try {
      asker(event);
      within(mac ? 60_000 : 3000, onClipboard(false), NOTHING).then(say, () => say(NOTHING));
    } catch {
      say(NOTHING);
    }
  });
  answer('glanceAtClipboard', () => onClipboard(true));
  answer('writeClipboard', (_open, { text, html, picture, id }: Parameters<FoxyApi['writeClipboard']>[0]) => {
    const drawn = picture && new Blob([picture as Uint8Array<ArrayBuffer>], { type: 'image/png' });
    const write = (what: ConstructorParameters<typeof ClipboardItem>[0]) => clipboard.write([new ClipboardItem(what)]);
    const done = writing.then(() => (drawn ? write({ 'image/png': drawn, [OURS]: String(id) }).catch(() => write({ 'image/png': drawn })) : write({ 'text/plain': text, ...(html ? { 'text/html': html } : {}) })))
      .catch(() => clipboard.writeText(text)).then(() => true, () => false);
    writing = done;
    return done;
  });
  obey('openLink', (_open, url: string) => openLink(url));
  obey('capsOff', () => capsOff());
  obey('contextMenu', ({ window }, { selected, wrong, word }: Parameters<FoxyApi['contextMenu']>[0]) =>
    contextMenu(window, { selected: !!selected, wrong: wrong && { word: String(wrong.word), suggestions: wrong.suggestions.slice(0, 9).map(String) }, word: word && String(word) }));

  // The fox
  answer('foxState', (_open, model: string) => fox.state(String(model)));
  obey('foxFetch', (_open, model: string) => void fox.fetch(String(model)));
  obey('foxCancel', () => fox.cancel());
  answer('foxForget', (_open, model: string) => fox.forget(String(model)));
  answer('proofread', (_open, model: string, tongue: string, sentence: string) => fox.proofread(String(model), tongue === 'sv' ? 'sv' : 'en', String(sentence)));
  answer('weigh', (_open, model: string, tongue: string, sentence: string, versions: string[]) => fox.weigh(String(model), tongue === 'sv' ? 'sv' : 'en', String(sentence), versions.map(String)));
  answer('isRefused', (_open, change: string) => isRefused(String(change)));
  obey('refuse', (_open, change: string) => refuse(String(change)));
  obey('foxAsk', ({ window }, model: string, id: number, question: string) => void fox.ask(String(model), Number(id), question).then((reply) => send(window, 'fox-answer', reply)));
}

// ---------------------------------------------------------------- start and stop

const filesIn = (args: string[], from: string): string[] =>
  args.slice(app.isPackaged ? 1 : 2).filter((arg) => arg && !arg.startsWith('-') && (app.isPackaged || /\.\w+$/.test(arg))).map((name) => resolve(from, name));
/** They go to the window in front, beside what is open there. */
const show = (files: string[]): void => {
  const open = windows.get(front()?.webContents.id ?? -1);
  if (!open) return void createWindow(files);
  if (open.ready) for (const file of files) send(open.window, 'open', file);
  else open.files.push(...files);
  if (open.window.isMinimized()) open.window.restore();
  open.window.show();
};

/** Finder may send the first files long before there is a window to show them in. */
let waiting: string[] | undefined = [];
app.on('open-file', (event, file) => {
  event.preventDefault();
  if (waiting) waiting.push(file);
  else show([file]);
});

if (!process.env.FOXY_DATA && !app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (_event, args, from) => {
    const files = filesIn(args, from);
    if (files.length) show(files);
    else createWindow();
  });
  void app.whenReady().then(async () => {
    session.defaultSession.setSpellCheckerEnabled(false); // The program has word lists of its own, and fetches none.
    // The page needs none of the things that a web page can ask for, except the list of typefaces.
    session.defaultSession.setPermissionRequestHandler((_contents, permission, allow) => allow((permission as string) === 'local-fonts'));
    session.defaultSession.setPermissionCheckHandler((_contents, permission) => (permission as string) === 'local-fonts');
    if (!devUrl) serve();
    listen();
    await mkdir(configFolder(), { recursive: true }).catch(() => {});
    setLanguage(languageOf(defaults().language, app.getLocale())); // foxyrc is written in it, the first time.
    speak();
    watchConfig({
      rc: (text) => {
        speak();
        wakeFox();
        toAll('rc', text);
      },
      words: (text) => toAll('words', text),
    });
    const files = waiting?.length ? waiting : filesIn(process.argv, process.cwd());
    waiting = undefined;
    const last = settings().resume ? openLastTime() : [];
    for (const again of last.slice(0, -1)) createWindow([], again);
    createWindow(files, last.at(-1)).once('ready-to-show', () => setTimeout(wakeFox, 1000)); // The window first.
    void searchPath(); // Takes a moment, and is wanted the first time a command runs.
    app.on('activate', () => windows.size || createWindow());
  });
  app.on('before-quit', () => (quitting = true));
  // `:q` in the last window means that you are done.
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => {
    closeMemory();
    fox.letSleep();
    cleanUp();
  });
}

