// What can lie beside the text: the PDF that it was taken from, and the text itself as it looks
// when it has been set. LaTeX does the setting, if the computer has it.
import type { EditorView } from '@codemirror/view';
import type { FoxyApi } from '../shared/api';
import { t } from '../shared/i18n';
import type { Settings } from '../shared/options';
import { fileName, forLatex, paper, stemOf } from './document';
import { isTex } from './editor/latex';
import { fontStack } from './fonts';
import { layoutToLatex, pageAt, pageMark } from './formats/latex';
import { analyse } from './formats/layout';
import { readPdf } from './formats/pdf-read';
import { bare, nearest } from './formats/words';
import { cutOut, openPdf, type Pdf } from './pdfjs';
import { PdfPane, type View } from './ui/pdf';

export interface Picture {
  name: string;
  bytes: Uint8Array;
}
/** The PDF that a text was taken from. */
export interface Original {
  path: string;
  name: string;
  bytes?: Uint8Array;
  /** The pictures in it, cut out the first time that somebody needs them. */
  pictures: () => Promise<Picture[]>;
}
export interface Subject {
  id: string;
  view: EditorView;
  name: string;
  path?: string;
  code: boolean;
  original?: Original;
}
export interface BesideHost {
  api: FoxyApi;
  settings(): Settings;
  current(): Subject | undefined;
  say(message: string, lasting?: boolean): void;
  /** Hands the keyboard back to the text. */
  leave(): void;
  /** The PDF has come or gone. */
  moved(): void;
}
export type Made =
  /** `why`: it was not LaTeX that made it, because of this. `broken`: LaTeX is there, but it stopped. */
  | { pdf: Uint8Array; why?: string; broken?: boolean }
  | { problem: string; line?: number };

// ---------------------------------------------------------------- from PDF to text

export interface Taken {
  latex: string;
  pages: number;
  words: boolean;
  /** Pages with nothing on them that can be read. */
  empty: number[];
  pictures: () => Promise<Picture[]>;
}
/** A name that every LaTeX can find, in a command where some signs mean other things. */
export const simpleName = (name: string): string => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'pdf';
const ORIGIN = /^% Original: (.+)$/m;

export async function takeText(pdf: Pdf, name: string, bytes: Uint8Array, progress?: (done: number, all: number) => void): Promise<Taken> {
  const read = await readPdf(pdf.file, pdf.OPS, progress);
  const layout = analyse(read.pages);
  const folder = simpleName(t('say.pictures', { name: stemOf(name) }));
  const [{ width, height }] = read.pages;
  const latex = layoutToLatex(layout, { title: read.title, author: read.author, paper: [width, height], folder });
  const wanted = new Set(layout.blocks.flatMap((block) => (block.kind === 'picture' ? [block.name] : [])));
  let cut: Promise<Picture[]> | undefined;
  const pictures = async (): Promise<Picture[]> => {
    if (!wanted.size) return [];
    const again = await openPdf(bytes);
    try {
      const out: Picture[] = [];
      for (const [i, page] of read.pages.entries()) for (const picture of page.pictures) {
        const png = wanted.has(picture.name) && (await cutOut(again, i + 1, picture));
        if (png) out.push({ name: `${folder}/${picture.name}.png`, bytes: png });
      }
      return out;
    } finally {
      again.close();
    }
  };
  return { latex: `% Original: ${name}\n${latex}`, pages: read.pages.length, words: layout.empty.length < read.pages.length, empty: layout.empty, pictures: () => (cut ??= pictures()) };
}

/** For a text that was written before the window was closed. The PDF is read again if its pictures are needed. */
export function laterFrom(api: FoxyApi, path: string): Original {
  const name = fileName(path);
  let again: Promise<Picture[]> | undefined;
  const pictures = async () => {
    const { bytes } = await api.read(path, true);
    const pdf = await openPdf(bytes);
    const taken = await takeText(pdf, name, bytes).finally(() => pdf.close());
    return taken.pictures();
  };
  return { path, name, pictures: () => (again ??= pictures()) };
}

/** What the first lines of a text say about where it was taken from. */
export const originOf = (latex: string): string | undefined => ORIGIN.exec(latex.slice(0, 2000))?.[1].trim();

// ---------------------------------------------------------------- beside the text

export class Beside {
  readonly pane: PdfPane;
  private readonly sheet = document.getElementById('paper')!;
  /** Where LaTeX stopped. */
  private stopped: number | undefined;
  private followed = { line: 0, at: 0 };

  constructor(private readonly host: BesideHost) {
    this.pane = new PdfPane({
      choose: (view) => void this.show(view), point: (page, down, words) => this.point(page, down, words),
      problem: () => (this.stopped ? this.goToLine(this.stopped) : host.leave()), leave: () => host.leave(), close: () => this.close(),
    });
  }

  get isOpen(): boolean {
    return this.pane.isOpen;
  }

  toggle(): void {
    const subject = this.host.current();
    if (this.isOpen) this.close();
    else if (subject) void this.show(subject.original ? 'original' : 'set');
  }
  close(): void {
    if (!this.isOpen) return;
    this.pane.hide();
    this.host.moved();
    this.host.leave();
  }
  /** Another text has come, and what lay beside the old one goes away with it. */
  forget(): void {
    clearTimeout(this.waiting);
    this.pane.hide();
  }

  async show(view: View): Promise<void> {
    const subject = this.host.current();
    if (!subject) return;
    if (subject.code) return this.host.say(t('say.plainText'));
    const { original } = subject;
    const was = this.isOpen;
    this.pane.open(view === 'original' && original ? original.name : `${stemOf(subject.name)}.pdf`, view, !!original);
    if (!was) this.host.moved();
    if (view === 'set') return void (await this.set());
    try {
      original!.bytes ??= (await this.host.api.read(original!.path, true)).bytes;
    } catch {
      // It is not there any more. Then there is only the text.
      subject.original = undefined;
      return this.host.current() === subject ? this.show('set') : undefined;
    }
    try {
      await this.pane.show(original!.bytes);
      this.follow(true);
    } catch (error) {
      if (this.host.current() === subject) this.pane.say(saying(error), true);
    }
  }

  /** Sets the text and shows it. True when it went well. */
  async set(): Promise<boolean> {
    const subject = this.host.current();
    if (!subject) return false;
    const first = !this.pane.count;
    this.pane.tell(t('pdf.setting'));
    const slow = setTimeout(() => this.pane.say(t('pdf.slow')), 12_000);
    const made = await this.make(subject);
    clearTimeout(slow);
    // Meanwhile somebody may have opened something else, or asked for a newer one.
    if (!made || this.host.current() !== subject || !this.isOpen || this.pane.showing !== 'set') return false;
    this.pane.tell('');
    this.stopped = 'problem' in made ? made.line : undefined;
    if ('problem' in made) {
      this.pane.say(made.problem, true);
      return false;
    }
    await this.pane.show(made.pdf, !first);
    if (made.why) this.pane.tell(t('pdf.without'), made.why);
    if (made.broken) this.host.say(made.why!, true);
    if (first) this.follow(true);
    return true;
  }
  /** `:make` does what it does in Vim: sets the text, and goes to the first error. */
  async remake(): Promise<void> {
    if (!this.isOpen || this.pane.showing !== 'set') await this.show('set');
    else await this.set();
    if (this.stopped) this.goToLine(this.stopped);
  }
  /** The text has been saved, so there may be something new to see. */
  saved(): void {
    if (this.isOpen && this.pane.showing === 'set') void this.set();
  }

  /** The text as a PDF. `aside` is for a file. Without an answer when a newer text has taken its place. */
  async make({ id, view, path, original }: Subject, aside = false): Promise<Made | undefined> {
    const { api } = this.host;
    const settings = this.host.settings();
    const { state } = view;
    if (!state.doc.toString().trim()) return { problem: t('pdf.empty') };
    if (isTex(state)) {
      const result = await api.typeset({ id, aside, source: state.doc.toString(), path: path ?? original?.path, files: path ? [] : ((await original?.pictures()) ?? []) });
      if (result.ok) return { pdf: result.pdf };
      if (result.reason === 'stopped') return undefined;
      if (result.reason === 'missing') return { problem: result.message };
      return { problem: result.line ? t('pdf.failedAt', { line: result.line, reason: result.message }) : t('pdf.failed', { reason: result.message }), line: result.line };
    }
    let why = t('options.latex.help');
    let broken = false;
    if (settings.latex) {
      const result = await api.typeset({ id, aside, ...(await forLatex(state, settings)) });
      if (result.ok) return { pdf: result.pdf };
      if (result.reason === 'stopped') return undefined;
      broken = result.reason === 'failed';
      why = broken ? t('pdf.failed', { reason: result.message }) : result.message;
    }
    // Without LaTeX, the window prints it itself.
    const { html, font, size } = paper(state, settings);
    this.sheet.innerHTML = html;
    this.sheet.style.fontFamily = fontStack(font);
    this.sheet.style.fontSize = `${size}pt`;
    await document.fonts.ready;
    try {
      return { pdf: await api.printPdf(), why, broken };
    } catch (error) {
      return { problem: t('say.noPdf', { reason: saying(error) }) };
    } finally {
      this.sheet.replaceChildren();
    }
  }

  // -------------------------------------------------------------- finding the way between the two

  private waiting: ReturnType<typeof setTimeout> | undefined;
  /** The cursor has moved, and the PDF comes along. */
  moved(): void {
    if (!this.isOpen) return;
    clearTimeout(this.waiting);
    this.waiting = setTimeout(() => this.follow(), 160);
  }
  private follow(now = false): void {
    const subject = this.host.current();
    if (!subject || !this.pane.count) return;
    const { doc, selection } = subject.view.state;
    const { head } = selection.main;
    const line = doc.lineAt(head);
    // While somebody writes in a paragraph, the PDF stays where they have put it.
    if (!now && line.number === this.followed.line && Math.abs(head - this.followed.at) < 200) return;
    this.followed = { line: line.number, at: head };
    const start = head - (/[\p{L}\p{N}]*$/u.exec(doc.sliceString(line.from, head))?.[0].length ?? 0);
    void this.pane.follow(withoutCommands(doc.sliceString(start, Math.min(doc.length, start + 400))), this.pageOf(subject, head));
  }

  /** Where in the PDF a place in the text ought to be, counted in pages from 0. */
  private pageOf({ view }: Subject, at: number): number {
    const { doc } = view.state;
    const from = beginning(doc.toString());
    if (this.pane.showing === 'original') {
      for (let n = doc.lineAt(at).number; n > 0; n--) {
        const page = pageAt([doc.line(n).text]);
        if (!page) continue;
        const start = doc.line(n).to;
        return page - 1 + Math.min(0.99, (at - start) / Math.max(1, this.endOf(view, page) - start));
      }
    }
    return Math.max(0, (at - from) / Math.max(1, doc.length - from)) * this.pane.count;
  }
  private endOf({ state: { doc } }: EditorView, page: number): number {
    const next = doc.toString().indexOf(`\n${pageMark(page + 1)}\n`);
    return next < 0 ? doc.length : next;
  }

  /** Somebody has pointed at a word in the PDF. The cursor goes to the same word in the text. */
  private point(page: number, down: number, words: string): void {
    const subject = this.host.current();
    if (!subject) return;
    const { view } = subject;
    const text = view.state.doc.toString();
    const from = beginning(text);
    const mark = this.pane.showing === 'original' ? text.indexOf(`${pageMark(page)}\n`) : -1;
    const guess = mark >= 0 ? mark + down * (this.endOf(view, page) - mark) : from + ((page - 1 + down) / Math.max(1, this.pane.count)) * (text.length - from);
    const letters = bare(words).text;
    const there = bare(text);
    const near = there.at.findIndex((at) => at >= guess);
    let at: number | undefined;
    for (const size of [24, 12, 6, 3]) if (at === undefined && letters.length >= Math.min(size, 3)) at = nearest(there, letters.slice(0, size), near < 0 ? there.text.length : near);
    this.goTo(view, at === undefined ? view.state.doc.lineAt(Math.round(guess)).from : there.at[at]);
  }
  private goToLine(number: number): void {
    const view = this.host.current()?.view;
    if (view) this.goTo(view, view.state.doc.line(Math.max(1, Math.min(view.state.doc.lines, number))).from);
  }
  private goTo(view: EditorView, at: number): void {
    this.followed = { line: view.state.doc.lineAt(at).number, at };
    view.dispatch({ selection: { anchor: at }, scrollIntoView: true, userEvent: 'select' });
    this.host.leave();
  }
}

const saying = (error: unknown): string => (error as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
const beginning = (text: string): number => {
  const at = text.indexOf('\\begin{document}');
  return at < 0 ? 0 : at + 16;
};
const withoutCommands = (text: string): string => text.replace(/(?<!\\)%.*$/gm, '').replace(/\\(?:begin|end)\{[^}]*\}|\\[a-zA-Z@]+\*?(?:\[[^\]]*\])?/g, ' ');
