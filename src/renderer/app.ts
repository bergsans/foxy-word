// The window: one document, and everything around it.
import { redo, selectAll, undo } from '@codemirror/commands';
import type { Text } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import type { FoxyApi, OpenedFile, StartInfo } from '../shared/api';
import { carryOver } from '../shared/carry';
import { newMeta, type DocMeta, type Format } from '../shared/document';
import { parseRc, updateRc, type Rc } from '../shared/foxyrc';
import { language, languageOf, locale, t } from '../shared/i18n';
import { VIM_NEEDS } from '../shared/help';
import { choiceLabel, defaults, findOption, readSet, splitArgs, writeSet, type OptionName, type OptionValue, type Settings } from '../shared/options';
import { cut, isPlain, PAGE_BREAK, type Align, type Rich, type Slice } from '../shared/rich';
import { aboutText, countWords, fileName, formatOf, isCode, loadDocument, paper, stemOf, suggestName, writeDocument, type Loaded } from './document';
import { insertSlice, selectedSlice } from './editor/clipboard';
import { applySettings, createEditor, type Content } from './editor/editor';
import { formatterFor, targetRanges, type BlockStyle, type InlineStyle } from './editor/format';
import { activeMarks, clearLooks, isRich, metaField, remember, richField, sameRich, setMark, setMeta, setParas, withSlice } from './editor/richtext';
import {
  applyMappings, applyVimSettings, attachVim, commandLine, enterInsert, fillRegister, leaveInsert, modeOf, pendingKeys, pendingOperator, press, registerText,
  setEngineOption, setUpVim, type VimHost,
} from './editor/vim';
import { fontStack, HOUSE_FONTS, installedFonts } from './fonts';
import { fromHtml, toHtml } from './formats/html';
import { installCapsLock } from './keys';
import { Clips, type Clip } from './ui/clips';
import { h, ICONS } from './ui/dom';
import { Companion, FoxWindow } from './ui/fox';
import { MENU_KEYS, TagLine } from './ui/menu';
import { openModal, picker } from './ui/modal';
import { Output } from './ui/output';
import { scrollBar } from './ui/scroll';
import { settingsWindow } from './ui/settings';
import { StartPage } from './ui/start';
import { Rhythm, StatusBar } from './ui/status';
import { Tree } from './ui/tree';

interface OpenDocument {
  id: string;
  format: Format;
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

/** Where to go on after the window has been built again. */
interface Again {
  settings?: boolean;
  format?: Format;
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
  private readonly sheet = document.getElementById('paper')!;

  constructor(private readonly api: FoxyApi) {
    this.mac = api.platform === 'mac';
    this.output = new Output((text) => this.insertAfter(text), (text) => this.api.writeClipboard({ text }), () => this.focus());
    this.start = new StartPage({
      fresh: (format, byMouse) => this.fresh(format, byMouse), open: (path) => void this.open(path), recover: (id) => void this.recover(id),
      forget: (id) => void this.api.removeDraft(id).then(() => this.showStart()), act: (id) => this.act(id),
    });
    this.tree = new Tree({
      api, open: (path) => void this.open(path), current: () => ({ path: this.doc?.path, dirty: !!this.doc?.dirty }), say: (message) => this.status.say(message),
      leave: () => this.focus(), renamed: (from, to) => this.renamed(from, to),
    });
    this.fox = new FoxWindow({ api, mac: this.mac, format: () => this.doc?.format, model: () => this.settings.model, closed: () => this.focus() });

    const corner = (id: string, icon: string, key: string, title: string) =>
      h('button.corner-key', { tabIndex: -1, title, 'aria-label': title, onmousedown: (event: Event) => event.preventDefault(), onclick: () => this.act(id) }, h('span', { html: icon }), h('kbd', null, t('keys.Space')), key && h('kbd', null, key));
    this.root.append(
      h('div.strip'),
      this.tree.dom,
      h('div.middle', null, this.menu.dom, h('nav.corner', null, corner('files', ICONS.panel, 'e', t('menu.cornerFiles')), corner('menu', ICONS.menu, '', t('menu.cornerMenu'))), this.page, this.companion.dom, this.output.dom, this.start.dom),
      this.clips.dom,
      this.status.dom);
    setUpVim(this.vimHost(), MENU_KEYS);
    installCapsLock(this.mac, () => this.settings.capslock === 'escape', () => this.api.capsOff());
    this.listen();
  }

  async begin(info: StartInfo): Promise<void> {
    this.rcPath = info.rcPath;
    this.system = info.system;
    this.framed(!info.fullscreen);
    this.useRc(info.rc);
    void this.takeClipboard();
    const again = takeAgain();
    if (again) await this.goOn(again, info);
    else if (info.file) this.show(info.file);
    else this.start.show(info.recent, info.drafts);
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
    const again: Again = { settings: settingsOpen, ...(doc && { format: doc.format, at: doc.view.state.selection.main.head, ...(doc.dirty ? { draft: doc.id } : { path: doc.path }) }) };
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
    this.api.spelling(settings.spell);
    this.measure();
    if (this.doc) applySettings(this.doc.view, settings);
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
    const frame = h('div.editor', { class: content.format === 'docx' ? 'is-docx' : content.code ? 'is-code' : 'is-md' });
    this.page.replaceChildren(this.scroll.dom, frame);
    const view = createEditor(frame, { ...content, hint: content.hint ?? (content.text ? undefined : t('say.write')) }, {
      settings: () => this.settings,
      key: (event) => this.shortcut(event),
      changed: (changed) => this.changed(changed),
    });
    const { state } = view;
    this.doc = {
      id: crypto.randomUUID(), format: content.format, code: !!content.code, view, frame, dirty: false, crlf: extra.crlf, urls: extra.urls, ...about,
      saved: { text: state.doc, rich: state.field(richField, false), meta: state.field(metaField, false) },
    };
    attachVim(view, this.status.command, (message, lasting) => this.status.say(message, lasting));
    this.scroll.attach(view.scrollDOM);
    view.scrollDOM.addEventListener('mousemove', () => this.stir(), { passive: true });
    // Cmd+C and Cmd+X go through the browser. Vim should know about them too.
    for (const event of ['copy', 'cut'] as const) view.contentDOM.addEventListener(event, () => {
      const slice = selectedSlice(view);
      if (!slice.text) return;
      if (!isPlain(slice)) remember(slice);
      fillRegister(slice.text);
      this.clips.add(slice);
    }, true);
    this.words = countWords(state.doc.toString());
    this.rhythm.reset(this.words);
    this.settle();
    this.describe();
    view.focus();
    return this.doc;
  }

  private close(): void {
    const { doc } = this;
    if (!doc) return;
    clearTimeout(this.draftTimer);
    doc.view.destroy();
    doc.urls.forEach((url) => URL.revokeObjectURL(url));
    this.output.hide();
    this.doc = undefined;
  }

  private fresh(format: Format, byMouse = false): void {
    const { settings } = this;
    this.use(format === 'docx' ? { format, text: '', meta: newMeta(settings.docfont, settings.paragraphs) } : { format, text: '' }, { name: t('say.untitled') });
    if (byMouse) enterInsert(this.doc!.view);
  }

  private show(file: OpenedFile, about: Partial<OpenDocument> = {}): void {
    try {
      const code = file.path === this.rcPath || isCode(file.path);
      const loaded = loadDocument(file.bytes, file.format, code);
      this.use(loaded.content, { path: file.path, name: file.name, modified: file.modified, ...about }, loaded);
      if (!code) this.api.note(file.path, aboutText(this.doc!.view.state.doc.toString()));
      if (!file.writable) this.status.say(t('say.readOnly'));
    } catch (error) {
      this.status.say(t('say.unreadable', { name: file.name, reason: (error as Error).message }), true);
      if (!this.doc) void this.showStart();
    }
  }

  private async open(path: string, force = false): Promise<void> {
    if (path === this.doc?.path && !force) return this.focus();
    if (!force && !(await this.mayLeave())) return;
    try {
      this.show(await this.api.read(path));
    } catch (error) {
      this.status.say((error as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), true);
    }
  }

  private async recover(id: string): Promise<void> {
    const draft = await this.api.readDraft(id);
    if (!draft) return this.showStart();
    const loaded = loadDocument(draft.data, draft.format, !!draft.path && isCode(draft.path));
    const file = draft.path ? await this.api.read(draft.path).catch(() => undefined) : undefined;
    const doc = this.use(loaded.content, { id, name: draft.path ? fileName(draft.path) : t('say.untitled'), path: draft.path, modified: file?.modified }, loaded);
    // Nothing in the file is known to be the same, so it counts as changed until it is saved.
    doc.saved = { text: doc.view.state.doc.append(doc.view.state.toText('\0')) };
    this.changed(false);
    this.status.say(t('say.recovered'));
  }

  private async showStart(): Promise<void> {
    const info = await this.api.start();
    this.close();
    this.page.replaceChildren();
    this.companion.visible = false;
    this.start.show(info.recent, info.drafts);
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
    let path = doc.path;
    let asked = false;
    if (name === '?' || (!name && !path)) {
      const extension = doc.format === 'docx' ? '.docx' : '.md';
      path = await this.api.saveDialog(path ?? `${suggestName(doc.view.state)}${extension}`, doc.format);
      asked = true;
      this.focus();
      if (!path) return false;
    } else if (name) {
      path = this.api.resolve(name, doc.path);
      if (!/\.[^./\\]+$/.test(path)) path += doc.format === 'docx' ? '.docx' : '.md';
    }
    const target = path!;
    const same = target === doc.path;
    const format = formatOf(target);
    const { state } = doc.view;
    const folder = t('say.pictures', { name: stemOf(fileName(target)) });
    try {
      const written = await writeDocument(state, format, this.settings, { crlf: doc.crlf, folder: encodeURI(folder) });
      const result = await this.api.save({ path: target, bytes: written.bytes, modified: same && !force ? doc.modified : undefined, mustBeNew: !same && !asked && !force });
      if (!result.ok) {
        if (result.reason === 'changed') {
          if (await this.api.confirm(t('dialog.changedByOthers', { name: doc.name }), t('dialog.theirsLost'), t('dialog.saveAnyway'), t('dialog.cancel'))) return this.write(name, true, moveThere);
        } else this.status.say(result.reason === 'exists' ? t('say.exists', { name: fileName(target) }) : result.message, true);
        return false;
      }
      for (const picture of written.pictures) await this.api.save({ path: this.api.resolve(`${folder}/${picture.name}`, target), bytes: picture.bytes });
      const lost = written.lost.length ? ` ${t('say.lost', { what: written.lost.join(', ') })}` : '';
      if (!isCode(target)) this.api.note(target, aboutText(state.doc.toString()));
      this.words = countWords(state.doc.toString()); // The count may be a moment behind.
      const says = t('say.saved', { name: fileName(target), count: this.words }) + lost;
      if (same || !doc.path || moveThere || asked) {
        await this.api.removeDraft(doc.id);
        if (format !== doc.format) {
          // It has become a document of the other kind, so it is shown as one.
          this.show(await this.api.read(target));
        } else {
          doc.path = target;
          doc.name = fileName(target);
          doc.modified = result.modified;
          doc.saved = { text: state.doc, rich: state.field(richField, false), meta: state.field(metaField, false) };
          this.changed(false);
        }
        this.describe();
      }
      this.status.say(says);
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
      this.show(file);
      this.doc?.view.dispatch({ selection: { anchor: Math.min(at, this.doc.view.state.doc.length) }, scrollIntoView: true });
    }
  }

  private quit(force: boolean): void {
    if (!force && this.doc?.dirty) return this.status.say(t('say.unsavedQuit'), true);
    if (force && this.doc) void this.api.removeDraft(this.doc.id).then(() => this.api.closeWindow());
    else this.api.closeWindow();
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
      if (/insert|replace/.test(modeOf(doc.view))) this.hush();
      clearTimeout(this.draftTimer);
      this.draftTimer = setTimeout(() => void this.keepDraft(), this.settings.autosave && doc.path ? 1000 : 1500);
      clearTimeout(this.countTimer);
      this.countTimer = setTimeout(() => {
        this.words = countWords(doc.view.state.doc.toString());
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
    const { bytes } = await writeDocument(doc.view.state, doc.format, this.settings, { bare: true });
    await this.api.writeDraft({ id: doc.id, title: doc.path ? doc.name : suggestName(doc.view.state), format: doc.format, path: doc.path, saved: Date.now(), data: bytes });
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
    const selected = !main.empty && mode.startsWith('visual') ? countWords(view.state.sliceDoc(main.from, main.to)) : undefined;
    this.status.update({ mode, name: doc.name, dirty: doc.dirty, pending, words: this.words, selected }, this.rhythm);
    this.scroll.update();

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
    this.api.describe({ title, path: doc?.path, dirty: !!doc?.dirty, format: doc?.format });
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
      case 'fox': return this.fox.open();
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
      case 'fullscreen': return this.api.fullScreen();
      case 'larger': case 'smaller': return this.resize(id === 'larger' ? 1 : -1);
      case 'clips': return this.clips.toggle();
      case 'zoom-in': return this.zoom(1);
      case 'zoom-out': return this.zoom(-1);
      case 'zoom-reset': return this.change('fontsize', findOption('fontsize')!.default);
      case 'quit': return this.quit(false);
      case 'font': return void this.chooseFont();
    }
    if (!doc || !view) return;
    const ranges = targetRanges(view.state, modeOf(view) === 'normal');
    if (INLINE.includes(id as InlineStyle) || BLOCK.includes(id as BlockStyle)) {
      if (doc.code) return this.status.say(t('say.plainText'));
      const formatter = formatterFor(view.state);
      if (INLINE.includes(id as InlineStyle)) formatter.inline(view, ranges, id as InlineStyle);
      else formatter.block(view, view.state.selection.ranges.map(({ from, to }) => ({ from, to })), id as BlockStyle);
      return this.focus();
    }
    const onlyDoc = () => {
      if (!isRich(view.state)) this.status.say(t('say.onlyDoc'));
      return isRich(view.state);
    };
    switch (id) {
      case 'save': return void this.write('', false);
      case 'save-as': return void this.write('?', false, true);
      case 'write-quit': return void (doc.dirty ? this.write('', false) : Promise.resolve(true)).then((ok) => ok && this.quit(false));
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
      case 'export-pdf': return void this.exportPdf('');
      case 'count': {
        const text = view.state.doc.toString();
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

  private zoom(by: number): void {
    const option = findOption('fontsize') as { min: number; max: number };
    this.change('fontsize', Math.max(option.min, Math.min(option.max, this.settings.fontsize + by)));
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

  private async exportPdf(name: string): Promise<void> {
    const { doc } = this;
    if (!doc) return;
    const suggested = `${doc.path ? stemOf(doc.path) : suggestName(doc.view.state)}.pdf`;
    const target = name ? this.api.resolve(/\.pdf$/i.test(name) ? name : `${name}.pdf`, doc.path) : await this.api.saveDialog(suggested, 'pdf');
    this.focus();
    if (!target) return;
    const { html, font, size } = paper(doc.view.state, this.settings);
    this.sheet.innerHTML = html;
    this.sheet.style.fontFamily = fontStack(font);
    this.sheet.style.fontSize = `${size}pt`;
    await document.fonts.ready;
    const result = await this.api.exportPdf(target);
    this.sheet.replaceChildren();
    this.status.say(result.ok ? t('say.pdf', { name: fileName(target) }) : t('say.noPdf', { reason: result.message }), !result.ok);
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
        quit: (force) => this.quit(force),
        edit: (name, force) => {
          if (!name) return void (this.doc?.path && this.open(this.doc.path, true));
          const path = /^\$(FOXYRC|MYVIMRC)$/i.test(name) ? this.rcPath : this.api.resolve(name, this.doc?.path);
          if (this.doc?.dirty && !force) return this.status.say(t('say.unsavedOpen'), true);
          void this.open(path, force);
        },
        fresh: () => this.fresh(this.doc?.format ?? 'md'),
        read: (name) => void this.api.read(this.api.resolve(name, this.doc?.path)).then(async (file) => {
          const view = this.doc!.view;
          const { content } = loadDocument(file.bytes, file.format, isCode(file.path));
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
        export: (name) => void this.exportPdf(name),
        ask: (question) => this.fox.open(question),
        say: (message) => this.status.say(message),
      },
    };
  }

  private listen(): void {
    const { api } = this;
    api.on('command', (id) => this.act(id, 'system'));
    api.on('open', (path) => void this.open(path));
    api.on('rc', (text) => text !== this.rc && this.useRc(text));
    api.on('fullscreen', (on) => this.framed(!on));
    api.on('close', () => void this.mayLeave().then((yes) => yes && api.closeWindow()));
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.settle());
    window.addEventListener('keydown', (event) => {
      if (event.target instanceof Element && event.target.closest('dialog, .cm-editor')) return;
      this.shortcut(event);
    });
    window.addEventListener('focus', () => void this.takeClipboard());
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
