// The window: one document, and everything around it.
import { redo, selectAll, undo } from '@codemirror/commands';
import { Transaction, type Text } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import type { FoxyApi, OpenedFile, StartInfo } from '../shared/api';
import { carryOver } from '../shared/carry';
import { formatOf, isLatex, kindFor, kindOf, newMeta, type DocMeta, type FileKind, type Format } from '../shared/document';
import { parseRc, updateRc, type Rc } from '../shared/foxyrc';
import { language, languageOf, locale, t } from '../shared/i18n';
import { VIM_NEEDS } from '../shared/help';
import { choiceLabel, defaults, findOption, readSet, splitArgs, writeSet, type OptionName, type OptionValue, type Settings } from '../shared/options';
import { cut, isPlain, PAGE_BREAK, type Align, type Rich, type Slice } from '../shared/rich';
import { Beside, laterFrom, originIn, originOf, simpleName, takeText, type Made, type Original, type Taken } from './beside';
import { aboutText, countWords, fileName, isCode, loadDocument, readable, stemOf, suggestName, writeDocument, type Loaded } from './document';
import { insertSlice, selectedSlice } from './editor/clipboard';
import { applySettings, createEditor, type Content } from './editor/editor';
import { margins } from './editor/focus';
import { formatterFor, targetRanges, type BlockStyle, type InlineStyle } from './editor/format';
import { isTex, latexFormatter } from './editor/latex';
import { activeMarks, clearLooks, isRich, metaField, remember, richField, sameRich, setMark, setMeta, setParas, withSlice } from './editor/richtext';
import { allWrong, around, mainTongue, putRight, respell, wordAt } from './editor/spelling';
import {
  applyMappings, applyVimSettings, attachVim, commandLine, enterInsert, fillRegister, leaveInsert, modeOf, pendingKeys, pendingOperator, press, registerText,
  setEngineOption, setUpVim, type VimHost,
} from './editor/vim';
import { fontStack, HOUSE_FONTS, installedFonts } from './fonts';
import { fromHtml, toHtml } from './formats/html';
import { beginningOf, isWhole, newLatex } from './formats/latex';
import { latexToMarkdown } from './formats/latex-read';
import { installCapsLock } from './keys';
import { openPdf, type Pdf } from './pdfjs';
import { Checker } from './spelling';
import { Clips, type Clip } from './ui/clips';
import { h, ICONS } from './ui/dom';
import { Companion, FoxWindow } from './ui/fox';
import { MENU_KEYS, TagLine } from './ui/menu';
import { openModal, picker } from './ui/modal';
import { Output } from './ui/output';
import { scrollBar } from './ui/scroll';
import { settingsWindow } from './ui/settings';
import { StartPage, type Choice } from './ui/start';
import { Rhythm, StatusBar } from './ui/status';
import { Suggestions, type Place } from './ui/suggest';
import { Tree } from './ui/tree';

interface OpenDocument {
  id: string;
  format: Format;
  /** What the file is, or will be. */
  kind: FileKind;
  /** What was in the file but cannot be shown, and would be gone if it were saved. */
  lost: string[];
  /** The PDF that the text was taken from. */
  original?: Original;
  /** When the PDF that belongs to it was last written here. */
  pdf?: number;
  code: boolean;
  path?: string;
  name: string;
  modified?: number;
  crlf: boolean;
  view: EditorView;
  frame: HTMLElement;
  urls: string[];
  /** What the file holds, to tell whether anything has changed since. */
  saved: { text: Text; rich?: Rich; meta?: DocMeta };
  dirty: boolean;
}

const INLINE: InlineStyle[] = ['bold', 'italic', 'underline', 'strike', 'highlight', 'code'];
const BLOCK: BlockStyle[] = ['h1', 'h2', 'h3', 'body', 'quote', 'bullet', 'number'];
const THEMES: Settings['theme'][] = ['acme', 'ember', 'slate', 'auto'];
/** To measure how wide a character is, on average. */
const SAMPLE = 'Det var en gång en räv som skrev så långa meningar att bläcket tog slut mitt i dem, och då fick han börja om från början nästa dag. ';

/** The PDF that is made from a LaTeX file. */
const pdfOf = (path: string): string => `${stemOf(path)}.pdf`;
/** Macs and Windows take `Räv.pdf` and `räv.pdf` for the same file, however the dots are written. */
const sameFile = (a: string, b?: string): boolean => a.normalize('NFC').toLowerCase() === b?.normalize('NFC').toLowerCase();
const sameBytes = (a: Uint8Array, b?: Uint8Array): boolean => a.length === b?.length && a.every((byte, i) => byte === b[i]);

/** Where to go on after the window has been built again. */
interface Again {
  settings?: boolean;
  format?: Choice;
  at?: number;
  draft?: string;
  path?: string;
}
const AGAIN = 'foxy-again';
function takeAgain(): Again | undefined {
  const again = sessionStorage.getItem(AGAIN);
  sessionStorage.removeItem(AGAIN);
  return again ? (JSON.parse(again) as Again) : undefined;
}

export class App {
  private settings: Settings = defaults();
  private rc = '';
  private rcPath = '';
  /** The language of the computer. */
  private system = '';
  private doc: OpenDocument | undefined;
  private words = 0;
  private readonly rhythm = new Rhythm();
  private readonly mac: boolean;

  private readonly root = document.getElementById('app')!;
  private readonly page = h('div.page');
  private readonly scroll = scrollBar();
  private readonly status = new StatusBar((id) => this.act(id));
  private readonly menu = new TagLine((id) => this.act(id), () => ({ format: this.doc?.format, active: this.active() }), () => this.focus());
  private readonly output: Output;
  private readonly companion = new Companion(() => this.act('fox'));
  private readonly start: StartPage;
  private readonly tree: Tree;
  private readonly clips = new Clips({ choose: (clip) => this.useClip(clip), current: () => registerText(), leave: () => this.focus(), paste: () => this.doc && press(this.doc.view, 'p') });
  private readonly fox: FoxWindow;
  private readonly beside: Beside;
  private readonly checker = new Checker(() => this.doc?.view.dispatch({ effects: respell.of(null) }));
  private readonly suggestions = new Suggestions({ choose: (word) => this.putRight(word), learn: () => this.learn('right'), leave: () => this.focus() });

  constructor(private readonly api: FoxyApi) {
    this.mac = api.platform === 'mac';
    this.output = new Output((text) => this.insertAfter(text), (text) => this.api.writeClipboard({ text }), () => this.focus());
    this.start = new StartPage({
      fresh: (format, byMouse) => this.fresh(format, byMouse), open: (path) => void this.open(path), recover: (id) => void this.recover(id),
      forget: (id) => void this.api.removeDraft(id).then(() => this.showStart()), act: (id) => this.act(id),
    });
    this.tree = new Tree({
      api, open: (path) => void this.open(path), current: () => ({ path: this.doc?.path ?? this.doc?.original?.path, dirty: !!this.doc?.dirty }), say: (message) => this.status.say(message),
      leave: () => this.focus(), renamed: (from, to) => this.renamed(from, to),
    });
    this.fox = new FoxWindow({ api, mac: this.mac, format: () => this.doc?.format, model: () => this.settings.model, closed: () => this.focus() });
    this.beside = new Beside({ api, settings: () => this.settings, current: () => this.doc, say: (message, lasting) => this.status.say(message, lasting), leave: () => this.focus(), moved: () => this.doc?.view.requestMeasure() });

    const corner = (id: string, icon: string, key: string, title: string) =>
      h('button.corner-key', { tabIndex: -1, title, 'aria-label': title, onmousedown: (event: Event) => event.preventDefault(), onclick: () => this.act(id) }, h('span', { html: icon }), h('kbd', null, t('keys.Space')), key && h('kbd', null, key));
    this.root.append(
      h('div.strip'),
      this.tree.dom,
      h('div.middle', null, this.menu.dom, h('nav.corner', null, corner('files', ICONS.panel, 'e', t('menu.cornerFiles')), corner('menu', ICONS.menu, '', t('menu.cornerMenu'))), this.page, this.companion.dom, this.output.dom, this.start.dom),
      this.beside.pane.dom,
      this.clips.dom,
      this.status.dom);
    setUpVim(this.vimHost(), MENU_KEYS);
    installCapsLock(this.mac, () => this.settings.capslock === 'escape', () => this.api.capsOff());
    this.listen();
  }

  async begin(info: StartInfo): Promise<void> {
    this.rcPath = info.rcPath;
    this.system = info.system;
    this.checker.words = info.words;
    this.framed(!info.fullscreen);
    this.useRc(info.rc);
    void this.takeClipboard();
    const again = takeAgain();
    if (again) await this.goOn(again, info);
    else if (info.file) await this.receive(info.file);
    else this.start.show(info.recent, info.drafts, info.problem);
    this.describe();
    document.body.classList.add('is-ready');
  }

  /** On a Mac, the buttons of the window are on top of the page. */
  private framed(on: boolean): void {
    document.body.classList.toggle('is-framed', this.mac && on);
  }

  /** Every word is put in place when the window is built, so another language means building it again. */
  private async startOver(settingsOpen = false): Promise<void> {
    const { doc } = this;
    await this.keepDraft();
    const again: Again = { settings: settingsOpen, ...(doc && { format: this.choice(), at: doc.view.state.selection.main.head, ...(doc.dirty ? { draft: doc.id } : { path: doc.path }) }) };
    sessionStorage.setItem(AGAIN, JSON.stringify(again));
    location.reload();
  }
  private async goOn({ settings, format, at = 0, draft, path }: Again, info: StartInfo): Promise<void> {
    if (draft) await this.recover(draft);
    else if (path) await this.open(path);
    else if (format) this.fresh(format);
    else this.start.show(info.recent, info.drafts);
    const view = this.doc?.view;
    view?.dispatch({ selection: { anchor: Math.min(at, view.state.doc.length) }, scrollIntoView: true });
    this.status.say('');
    if (settings) this.act('settings');
  }

  // -------------------------------------------------------------- settings

  private useRc(text: string): void {
    this.rc = text;
    const rc: Rc = parseRc(text);
    this.settings = rc.settings;
    if (languageOf(rc.settings.language, this.system) !== language()) return void this.startOver();
    const bad = applyMappings(rc.mappings, rc.unmappings, rc.engine);
    this.settle();
    const problem = rc.problems[0] ? t('rc.problem', { line: rc.problems[0].line, problem: rc.problems[0].message }) : bad[0] && t('rc.unclear', { what: bad[0] });
    if (problem) this.status.say(problem, true);
  }

  /** Puts the settings to use, everywhere. */
  private settle(): void {
    const { settings } = this;
    const dark = matchMedia('(prefers-color-scheme: dark)').matches;
    const theme = settings.theme === 'auto' ? (dark ? 'ember' : 'acme') : settings.theme;
    document.documentElement.dataset.theme = theme;
    document.body.classList.toggle('no-fox', !settings.fox);
    this.companion.visible = settings.fox && !!this.doc;
    this.status.showClock(settings.clock);
    applyVimSettings(settings);
    if (settings.spell) void this.checker.wake();
    this.measure();
    if (this.doc) applySettings(this.doc.view, settings, this.checker);
    const style = getComputedStyle(document.documentElement);
    this.api.frame(true, { paper: style.getPropertyValue('--tag').trim(), ink: style.getPropertyValue('--ink').trim() });
    this.refresh();
  }

  /** The width of the column follows from the number of characters that should fit. */
  private measure(): void {
    const { settings, doc } = this;
    const rich = doc && isRich(doc.view.state);
    const font = rich ? doc.view.state.field(metaField).font : doc?.code ? 'Go Mono' : settings.mdfont;
    const pen = document.createElement('canvas').getContext('2d')!;
    pen.font = `${settings.fontsize}px ${fontStack(font)}`;
    const width = pen.measureText(SAMPLE).width / SAMPLE.length;
    const { style } = this.page;
    style.setProperty('--text-size', `${settings.fontsize}px`);
    style.setProperty('--leading', String(settings.lineheight));
    style.setProperty('--column', `${Math.round(width * settings.linewidth)}px`);
    style.setProperty('--font', fontStack(font));
    doc?.view.requestMeasure();
  }

  /** From the menu, the dialog and the zoom keys: changed now, and remembered in foxyrc. */
  private change(name: OptionName, value: OptionValue): void {
    (this.settings as unknown as Record<string, OptionValue>)[name] = value;
    this.rc = updateRc(this.rc, name, value);
    const written = this.api.writeRc(this.rc);
    if (name === 'language' && languageOf(this.settings.language, this.system) !== language()) return void written.then(() => this.startOver(!!openModal()));
    this.settle();
    if (name === 'fullscreen') this.api.fullScreen(value as boolean);
  }

  /** From the command line: changed until the program closes, as in Vim. */
  private set(args: string): void {
    if (!args) return this.act('settings');
    for (const arg of splitArgs(args)) {
      const result = readSet(arg, this.settings);
      if (result.kind === 'error') return this.status.say(result.message);
      if (result.kind === 'show') this.status.say(writeSet(result.name, this.settings[result.name] as OptionValue));
      else if (result.kind === 'change' && result.name === 'language') this.change('language', result.value); // This one is always remembered.
      else if (result.kind === 'change') {
        (this.settings as unknown as Record<string, OptionValue>)[result.name] = result.value;
        this.settle();
        if (result.name === 'fullscreen') this.api.fullScreen(result.value as boolean);
      } else {
        const problem = setEngineOption(arg);
        if (problem) return this.status.say(problem);
      }
    }
  }

  // -------------------------------------------------------------- documents

  private use(content: Content, about: Partial<OpenDocument> & { name: string; dirty?: boolean }, extra: Pick<Loaded, 'crlf' | 'urls'> = { crlf: false, urls: [] }): OpenDocument {
    this.close();
    this.start.hide();
    const frame = h('div.editor', { class: content.format === 'docx' ? 'is-docx' : content.code ? 'is-code' : content.tex ? 'is-md is-tex' : 'is-md' });
    this.page.replaceChildren(this.scroll.dom, frame, this.suggestions.dom);
    const view = createEditor(frame, { ...content, hint: content.hint ?? (content.text ? undefined : t('say.write')) }, {
      settings: () => this.settings,
      checker: this.checker,
      key: (event) => this.shortcut(event),
      changed: (changed) => this.changed(changed),
    });
    const { state } = view;
    this.doc = {
      id: crypto.randomUUID(), format: content.format, kind: content.format === 'docx' ? 'docx' : 'text', lost: [], code: !!content.code, view, frame, dirty: false, crlf: extra.crlf, urls: extra.urls, ...about,
      saved: { text: state.doc, rich: state.field(richField, false), meta: state.field(metaField, false) },
    };
    attachVim(view, this.status.command, (message, lasting) => this.status.say(message, lasting));
    this.scroll.attach(view.scrollDOM);
    view.scrollDOM.addEventListener('mousemove', () => this.stir(), { passive: true });
    view.scrollDOM.addEventListener('scroll', () => this.follow(), { passive: true });
    new ResizeObserver(() => this.follow()).observe(view.scrollDOM);
    view.dom.addEventListener('contextmenu', (event) => this.contextMenu(event));
    // Cmd+C and Cmd+X go through the browser. Vim should know about them too.
    for (const event of ['copy', 'cut'] as const) view.contentDOM.addEventListener(event, () => {
      const slice = selectedSlice(view);
      if (!slice.text) return;
      if (!isPlain(slice)) remember(slice);
      fillRegister(slice.text);
      this.clips.add(slice);
    }, true);
    this.words = countWords(readable(state));
    this.rhythm.reset(this.words);
    this.companion.greet(!content.text && !content.hint);
    this.settle();
    this.describe();
    view.focus();
    return this.doc;
  }

  private close(): void {
    const { doc } = this;
    if (!doc) return;
    clearTimeout(this.draftTimer);
    this.beside.forget();
    doc.view.destroy();
    doc.urls.forEach((url) => URL.revokeObjectURL(url));
    this.output.hide();
    this.suggestions.hide();
    this.doc = undefined;
  }

  /** The kind of document this is, among those that one can begin with. */
  private choice(): Choice {
    return this.doc && isTex(this.doc.view.state) ? 'pdf' : (this.doc?.format ?? 'md');
  }
  private fresh(choice: Choice, byMouse = false): void {
    const { settings } = this;
    const about = { name: t('say.untitled') };
    if (choice === 'docx') this.use({ format: choice, text: '', meta: newMeta(settings.docfont, settings.paragraphs) }, about);
    else if (choice === 'md') this.use({ format: choice, text: '' }, about);
    else {
      this.use({ format: 'md', tex: true, text: newLatex(), hint: t('say.write') }, about);
      this.toTheText();
      void this.beside.show('set');
    }
    if (byMouse) enterInsert(this.doc!.view);
  }
  /** The first lines are for LaTeX. What somebody wants to see is the text. */
  private toTheText(): void {
    const { view } = this.doc!;
    const place = isTex(view.state) && beginningOf(view.state.doc.toString());
    if (!place) return;
    view.dispatch({ selection: { anchor: place.at } });
    requestAnimationFrame(() => {
      if (view.state.selection.main.head === place.at) view.dispatch({ effects: EditorView.scrollIntoView(place.above, { y: 'start' }) });
    });
  }

  /** A file that somebody has opened. If the text of a PDF lies beside it, that is what there is to write in. */
  private async receive(file: OpenedFile): Promise<void> {
    if (kindOf(file.bytes, file.name) !== 'pdf') this.show(file);
    else {
      const beside = `${stemOf(file.path)}.tex`;
      if (!(await this.api.find(beside))) return void this.showPdf(file); // That can take a while, and there is something to see meanwhile.
      const text = await this.api.read(beside);
      this.show(text);
      this.status.say(t('pdf.textBeside', { name: text.name }));
    }
    if (this.doc) this.toTheText();
    await this.withPdf();
  }
  /** A LaTeX file comes with its PDF, if there is room for both and nobody has put it away. */
  private async withPdf(): Promise<void> {
    const { doc } = this;
    if (!doc || !isTex(doc.view.state) || !this.beside.isWanted || this.page.clientWidth < 900 || !isWhole(doc.view.state.doc.toString())) return;
    // What was made from it the last time will do, if nothing has been written since.
    const last = doc.path && !doc.dirty ? await this.api.find(pdfOf(doc.path)) : undefined;
    if (this.doc !== doc) return;
    void this.beside.show(doc.path || !doc.original ? 'set' : 'original', last && last.modified >= doc.modified! && !sameFile(last.path, doc.original?.path) ? last.bytes : undefined);
  }

  private show(file: OpenedFile, about: Partial<OpenDocument> = {}): void {
    try {
      const code = file.path === this.rcPath || isCode(file.path);
      const loaded = loadDocument(file.bytes, file.name, code, this.settings);
      const origin = loaded.content.tex && originOf(loaded.content.text);
      const original = origin ? { path: this.api.resolve(origin, file.path), name: origin, pictures: async () => [] } : undefined;
      this.use(loaded.content, { path: file.path, name: file.name, modified: file.modified, kind: loaded.kind, lost: loaded.lost, original, ...about }, loaded);
      if (!code) this.api.note(file.path, aboutText(readable(this.doc!.view.state)));
      if (!file.writable) this.status.say(t('say.readOnly'));
      else if (loaded.lost.length) this.status.say(t('say.unread', { what: loaded.lost.join(', ') }), true);
    } catch (error) {
      this.complain(t('say.unreadable', { name: file.name, reason: (error as Error).message }));
    }
  }

  /** The same document in another shape. What lies beside it stays there. */
  private showAgain(file: OpenedFile): void {
    const beside = this.beside.isOpen ? this.beside.pane.showing : undefined;
    this.show(file, { ...(this.doc?.original && { original: this.doc.original }), pdf: this.doc?.pdf });
    if (beside) void this.beside.show(beside);
  }

  /** The text of a PDF as LaTeX, with the PDF beside it. */
  private async showPdf(file: OpenedFile): Promise<void> {
    let pdf: Pdf;
    try {
      pdf = await openPdf(file.bytes);
    } catch (error) {
      return this.complain(t('say.unreadable', { name: file.name, reason: (error as Error).message }));
    }
    let taken: Taken | undefined;
    const original: Original = { path: file.path, name: file.name, bytes: file.bytes, pictures: async () => (await taken?.pictures()) ?? [] };
    const doc = this.use({ format: 'md', tex: true, text: '', hint: t('pdf.reading', { name: file.name }) }, { name: `${stemOf(file.name)}.tex`, original });
    doc.frame.inert = true; // There is nothing to write in yet.
    void this.beside.show('original');
    try {
      taken = await takeText(pdf, file.name, file.bytes, (done, all) => this.doc === doc && this.status.say(t('pdf.progress', { done, all }), true));
    } catch (error) {
      if (this.doc === doc) this.status.say(t('say.unreadable', { name: file.name, reason: (error as Error).message }), true);
    }
    pdf.close();
    if (this.doc !== doc) return;
    doc.frame.inert = false;
    if (!taken) return;
    const { view } = doc;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: taken.latex }, annotations: Transaction.addToHistory.of(false) });
    this.toTheText();
    doc.saved = { text: view.state.doc };
    this.words = countWords(readable(view.state));
    this.rhythm.reset(this.words);
    this.changed(false);
    view.focus();
    this.api.note(file.path, aboutText(readable(view.state)));
    const partly = taken.words && taken.empty.length ? ` ${t('pdf.partly', { count: taken.empty.length, pages: taken.empty.slice(0, 12).join(', ') + (taken.empty.length > 12 ? ' …' : '') })}` : '';
    this.status.say(taken.words ? t('pdf.read', { count: taken.pages }) + partly : t('pdf.scanned'), true);
  }

  private async open(path: string, force = false): Promise<void> {
    if (path === this.doc?.path && !force) return this.focus();
    if (!force && !(await this.mayLeave())) return;
    this.status.say(''); // What was said was about something else.
    try {
      await this.receive(await this.api.read(path));
    } catch (error) {
      this.complain((error as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
    }
  }
  /** Says why a file does not open, where it can be seen. */
  private complain(problem: string): void {
    if (this.doc) this.status.say(problem, true);
    else void this.showStart(problem);
  }

  private async recover(id: string): Promise<void> {
    const draft = await this.api.readDraft(id);
    if (!draft) return this.showStart();
    const loaded = loadDocument(draft.data, draft.tex ? 'draft.tex' : `draft.${draft.format}`, !!draft.path && isCode(draft.path), this.settings);
    const file = draft.path ? await this.api.find(draft.path) : undefined;
    const kind = draft.path ? kindFor(draft.path) : loaded.kind;
    const doc = this.use(loaded.content, {
      id, name: draft.path ? fileName(draft.path) : (draft.name ?? t('say.untitled')), path: draft.path, modified: file?.modified, original: draft.original ? laterFrom(this.api, draft.original) : undefined, ...(formatOf(kind) === draft.format && { kind }),
    }, loaded);
    // Nothing in the file is known to be the same, so it counts as changed until it is saved.
    doc.saved = { text: doc.view.state.doc.append(doc.view.state.toText('\0')) };
    this.changed(false);
    this.status.say(t('say.recovered'));
    void this.withPdf();
  }

  private async showStart(problem?: string): Promise<void> {
    const info = await this.api.start();
    this.close();
    this.status.say('');
    this.page.replaceChildren();
    this.companion.visible = false;
    this.start.show(info.recent, info.drafts, problem);
    this.describe();
  }

  /** Before something else takes the place of the document. */
  private async mayLeave(): Promise<boolean> {
    const { doc } = this;
    if (!doc?.dirty) return true;
    const answer = await this.api.askToSave(doc.path ? doc.name : suggestName(doc.view.state));
    if (answer === 'cancel') return false;
    if (answer === 'save') return this.write('', false);
    await this.api.removeDraft(doc.id);
    doc.dirty = false;
    return true;
  }

  private renamed(from: string, to: string): void {
    const { doc } = this;
    if (!doc?.path?.startsWith(from)) return;
    doc.path = to + doc.path.slice(from.length);
    doc.name = fileName(doc.path);
    this.describe();
  }

  /** Saves. A new name on a document that has one makes a copy, as `:w name` does in Vim. */
  private async write(name: string, force: boolean, moveThere = false): Promise<boolean> {
    const { doc } = this;
    if (!doc) return false;
    let { state } = doc.view;
    const near = doc.path ?? doc.original?.path;
    const extension = doc.format === 'docx' ? '.docx' : isTex(state) ? '.tex' : '.md';
    let path = doc.path;
    let asked = false;
    if (name === '?' || (!name && !path)) {
      path = await this.api.saveDialog(path ?? (doc.original ? this.api.resolve(doc.name, near) : `${suggestName(state)}${extension}`), doc.kind);
      asked = true;
      this.focus();
      if (!path) return false;
    } else if (name) {
      path = this.api.resolve(name, near);
      if (!/\.[^./\\]+$/.test(path)) path += extension;
    }
    const target = path!;
    if (/\.pdf$/i.test(target)) {
      // LaTeX gets its PDF whenever it is saved, so it is the text that has to be saved.
      if (isTex(state) && !doc.path) return this.write(`${stemOf(target)}.tex`, force);
      return this.exportPdf(target, asked || force ? 'any' : 'none');
    }
    const same = target === doc.path;
    const moves = same || !doc.path || moveThere || asked;
    const kind = same ? doc.kind : kindFor(target);
    if (same && doc.lost.length && !(await this.api.confirm(t('dialog.losing', { name: doc.name }), t('dialog.losingWhat', { what: doc.lost.join(', ') }), t('dialog.saveAnyway'), t('dialog.cancel')))) return false;
    // Markdown can become LaTeX and the other way around. Other texts stay what they are.
    const tex = kind === 'text' && !doc.code && !isCode(target) ? isLatex(target) : isTex(state);
    const beside = t('say.pictures', { name: stemOf(fileName(target)) });
    const folder = tex ? simpleName(beside) : beside;
    try {
      const old = tex && moves ? await this.keepOldPdf(doc, target) : undefined;
      state = doc.view.state;
      const written = await writeDocument(state, kind, this.settings, { crlf: doc.crlf, folder: tex ? folder : encodeURI(folder), tex });
      const result = await this.api.save({ path: target, bytes: written.bytes, modified: same && !force ? doc.modified : undefined, mustBeNew: !same && !asked && !force });
      if (!result.ok) {
        if (result.reason === 'changed') {
          if (await this.api.confirm(t('dialog.changedByOthers', { name: doc.name }), t('dialog.theirsLost'), t('dialog.saveAnyway'), t('dialog.cancel'))) return this.write(name, true, moveThere);
        } else this.status.say(result.reason === 'exists' ? t('say.exists', { name: fileName(target) }) : result.message, true);
        return false;
      }
      for (const picture of written.pictures) await this.api.save({ path: this.api.resolve(`${folder}/${picture.name}`, target), bytes: picture.bytes });
      // The pictures from a PDF have a folder of their own, wherever the text goes.
      if (!same && doc.original) for (const picture of await doc.original.pictures()) await this.api.save({ path: this.api.resolve(picture.name, target), bytes: picture.bytes });
      const lost = written.lost.length ? ` ${t('say.lost', { what: written.lost.join(', '), kind: kind === 'text' ? 'MD' : 'DOC' })}` : '';
      if (same) doc.lost = [];
      if (!isCode(target)) this.api.note(target, aboutText(readable(state)));
      this.words = countWords(readable(state)); // The count may be a moment behind.
      const says = t('say.saved', { name: fileName(target), count: this.words }) + lost;
      if (moves) {
        await this.api.removeDraft(doc.id);
        if (formatOf(kind) !== doc.format || tex !== isTex(state)) {
          // It has become a document of the other kind, so it is shown as one.
          this.showAgain(await this.api.read(target));
        } else {
          doc.path = target;
          doc.kind = kind;
          doc.lost = [];
          doc.name = fileName(target);
          doc.modified = result.modified;
          doc.saved = { text: state.doc, rich: state.field(richField, false), meta: state.field(metaField, false) };
          this.changed(false);
        }
        this.describe();
      }
      this.status.say(says);
      if (moves && tex && isWhole(this.doc!.view.state.doc.toString())) void this.savePdf(this.beside.set('save'), old);
      else if (moves) this.beside.saved();
      if (target === this.rcPath) this.useRc(state.doc.toString());
      else void this.afterSave(target);
      return true;
    } catch (error) {
      this.status.say(t('say.notSaved', { reason: (error as Error).message }), true);
      return false;
    }
  }

  private async afterSave(path: string): Promise<void> {
    const command = this.settings.aftersave;
    if (!command) return;
    const script = (await this.api.scripts()).find((s) => s.file === command);
    const result = await this.api.run({ id: ++this.runs, command: script ? '' : `${command} ${quote(path, this.api.platform)}`, script: script?.file, args: [path], shell: this.settings.shell, file: path });
    if (result.failed || result.code) this.output.show(command, result.stdout, result.failed ?? result.stderr, result.code);
    const { doc } = this;
    if (!doc || doc.path !== path || doc.dirty) return;
    // A formatter may have changed the file.
    const file = await this.api.read(path);
    if (file.modified !== doc.modified) {
      const at = doc.view.state.selection.main.head;
      this.showAgain(file);
      this.doc?.view.dispatch({ selection: { anchor: Math.min(at, this.doc.view.state.doc.length) }, scrollIntoView: true });
    }
  }

  private async quit(force: boolean): Promise<void> {
    if (!force && this.doc?.dirty) return this.status.say(t('say.unsavedQuit'), true);
    if (force && this.doc) await this.api.removeDraft(this.doc.id);
    if (force || (await this.finished())) this.api.closeWindow();
  }
  private leaving = false;
  /** Closing waits for a PDF that is on its way, unless somebody asks once more. False when it came to nothing. */
  private async finished(): Promise<boolean> {
    if (!this.jobs.size || this.leaving) return true;
    this.leaving = true;
    this.status.say(t('pdf.finishing'), true);
    const well = (await Promise.all(this.jobs)).every(Boolean);
    this.leaving = false;
    return well;
  }

  // -------------------------------------------------------------- while you write

  private draftTimer: ReturnType<typeof setTimeout> | undefined;
  private countTimer: ReturnType<typeof setTimeout> | undefined;

  private changed(byHand: boolean): void {
    const { doc } = this;
    if (!doc) return;
    const { state } = doc.view;
    const { saved } = doc;
    const rich = state.field(richField, false);
    const dirty = !(state.doc.eq(saved.text) && (!rich || (!!saved.rich && sameRich(rich, saved.rich) && sameLook(state.field(metaField), saved.meta))));
    if (dirty !== doc.dirty) {
      doc.dirty = dirty;
      this.describe();
      this.tree.refresh();
    }
    if (byHand) {
      this.companion.greet(false);
      if (/insert|replace/.test(modeOf(doc.view))) this.hush();
      clearTimeout(this.draftTimer);
      this.draftTimer = setTimeout(() => void this.keepDraft(), this.settings.autosave && doc.path ? 1000 : 1500);
      clearTimeout(this.countTimer);
      this.countTimer = setTimeout(() => {
        this.words = countWords(readable(doc.view.state));
        this.rhythm.count(this.words);
        this.refresh();
      }, 250);
    }
    this.refresh();
  }

  /** Everything written is kept, whether it has been saved or not. */
  private async keepDraft(): Promise<void> {
    const { doc } = this;
    if (!doc) return;
    if (!doc.dirty || !doc.view.state.doc.length) return void this.api.removeDraft(doc.id);
    if (this.settings.autosave && doc.path && !doc.code) return void this.write('', false);
    const { bytes } = await writeDocument(doc.view.state, doc.format === 'docx' ? 'docx' : 'text', this.settings, { bare: true });
    const { id, path, format, original } = doc;
    await this.api.writeDraft({ id, title: path || original ? doc.name : suggestName(doc.view.state), format, path, saved: Date.now(), data: bytes, ...(isTex(doc.view.state) && { tex: true }), ...(original && { name: doc.name, original: original.path }) });
  }

  private peek: ReturnType<typeof setTimeout> | undefined;
  /** Brings everything outside the text up to date. */
  private refresh(): void {
    const { doc } = this;
    document.body.classList.toggle('has-document', !!doc);
    if (!doc) return;
    const { view } = doc;
    const mode = modeOf(view);
    const pending = pendingKeys(view);
    const writing = mode === 'insert' || mode === 'replace';
    document.body.dataset.mode = mode.split(' ')[0];
    if (!writing) this.stir(true);
    const { main } = view.state.selection;
    const selected = !main.empty && mode.startsWith('visual') ? countWords(readable(view.state, main.from, main.to)) : undefined;
    this.status.update({ mode, name: doc.name, dirty: doc.dirty, pending, words: this.words, selected }, this.rhythm);
    this.scroll.update();
    this.beside.moved();

    // The menu shows itself when you hesitate after the space bar.
    const operator = pendingOperator(view);
    if (operator && INLINE.includes(operator as InlineStyle) && !/iw|is|ip|ap/.test(pending)) this.menu.showTargets(operator);
    else if (pending === '<Space>') this.peek ??= setTimeout(() => pendingKeys(this.doc!.view) === '<Space>' && this.menu.show('peek'), 250);
    else {
      clearTimeout(this.peek);
      this.peek = undefined;
      if (!this.menu.isOpen) this.menu.hide();
    }
    if (pending !== '<Space>') {
      clearTimeout(this.peek);
      this.peek = undefined;
    }
  }

  /** Typing makes everything but the text fade away. Moving the mouse brings it back for a while. */
  private hush(): void {
    if (this.settings.quiet && !this.menu.isOpen) document.body.classList.add('is-quiet');
  }
  private stirred = 0;
  private stir(now = false): void {
    if (now || Date.now() - this.stirred < 400) document.body.classList.remove('is-quiet');
    this.stirred = Date.now();
  }

  private describe(): void {
    const { doc } = this;
    const title = doc ? `${doc.name}${doc.dirty ? '*' : ''}` : 'Foxy Word';
    document.title = title;
    this.api.describe({ title, path: doc?.path, dirty: !!doc?.dirty, busy: this.jobs.size > 0, format: doc?.format });
    this.tree.refresh();
  }

  private focus(): void {
    if (openModal()?.dom.open) return;
    if (this.start.isOpen) this.start.dom.focus();
    else this.doc?.view.focus();
  }

  private active(): Set<string> {
    const { doc } = this;
    if (!doc || doc.code) return new Set();
    const formatter = formatterFor(doc.view.state);
    return new Set<string>([...formatter.activeInline(doc.view.state), formatter.activeBlock(doc.view.state)]);
  }

  // -------------------------------------------------------------- what the menu, the keys and the system's own menu do

  private lastAct = { id: '', at: 0 };
  act(id: string, from: 'here' | 'system' = 'here'): void {
    // On a Mac, one and the same shortcut can arrive both from the page and from the menu.
    const now = performance.now();
    if (from === 'system' && this.lastAct.id === id && now - this.lastAct.at < 150) return;
    this.lastAct = { id, at: now };

    const { doc } = this;
    const view = doc?.view;
    switch (id) {
      case 'menu': return this.menu.isOpen ? this.menu.hide() : this.menu.show('open');
      case 'new': return void this.mayLeave().then((yes) => (yes ? this.showStart() : this.focus()));
      case 'new-window': return this.api.openWindow();
      case 'files': return void this.tree.toggle();
      case 'open': return void this.api.openDialog().then((path) => (path ? this.open(path) : this.focus()));
      case 'settings': return settingsWindow({ settings: () => this.settings, change: (name, value) => this.change(name, value), chooseFont: (name) => void this.chooseFont(name), editRc: () => void this.open(this.rcPath), closed: () => this.focus() });
      case 'fox':
        this.companion.greet(false);
        return this.fox.open();
      case 'theme': {
        const next = THEMES[(THEMES.indexOf(this.settings.theme) + 1) % THEMES.length];
        this.change('theme', next);
        return this.status.say(t('say.theme', { name: choiceLabel('theme', next).toLowerCase() }));
      }
      case 'focus': {
        const next = { off: 'paragraph', paragraph: 'sentence', sentence: 'off' }[this.settings.focus];
        this.change('focus', next);
        return this.status.say(t('say.focus', { name: choiceLabel('focus', next).toLowerCase() }));
      }
      case 'spell': return this.toggleSpelling();
      case 'fullscreen': return this.api.fullScreen();
      case 'larger': case 'smaller': return this.resize(id === 'larger' ? 1 : -1);
      case 'clips': return this.clips.toggle();
      case 'pdf': return this.beside.toggle();
      case 'make': {
        const made = this.beside.remake();
        return void (doc?.path && !doc.dirty && isTex(doc.view.state) && this.savePdf(made));
      }
      // From the text to what is on either side of it.
      case 'to-left': return this.tree.isOpen ? this.tree.focus() : undefined;
      case 'to-right': return this.beside.isOpen ? this.beside.pane.focus() : undefined;
      case 'zoom-in': return this.zoom(1);
      case 'zoom-out': return this.zoom(-1);
      case 'zoom-reset': return this.change('fontsize', findOption('fontsize')!.default);
      case 'quit': return void this.quit(false);
      case 'font': return void this.chooseFont();
    }
    if (!doc || !view) return;
    const ranges = targetRanges(view.state, modeOf(view) === 'normal');
    if (INLINE.includes(id as InlineStyle) || BLOCK.includes(id as BlockStyle)) {
      if (doc.code) return this.status.say(t('say.plainText'));
      const formatter = formatterFor(view.state);
      const missing = formatter === latexFormatter && INLINE.includes(id as InlineStyle) && latexFormatter.missing(id as InlineStyle);
      if (missing) return this.status.say(missing);
      if (INLINE.includes(id as InlineStyle)) formatter.inline(view, ranges, id as InlineStyle);
      else formatter.block(view, view.state.selection.ranges.map(({ from, to }) => ({ from, to })), id as BlockStyle);
      return this.focus();
    }
    const correction = /^correct-(\d)$/.exec(id);
    if (correction) return this.putRight(this.offered?.words[Number(correction[1]) - 1]);
    const onlyDoc = () => {
      if (!isRich(view.state)) this.status.say(t('say.onlyDoc'));
      return isRich(view.state);
    };
    switch (id) {
      case 'save': return void this.write('', false);
      case 'save-as': return void this.write('?', false, true);
      case 'write-quit': return void (doc.dirty ? this.write('', false) : Promise.resolve(true)).then((ok) => void (ok && this.quit(false)));
      case 'undo': return void undo(view);
      case 'redo': return void redo(view);
      case 'select-all':
        leaveInsert(view);
        return void selectAll(view);
      case 'search': return this.search(view);
      case 'clear': return onlyDoc() ? clearLooks(view, ranges) : undefined;
      case 'indent-style': {
        if (!onlyDoc()) return;
        const paragraphs = view.state.field(metaField).paragraphs === 'indent' ? 'space' : 'indent';
        view.dispatch({ effects: setMeta.of({ paragraphs, gap: paragraphs === 'space' ? 8 : 0 }), userEvent: 'format.document' });
        return this.status.say(t(paragraphs === 'indent' ? 'say.indent' : 'say.blankLine'));
      }
      case 'align-left': case 'align-center': case 'align-right': case 'align-justify': {
        if (!onlyDoc()) return;
        const align = id.slice(6) as Align;
        return setParas(view, view.state.selection.ranges.map(({ from, to }) => ({ from, to })), (para) => ({ ...para, align: align === 'left' ? undefined : align }));
      }
      case 'page-break':
        if (onlyDoc()) view.dispatch(view.state.replaceSelection(PAGE_BREAK), { scrollIntoView: true, userEvent: 'input' });
        return;
      case 'scripts': return void this.chooseScript();
      case 'learn': return this.learn('right');
      case 'export-pdf': return void this.exportPdf('');
      case 'count': {
        const text = readable(view.state);
        const paragraphs = text.split('\n').filter((line) => line.trim()).length;
        const words = countWords(text);
        return this.status.say(t('say.count', {
          words: t('status.words', { count: words }), characters: t('say.characters', { count: text.replace(/\n/g, '').length }),
          paragraphs: t('say.paragraphs', { count: paragraphs }), minutes: t('say.minutes', { count: Math.max(1, Math.round(words / 220)) }),
        }), true);
      }
      case 'copy': return this.copy(view);
      case 'cut':
        this.copy(view);
        return view.dispatch(view.state.replaceSelection(''), { userEvent: 'delete.cut' });
      case 'paste': return void this.paste(view);
    }
  }

  // -------------------------------------------------------------- spelling

  private toggleSpelling(): void {
    this.change('spell', !this.settings.spell);
    if (!this.settings.spell) return this.status.say(t('spell.off'));
    void this.checker.wake().then(() => {
      const { doc } = this;
      if (!doc || doc.code) return;
      const count = allWrong(doc.view).length;
      const main = mainTongue(doc.view);
      this.status.say(main ? t('spell.on', { language: t(`spell.languages.${main}`), found: t(count ? 'spell.found' : 'spell.nothing', { count }) }) : t('spell.other'));
    });
  }
  /** Why nothing is marked, if that is not because everything is right. */
  private notSpelt(): string | undefined {
    if (!this.settings.spell) return t('spell.off');
    return mainTongue(this.doc!.view) ? undefined : t('spell.other');
  }

  /** The word that there are suggestions for. */
  private offered: { word: NonNullable<ReturnType<typeof wordAt>>; words: string[] } | undefined;
  private offer(at: number): typeof this.offered {
    const { view } = this.doc!;
    const word = wordAt(view, at);
    const main = mainTongue(view);
    if (!word || !main) return (this.offered = undefined);
    const words = word.wrong ? this.checker.suggest(word.word, main, this.checker.leaning(around(view, word)) ?? main) : [];
    // An apostrophe should look like those that are there already.
    return (this.offered = { word, words: this.settings.typography && !isTex(view.state) ? words.map((each) => each.replaceAll("'", '’')) : words });
  }
  private correct(which?: number): void {
    const { view } = this.doc!;
    const offered = this.offer(view.state.selection.main.from);
    if (!offered) return this.status.say(this.notSpelt() ?? t('vim.noWord'));
    const { word, words } = offered;
    if (!word.wrong) return this.status.say(t('spell.right', { word: word.word }));
    if (which !== undefined) return words[which - 1] ? this.putRight(words[which - 1]) : this.status.say(t('spell.none'));
    view.dispatch({ effects: EditorView.scrollIntoView(word.from) });
    const place = this.placeOf(word.from);
    if (place) this.suggestions.show(words, place);
  }
  /** The box stays with its word, wherever that goes. */
  private follow(): void {
    const place = this.suggestions.isOpen && this.placeOf(this.offered?.word.from);
    if (place) this.suggestions.move(place);
  }
  /** Where something in the text is on the page. */
  private placeOf(at = -1): Place | undefined {
    const coords = at < 0 ? null : this.doc?.view.coordsAtPos(at);
    const { left, top } = this.page.getBoundingClientRect();
    return coords ? { left: coords.left - left, top: coords.top - top, bottom: coords.bottom - top } : undefined;
  }
  private putRight(right?: string): void {
    const { doc, offered } = this;
    if (!doc || !offered || !right) return;
    this.offered = undefined;
    if (modeOf(doc.view).startsWith('visual')) press(doc.view, '<Esc>');
    if (doc.view.state.sliceDoc(offered.word.from, offered.word.to) === offered.word.word) putRight(doc.view, offered.word, right);
    this.focus();
  }

  /** `zg` and `zw`. `back` takes it back. */
  private learn(as: 'right' | 'wrong', back = false): void {
    const { view } = this.doc!;
    const found = this.offered?.word ?? wordAt(view, view.state.selection.main.from);
    this.offered = undefined;
    this.focus();
    if (!found) return this.status.say(t('vim.noWord'));
    // At the beginning of a sentence, the capital letter says nothing about the word.
    const small = found.word[0].toLowerCase() + found.word.slice(1);
    const word = found.name || this.checker.has(found.word) || /\p{Lu}/u.test(small) ? found.word : small;
    const known = this.checker.has(word) ?? (back ? this.checker.has(found.word) : undefined);
    if (back && known !== as) return this.status.say(t('spell.unknown', { word }));
    this.checker.learn(word, back ? undefined : as);
    void this.api.writeWords(this.checker.words);
    this.status.say(t(back ? 'spell.forgotten' : as === 'right' ? 'spell.added' : 'spell.marked', { word }));
  }

  /** A click with the other button: what the word may have been, and what can be done with what is marked. */
  private contextMenu(event: MouseEvent): void {
    const { view } = this.doc!;
    event.preventDefault();
    const wrong = (event.target as Element).closest('.fw-wrong');
    const offered = wrong ? this.offer(view.posAtDOM(wrong)) : (this.offered = undefined);
    this.api.contextMenu({ selected: !view.state.selection.main.empty, ...(offered && { wrong: { word: offered.word.word, suggestions: offered.words } }) });
  }

  private zoom(by: number): void {
    const option = findOption('fontsize') as { min: number; max: number };
    const view = this.doc?.view;
    const row = view?.coordsAtPos(view.state.selection.main.head)?.top;
    const { top, bottom } = view?.scrollDOM.getBoundingClientRect() ?? { top: 0, bottom: 0 };
    this.change('fontsize', Math.max(option.min, Math.min(option.max, this.settings.fontsize + by)));
    // The text grows around the row that one is on, which stays where it is.
    if (view && row !== undefined && row >= top && row < bottom) view.dispatch({ effects: EditorView.scrollIntoView(view.state.selection.main.head, this.settings.typewriter ? { y: 'center' } : { y: 'start', yMargin: row - top - margins(view).top }) });
  }
  /** `+` and `-`: marked text in DOC gets another size, and otherwise it is only what you see. */
  private resize(by: 1 | -1): void {
    const view = this.doc?.view;
    const main = view?.state.selection.main;
    if (!view || !main || main.empty || !isRich(view.state) || !modeOf(view).startsWith('visual')) return this.zoom(by);
    const { size } = view.state.field(metaField);
    const now = Number(activeMarks(view.state).find((m) => m.mark === 'size')?.value ?? size);
    const steps = [6, 7, 8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 32, 36, 42, 48, 60, 72, 96];
    const next = by > 0 ? steps.find((step) => step > now) : steps.findLast((step) => step < now);
    if (!next) return;
    setMark(view, [{ from: main.from, to: main.to }], 'size', next === size ? '' : String(next));
    this.status.say(t('say.points', { size: next }));
  }
  private search(view: EditorView): void {
    leaveInsert(view);
    if (modeOf(view) !== 'normal') press(view, '<Esc>');
    press(view, '/');
  }

  private copy(view: EditorView): void {
    const slice = selectedSlice(view);
    if (!slice.text) return;
    this.copied(slice);
    fillRegister(slice.text);
  }
  /** Everything that is copied and cut goes to the computer's own clipboard, whichever way it was done. */
  private copied(slice: Clip, kept = true): void {
    const { doc } = this;
    const rich = doc && slice.lines && slice.spans && !isPlain(slice as Slice);
    if (rich) remember(slice as Slice);
    this.api.writeClipboard({ text: slice.text, html: rich ? toHtml(slice as Slice, doc.view.state.field(metaField, false)) : undefined });
    this.clips.add(slice, kept);
  }
  /** Something from the box of copies becomes what `p` puts in, here and in other programs. */
  private useClip(clip: Clip): void {
    fillRegister(clip.text);
    this.copied(clip);
  }
  private async paste(view: EditorView): Promise<void> {
    const { text, html } = await this.api.readClipboard();
    const slice = html && isRich(view.state) ? fromHtml(html) : undefined;
    if (slice?.text) insertSlice(view, slice);
    else if (text) view.dispatch(view.state.replaceSelection(text.replace(/\r\n?/g, '\n')), { userEvent: 'input.paste', scrollIntoView: true });
  }

  /** Shortcuts that work in every mode. Returns true when the event has been taken care of. */
  private shortcut(event: KeyboardEvent): boolean {
    const { mac } = this;
    const mod = mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    const run = (id: string) => {
      event.preventDefault();
      event.stopPropagation();
      this.act(id);
      return true;
    };
    if (event.key === 'F1') return run('fox');
    if (event.key === 'F10') return run('menu');
    if (event.key === 'F11') return run('fullscreen');
    if (event.key === 'Escape' && this.output.isOpen && this.doc && modeOf(this.doc.view) === 'normal' && !pendingKeys(this.doc.view)) {
      this.output.hide();
      return true;
    }
    if (!mod || event.altKey) return false;
    if (event.key === 'Enter') return run('page-break');
    if (/^[+=]$/.test(event.key)) return run('zoom-in');
    if (event.key === '-') return run('zoom-out');
    if (event.key === '0') return run('zoom-reset');
    if (event.key === ',') return run('settings');
    const key = event.key.toLowerCase();
    if (event.shiftKey) {
      const shifted = { s: 'save-as', z: 'redo', e: 'files', n: mac ? 'new-window' : 'new' }[key];
      if (shifted) return run(shifted);
      if (mac) return false;
    }
    const id = { s: 'save', o: 'open', n: 'new', k: 'menu', z: 'undo', b: 'bold', i: 'italic', u: 'underline', a: 'select-all', f: 'search', c: 'copy', v: 'paste', x: 'cut', p: undefined }[key];
    if (!id) return false;
    if (!mac && !event.shiftKey && VIM_NEEDS.has(key)) {
      // Without Shift these belong to Vim, except the ones that a writer expects while writing.
      const writing = this.doc && /insert|replace/.test(modeOf(this.doc.view));
      if (!writing || !/^[biufva]$/.test(key)) return false;
    }
    // Copying and pasting is left to the browser on a Mac, which knows the formats.
    if (mac && /^[cvx]$/.test(key)) return false;
    return run(id);
  }

  // -------------------------------------------------------------- typefaces and scripts

  private async chooseFont(setting?: 'docfont' | 'mdfont'): Promise<void> {
    const { doc } = this;
    const view = doc?.view;
    const rich = !setting && view && isRich(view.state);
    const selection = view?.state.selection.main;
    const chosen = rich ? (activeMarks(view.state).find((m) => m.mark === 'font')?.value ?? view.state.field(metaField).font) : this.settings[setting ?? 'mdfont'];
    const use = (name: string) => {
      if (!rich) return this.change(setting ?? 'mdfont', name);
      if (selection!.empty) view.dispatch({ effects: setMeta.of({ font: name }), userEvent: 'format.document' });
      else setMark(view, [{ from: selection!.from, to: selection!.to }], 'font', name === view.state.field(metaField).font ? '' : name);
      this.measure();
      this.focus();
    };
    const row = (name: string, about = '') => ({ title: h('span', { style: { 'font-family': fontStack(name) } }, name), about, words: `${name} ${about}`, current: name === chosen, run: () => use(name) });
    const others = (await installedFonts()).filter((name) => !HOUSE_FONTS.some((font) => font.name === name));
    picker('fonts', t(rich ? (selection!.empty ? 'fonts.document' : 'fonts.selection') : 'fonts.title'), [...HOUSE_FONTS.map(({ name }) => row(name, t(`fonts.about.${name}`))), ...others.map((name) => row(name))], {
      placeholder: t('fonts.search'), onClose: () => this.focus(), below: rich ? this.sizes(view, selection!) : undefined,
    });
  }

  private sizes(view: EditorView, selection: { from: number; to: number; empty: boolean }): HTMLElement {
    const { size } = view.state.field(metaField);
    const now = Number(activeMarks(view.state).find((m) => m.mark === 'size')?.value ?? size);
    const row = h('div.sizes');
    const draw = (current: number) => row.replaceChildren(h('span.sizes-label', null, t('fonts.points')), ...[9, 10, 10.5, 11, 12, 13, 14, 16, 18, 24, 32, 48].map((points) =>
      h('button.choice', { 'aria-checked': String(points === current), role: 'radio', onclick: () => {
        if (selection.empty) view.dispatch({ effects: setMeta.of({ size: points }), userEvent: 'format.document' });
        else setMark(view, [selection], 'size', points === size ? '' : String(points));
        draw(points);
      } }, points.toLocaleString(locale()))));
    draw(now);
    return row;
  }

  private runs = 0;
  private lines(range?: { first: number; last: number }): { from: number; to: number } {
    const { doc } = this.doc!.view.state;
    return range ? { from: doc.line(range.first).from, to: doc.line(Math.min(doc.lines, range.last)).to } : { from: 0, to: doc.length };
  }

  /** Runs a command with text from the document, and does with the answer what was asked. */
  private async shell(command: string, use: 'replace' | 'show' | 'insert', range?: { first: number; last: number }, script?: string): Promise<void> {
    const { doc } = this;
    if (!doc) return;
    if (!command && !script) return this.status.say(t('shell.missing'));
    const { view } = doc;
    const before = view.state.doc;
    const { from, to } = this.lines(range);
    // As in Vim, % is the name of the file.
    const line = command.replace(/(^|\s)%(?=\s|$)/g, (_, space: string) => space + quote(doc.path ?? '', this.api.platform)).replace(/\\%/g, '%');
    const input = use === 'insert' || (use === 'show' && !range) ? undefined : `${view.state.sliceDoc(from, to)}\n`;
    const id = ++this.runs;
    const waiting = setTimeout(() => this.output.wait(script ?? command, () => this.api.stop(id)), 700);
    const result = await this.api.run({ id, command: line, script, input, args: doc.path ? [doc.path] : [], shell: this.settings.shell, file: doc.path, env: { FOXY_FILE: doc.path ?? '', FOXY_FORMAT: doc.format } });
    clearTimeout(waiting);
    if (this.doc !== doc) return;
    const failed = result.failed || result.code !== 0;
    if (failed || use === 'show') {
      this.output.show(script ?? command, result.stdout, result.failed ?? result.stderr, result.code);
      if (failed && use !== 'show') this.status.say(t('shell.failed'));
      return;
    }
    this.output.hide();
    if (!view.state.doc.eq(before)) return this.status.say(t('shell.late'));
    const said = result.stdout.replace(/\r\n?/g, '\n').replace(/\n$/, '');
    if (use === 'insert') return this.insertAfter(said, range?.last);
    const old = view.state.sliceDoc(from, to);
    if (said === old) return this.status.say(t('shell.same'));
    const slice = isRich(view.state) ? carryOver(cut(view.state.field(richField), before, from, to), said) : undefined;
    view.dispatch({ changes: { from, to, insert: said }, selection: { anchor: from }, annotations: slice ? withSlice.of(slice) : undefined, userEvent: 'input.filter', scrollIntoView: true });
    this.status.say(result.stderr.trim() || t('shell.lines', { count: said.split('\n').length, command: script ?? command.split(/\s/)[0] }));
  }

  private insertAfter(text: string, line?: number): void {
    const view = this.doc?.view;
    if (!view || !text) return;
    const at = view.state.doc.line(line ?? view.state.doc.lineAt(view.state.selection.main.head).number);
    view.dispatch({ changes: { from: at.to, insert: `\n${text}` }, selection: { anchor: at.to + 1 }, scrollIntoView: true, userEvent: 'input' });
  }

  private async chooseScript(): Promise<void> {
    const view = this.doc!.view;
    const { main } = view.state.selection;
    const range = main.empty ? undefined : { first: view.state.doc.lineAt(main.from).number, last: view.state.doc.lineAt(main.to).number };
    const scripts = await this.api.scripts();
    picker('scripts', t(range ? 'scripts.selection' : 'scripts.all'), scripts.map((script) => ({
      title: script.title, about: script.about || script.file, words: `${script.title} ${script.about} ${script.file}`, run: () => void this.shell('', 'replace', range, script.file),
    })), {
      placeholder: t('scripts.search'), onClose: () => this.focus(), empty: t('scripts.none'),
      below: h('p.pick-foot', null, `${t('scripts.foot')} `, h('button.word', { onclick: () => this.api.openScriptFolder() }, t('scripts.folder'))),
    });
  }

  /** PDFs that are on their way to a file. */
  private readonly jobs = new Set<Promise<boolean>>();
  /** A LaTeX file and its PDF go together. `old` is what the one that was there before is called now. */
  private savePdf(making: Promise<Made | undefined>, old?: string): Promise<boolean> {
    const doc = this.doc!;
    const path = pdfOf(doc.path!);
    const name = fileName(path);
    const work = async (): Promise<boolean> => {
      const made = await making;
      if (!made || sameFile(path, doc.original?.path)) return true; // A newer one is on its way.
      if ('problem' in made) {
        const seen = this.doc === doc && this.beside.isOpen && !this.leaving;
        if (!made.empty && !seen) this.status.say(this.doc === doc ? made.problem : `${name}: ${made.problem}`, true);
        return !!made.empty;
      }
      // Without LaTeX it is plainer, and then it does not take the place of something better.
      const result = await this.api.save({ path, bytes: made.pdf, ...(made.why && { modified: doc.pdf, mustBeNew: !doc.pdf }) });
      if (result.ok) doc.pdf = result.modified;
      this.status.say(result.ok ? (old ? t('say.pdfAgain', { name, old }) : t('say.pdf', { name })) : result.reason === 'failed' ? t('say.noPdf', { reason: result.message }) : t('say.pdfLeft', { name }), !result.ok || !!old);
      return result.ok || result.reason !== 'failed';
    };
    const job = work().finally(() => {
      this.jobs.delete(job);
      this.describe();
    });
    this.jobs.add(job);
    this.describe();
    return job;
  }

  /**
   * The PDF that is made from a text gets the name of the text. If something else has that name,
   * such as the PDF that the text was taken from, it is kept under another one.
   */
  private async keepOldPdf(doc: OpenDocument, target: string): Promise<string | undefined> {
    const { original } = doc;
    const path = pdfOf(target);
    if (target === doc.path && !sameFile(path, original?.path)) return undefined; // That one was made from this text.
    const old = await this.api.find(path);
    if (!old) return undefined;
    for (let n = 1; ; n++) {
      const name = `${t('say.oldPdf', { name: stemOf(fileName(path)) })}${n > 1 ? `-${n}` : ''}.pdf`;
      const there = path.slice(0, path.length - fileName(path).length) + name;
      const result = await this.api.save({ path: there, bytes: old.bytes, mustBeNew: true });
      if (!result.ok && result.reason === 'exists') continue;
      if (!result.ok) throw new Error(result.message);
      doc.pdf = old.modified;
      if (original && (sameFile(path, original.path) || sameBytes(old.bytes, original.bytes))) {
        Object.assign(original, { path: there, name, bytes: old.bytes });
        // The text says where it comes from.
        const at = originIn(doc.view.state.doc.toString());
        if (at) doc.view.dispatch({ changes: { ...at, insert: name }, annotations: Transaction.addToHistory.of(false) });
      }
      return name;
    }
  }

  /** Making a PDF again takes the place of the last one, but never of the one that the text was taken from. */
  private async exportPdf(name: string, replace: 'any' | 'none' | 'last' = 'last'): Promise<boolean> {
    const { doc } = this;
    if (!doc) return false;
    const from = doc.path ?? (doc.original ? this.api.resolve(doc.name, doc.original.path) : undefined);
    const suggested = `${from ? stemOf(from) : suggestName(doc.view.state)}${from && sameFile(`${stemOf(from)}.pdf`, doc.original?.path) ? '-2' : ''}.pdf`;
    const target = name ? this.api.resolve(/\.pdf$/i.test(name) ? name : `${name}.pdf`, from) : await this.api.saveDialog(suggested, 'pdf');
    this.focus();
    if (!target) return false;
    this.status.say(t('pdf.setting'), true);
    const made = await this.beside.make(doc, 'export');
    if (!made) {
      this.status.say('');
      return false;
    }
    if ('problem' in made) {
      this.status.say(made.problem, true);
      return false;
    }
    const result = await this.api.save({ path: target, bytes: made.pdf, mustBeNew: replace === 'none' || (replace === 'last' && !!name && sameFile(target, doc.original?.path)) });
    const stopped = made.broken ? ` ${made.why}` : '';
    this.status.say(result.ok ? t('say.pdf', { name: fileName(target) }) + stopped : result.reason === 'exists' ? t('say.exists', { name: fileName(target) }) : t('say.noPdf', { reason: result.message }), !result.ok || !!stopped);
    return result.ok;
  }

  // -------------------------------------------------------------- Vim's commands, and news from the computer

  private vimHost(): VimHost {
    return {
      settings: () => this.settings,
      act: (id) => this.act(id),
      copied: (slice, kept) => this.copied(slice, kept),
      changed: () => this.refresh(),
      command: {
        write: (name, force) => this.write(name, force),
        quit: (force) => void this.quit(force),
        edit: (name, force) => {
          if (!name) return void (this.doc?.path && this.open(this.doc.path, true));
          const path = /^\$(FOXYRC|MYVIMRC)$/i.test(name) ? this.rcPath : this.api.resolve(name, this.doc?.path);
          if (this.doc?.dirty && !force) return this.status.say(t('say.unsavedOpen'), true);
          void this.open(path, force);
        },
        fresh: () => queueMicrotask(() => this.fresh(this.choice())), // Vim has not quite finished with the line of the command.
        read: (name) => void this.api.read(this.api.resolve(name, this.doc?.path)).then(async (file) => {
          const view = this.doc!.view;
          if (kindOf(file.bytes, file.name) === 'pdf') {
            const pdf = await openPdf(file.bytes);
            const { latex } = await takeText(pdf, file.name, file.bytes).finally(() => pdf.close());
            return this.insertAfter(isTex(view.state) ? latex.slice(latex.indexOf('\\begin{document}') + 16, latex.lastIndexOf('\\end{document}')).trim() : latexToMarkdown(latex).trim());
          }
          const { content } = loadDocument(file.bytes, file.name, isCode(file.path), this.settings);
          const at = view.state.doc.lineAt(view.state.selection.main.head).to;
          if (isRich(view.state) && content.rich) {
            const text = `\n${content.text}`;
            view.dispatch({ changes: { from: at, insert: text }, annotations: withSlice.of({ text, lines: [view.state.field(richField).lines[view.state.doc.lineAt(at).number - 1], ...content.rich.lines], spans: content.rich.spans.filter((s) => s.mark !== 'object' && s.mark !== 'anchor').map((s) => ({ ...s, from: s.from + 1, to: s.to + 1 })) }), userEvent: 'input.paste' });
          } else this.insertAfter(content.text.replace(/\n$/, ''));
        }).catch((error: Error) => this.status.say(error.message)),
        set: (args) => this.set(args),
        shell: (command, use, lines) => void this.shell(command, use, lines),
        script: (name, lines) => {
          if (!name) return this.act('scripts');
          void this.api.scripts().then((scripts) => {
            const script = scripts.find((s) => s.file === name || stemOf(s.file) === name);
            if (script) void this.shell('', 'replace', lines, script.file);
            else this.status.say(t('scripts.unknown', { name }));
          });
        },
        export: (name, force) => void this.exportPdf(name, force ? 'any' : 'last'),
        make: () => this.act('make'),
        ask: (question) => this.fox.open(question),
        nothingWrong: () => this.status.say(this.notSpelt() ?? t('spell.nothing')),
        correct: (which) => this.correct(which),
        learn: (as, back) => {
          this.offered = undefined; // The word at the cursor, whatever there have been suggestions for.
          this.learn(as, back);
        },
        say: (message) => this.status.say(message),
      },
    };
  }

  private listen(): void {
    const { api } = this;
    api.on('command', (id) => this.act(id, 'system'));
    api.on('open', (path) => void this.open(path));
    api.on('rc', (text) => text !== this.rc && this.useRc(text));
    api.on('words', (text) => (this.checker.words = text));
    api.on('fullscreen', (on) => this.framed(!on));
    api.on('close', () => void (async () => ((await this.mayLeave()) && (await this.finished()) ? api.closeWindow() : api.stay()))());
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.settle());
    window.addEventListener('keydown', (event) => {
      if (event.target instanceof Element && event.target.closest('dialog, .cm-editor')) return;
      this.shortcut(event);
    });
    window.addEventListener('focus', () => void this.takeClipboard());
    // Files can be dropped anywhere. The first one opens here, and the others in windows of their own.
    const files = (event: DragEvent) => !!event.dataTransfer?.types.includes('Files');
    window.addEventListener('dragover', (event) => {
      if (!files(event)) return;
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer!.dropEffect = 'copy';
    }, true);
    window.addEventListener('drop', (event) => {
      if (!files(event)) return;
      event.preventDefault();
      event.stopPropagation();
      const [first, ...others] = [...event.dataTransfer!.files].map((file) => api.pathOf(file)).filter(Boolean);
      if (first) void this.open(first);
      for (const path of others) api.openWindow(path);
    }, true);
    window.addEventListener('beforeunload', () => void this.keepDraft());
    document.fonts.ready.then(() => this.measure());
    this.page.addEventListener('mousedown', () => !this.menu.isOpen || this.menu.hide());
  }

  /** What was copied in another program is there for `p`, in Vim's first register. */
  private async takeClipboard(): Promise<void> {
    if (this.settings.clipboard !== 'unnamed') return;
    const { text, html } = await this.api.readClipboard();
    const plain = text.replace(/\r\n?/g, '\n');
    if (!plain || plain.replace(/\n$/, '') === registerText().replace(/\n$/, '')) return;
    const slice = html ? fromHtml(html) : undefined;
    if (slice?.text && !isPlain(slice)) {
      remember(slice);
      fillRegister(slice.text);
      this.clips.add(slice);
    } else {
      fillRegister(plain);
      this.clips.add({ text: plain });
    }
  }

  /** For `:` from the system's menu. */
  command(text: string): void {
    if (this.doc) commandLine(this.doc.view, text);
  }
}

const sameLook = (a: DocMeta, b: DocMeta | undefined): boolean => !!b && a.font === b.font && a.size === b.size && a.paragraphs === b.paragraphs && a.gap === b.gap;
const quote = (path: string, platform: FoxyApi['platform']): string => (platform === 'windows' ? `"${path}"` : `'${path.replace(/'/g, `'\\''`)}'`);
