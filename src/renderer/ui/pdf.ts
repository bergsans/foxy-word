// A PDF beside the text: the one that the text was taken from, or what the text looks like
// when it has been set.
import type { PDFPageProxy } from 'pdfjs-dist';
import { t } from '../../shared/i18n';
import { bare, nearest, type Bare } from '../formats/words';
import { openPdf, type Pdf } from '../pdfjs';
import { h } from './dom';
import { keep, kept } from './kept';

export type View = 'original' | 'set';
export interface PdfPaneHost {
  /** Somebody has asked for the other one. */
  choose(view: View): void;
  /** Somebody has pointed at something: how far down on the page, from 0 to 1, and the words there. */
  point(page: number, down: number, words: string): void;
  /** Somebody has pointed at what is wrong. */
  problem(): void;
  /** Hands the keyboard back to the text. */
  leave(): void;
  close(): void;
}
interface Leaf {
  dom: HTMLElement;
  number: number;
  drawn?: number;
  drawing?: { cancel: () => void };
}
/** The words on a page, and how far down each letter stands. */
interface Words extends Bare {
  down: number[];
}

const SHARE = 'foxy-pdf-share';

export class PdfPane {
  readonly dom: HTMLElement;
  private readonly name = h('span.pdf-name');
  private readonly about = h('span.pdf-about');
  private readonly views: Record<View, HTMLButtonElement>;
  private readonly pages = h('div.pdf-pages', { tabIndex: -1 });
  private readonly note: HTMLElement;
  private readonly here = h('i.pdf-here', { hidden: true });
  private pdf: Pdf | undefined;
  private leaves: Leaf[] = [];
  private words = new Map<number, Promise<Words>>();
  private turn = 0;
  private view: View = 'set';

  constructor(private readonly host: PdfPaneHost) {
    // The keyboard stays with the text.
    const button = (label: string, run: () => void) => h('button.word', { tabIndex: -1, onmousedown: (event: Event) => event.preventDefault(), onclick: run }, label);
    const word = (view: View) => button(t(`pdf.${view}`), () => host.choose(view));
    this.views = { original: word('original'), set: word('set') };
    // There may be something in it to copy.
    this.note = h('div.pdf-note', { hidden: true, role: 'status', onclick: () => getSelection()?.isCollapsed !== false && host.problem() });
    this.dom = h('section.pdf', { hidden: true, 'aria-label': 'PDF' },
      h('header.pdf-tag', null, this.name, this.views.original, this.views.set, this.about, button(t('dialog.close'), () => host.close())),
      this.note, this.pages, h('div.pdf-edge', { onpointerdown: (event: PointerEvent) => this.resize(event) }));
    this.pages.onkeydown = (event) => this.key(event);
    this.pages.addEventListener('scroll', () => this.draw(), { passive: true });
    new ResizeObserver(() => this.draw(true)).observe(this.pages);
    const share = kept(SHARE);
    if (share) document.getElementById('app')!.style.setProperty('--share', share);
  }

  get isOpen(): boolean {
    return !this.dom.hidden;
  }
  get showing(): View {
    return this.view;
  }
  get count(): number {
    return this.leaves.length;
  }

  /** What was there goes away, unless something takes its place in a moment. */
  open(name: string, view: View, both: boolean, soon = false): void {
    if ((view !== this.view && !soon) || !this.isOpen) this.clear();
    this.dom.hidden = false;
    this.view = view;
    this.name.textContent = name;
    for (const each of ['original', 'set'] as const) {
      this.views[each].hidden = !both;
      this.views[each].classList.toggle('is-on', each === view);
    }
  }
  hide(): void {
    this.dom.hidden = true;
    this.clear();
  }
  focus(): void {
    this.pages.focus();
  }

  /** `stay` keeps the place, for when the text has been set anew. */
  async show(bytes: Uint8Array, stay = false): Promise<void> {
    const turn = ++this.turn;
    const pdf = await openPdf(bytes);
    if (turn !== this.turn || this.dom.hidden) return pdf.close();
    const place = stay ? this.pages.scrollTop / Math.max(1, this.pages.scrollHeight) : 0;
    const usual = (await pdf.file.getPage(1)).getViewport({ scale: 1 });
    if (turn !== this.turn) return pdf.close();
    this.leaves.forEach((leaf) => leaf.drawing?.cancel());
    this.pdf?.close();
    this.pdf = pdf;
    this.words.clear();
    this.leaves = Array.from({ length: pdf.file.numPages }, (_, i) => ({
      number: i + 1, dom: h('div.pdf-page', { style: { 'aspect-ratio': `${usual.width} / ${usual.height}` }, onclick: (event: MouseEvent) => void this.point(i + 1, event) }),
    }));
    this.pages.replaceChildren(...this.leaves.map((leaf) => leaf.dom));
    this.say('');
    this.pages.scrollTop = place * this.pages.scrollHeight;
    this.fresh = !stay;
    this.draw();
  }
  private clear(): void {
    this.turn++;
    this.leaves.forEach((leaf) => leaf.drawing?.cancel());
    this.leaves = [];
    this.words.clear();
    this.pages.replaceChildren();
    this.pdf?.close();
    this.pdf = undefined;
    this.say('');
    this.tell('');
  }

  /** Something to say instead of pages, or above them. */
  say(message: string, problem = false): void {
    this.note.textContent = message;
    this.note.hidden = !message;
    this.note.classList.toggle('is-problem', problem);
  }
  /** One or two words beside the name. */
  tell(message: string, more = ''): void {
    this.about.textContent = message;
    this.about.title = more;
  }

  // -------------------------------------------------------------- finding the way between the two

  private wordsOn(number: number): Promise<Words> {
    const known = this.words.get(number);
    if (known) return known;
    const read = (async (): Promise<Words> => {
      const page = await this.pdf!.file.getPage(number);
      const viewport = page.getViewport({ scale: 1 });
      const { items } = await page.getTextContent();
      let text = '';
      const downs: number[] = [];
      for (const item of items) {
        if (!('str' in item) || !item.str) continue;
        const [, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]) as number[];
        text += `${item.str} `;
        for (let i = 0; i <= item.str.length; i++) downs.push(y / viewport.height);
      }
      const found = bare(text);
      return { ...found, down: found.at.map((at) => downs[at]) };
    })();
    this.words.set(number, read);
    read.catch(() => this.words.delete(number));
    return read;
  }

  /**
   * Shows where the text is: these words, which ought to be about here. Counted in pages, so
   * that 2.5 is in the middle of the third one.
   */
  async follow(words: string, guess: number): Promise<void> {
    const { pdf, leaves } = this;
    if (!pdf || !leaves.length) return;
    const first = Math.max(0, Math.min(leaves.length - 1, Math.floor(guess)));
    const wanted = bare(words).text;
    let [page, down, sure] = [first, guess - first, false];
    search: for (const letters of [30, 14]) {
      if (wanted.length < Math.min(letters, 8)) break;
      for (const step of [0, 1, -1, 2, -2, 3, -3]) {
        if (!leaves[first + step]) continue;
        const there = await this.wordsOn(first + step + 1).catch(() => undefined);
        if (this.pdf !== pdf) return;
        const at = there && nearest(there, wanted.slice(0, letters), step === 0 ? down * there.text.length : step > 0 ? 0 : there.text.length);
        if (at === undefined || at < 0) continue;
        [page, down, sure] = [first + step, there!.down[at], true];
        break search;
      }
    }
    const leaf = leaves[page];
    this.here.hidden = !sure;
    if (sure) {
      this.here.style.top = `${down * 100}%`;
      leaf.dom.append(this.here);
    }
    const y = leaf.dom.offsetTop + Math.max(0, Math.min(1, down)) * leaf.dom.offsetHeight;
    const { scrollTop, clientHeight } = this.pages;
    if (y > scrollTop + clientHeight * 0.08 && y < scrollTop + clientHeight * 0.92) return;
    // A guess is not worth moving for, as long as the page can be seen.
    if (!sure && leaf.dom.offsetTop < scrollTop + clientHeight && leaf.dom.offsetTop + leaf.dom.offsetHeight > scrollTop) return;
    this.scroll(y - clientHeight * 0.35);
  }

  private async point(number: number, event: MouseEvent): Promise<void> {
    const box = this.leaves[number - 1].dom.getBoundingClientRect();
    const [across, down] = [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height];
    const page = await this.pdf?.file.getPage(number);
    if (!page) return;
    const viewport = page.getViewport({ scale: 1 });
    const [x, y] = [across * viewport.width, down * viewport.height];
    let words = '';
    for (const item of (await page.getTextContent()).items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const [left, base] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]) as number[];
      const size = Math.hypot(item.transform[2], item.transform[3]);
      if (words) {
        if (words.length > 60) break;
        words += ` ${item.str}`; // What comes after makes it easier to know which one it is.
      } else if (x > left - 2 && x < left + item.width + 2 && y < base + size * 0.35 && y > base - size) {
        const at = Math.min(item.str.length - 1, Math.max(0, Math.floor(((x - left) / item.width) * item.str.length)));
        words = item.str.slice(item.str.lastIndexOf(' ', at) + 1);
      }
    }
    this.host.point(number, down, words);
  }

  /** It has just come, and goes straight to where it should be. */
  private fresh = false;
  private scroll(top: number): void {
    const { fresh } = this;
    this.fresh = false;
    this.pages.scrollTo({ top, behavior: fresh || matchMedia('(prefers-reduced-motion: reduce)').matches || Math.abs(top - this.pages.scrollTop) > this.pages.clientHeight * 3 ? 'auto' : 'smooth' });
  }

  /** The keys that everybody knows, and the ones that somebody who uses Vim tries first. */
  private key(event: KeyboardEvent): void {
    if (event.metaKey || (event.ctrlKey && !/^[dufb]$/.test(event.key))) return;
    const { clientHeight, scrollHeight, scrollTop } = this.pages;
    const step = { j: 70, ArrowDown: 70, k: -70, ArrowUp: -70, d: clientHeight / 2, u: -clientHeight / 2, f: clientHeight * 0.9, b: -clientHeight * 0.9, PageDown: clientHeight * 0.9, PageUp: -clientHeight * 0.9, ' ': clientHeight * (event.shiftKey ? -0.9 : 0.9), g: -scrollTop, Home: -scrollTop, G: scrollHeight, End: scrollHeight }[event.key];
    if (step !== undefined) this.pages.scrollBy({ top: step });
    else if (/^(Escape|h|i|Enter|q)$/.test(event.key)) this.host.leave();
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  private resize(event: PointerEvent): void {
    event.preventDefault();
    const edge = event.currentTarget as HTMLElement;
    edge.setPointerCapture(event.pointerId);
    const right = this.dom.getBoundingClientRect().right;
    const left = this.dom.previousElementSibling!.getBoundingClientRect().left;
    edge.onpointermove = (move) => {
      const at = Math.max(left + 300, Math.min(right - 220, move.clientX));
      const share = `${((right - at) / (at - left)).toFixed(3)}fr`;
      document.getElementById('app')!.style.setProperty('--share', share);
      keep(SHARE, share);
    };
    edge.onpointerup = () => (edge.onpointermove = null);
  }

  // -------------------------------------------------------------- drawing

  private waiting = 0;
  private draw(again = false): void {
    if (this.waiting && !again) return;
    clearTimeout(this.waiting);
    this.waiting = window.setTimeout(() => {
      this.waiting = 0;
      const { scrollTop, clientHeight } = this.pages;
      for (const leaf of this.leaves) {
        const { offsetTop, offsetHeight } = leaf.dom;
        const near = offsetTop < scrollTop + clientHeight * 2 && offsetTop + offsetHeight > scrollTop - clientHeight;
        if (near) void this.drawLeaf(leaf);
        else if (leaf.drawn && (offsetTop > scrollTop + clientHeight * 5 || offsetTop + offsetHeight < scrollTop - clientHeight * 4)) {
          leaf.dom.replaceChildren(); // Far away, it only takes up room.
          leaf.drawn = undefined;
        }
      }
    }, again ? 120 : 30);
  }
  private async drawLeaf(leaf: Leaf): Promise<void> {
    const { pdf } = this;
    const width = Math.round(leaf.dom.clientWidth * devicePixelRatio);
    if (!pdf || !width || leaf.drawn === width) return;
    leaf.drawn = width;
    leaf.drawing?.cancel();
    let page: PDFPageProxy;
    try {
      page = await pdf.file.getPage(leaf.number);
    } catch {
      return;
    }
    const usual = page.getViewport({ scale: 1 });
    leaf.dom.style.setProperty('aspect-ratio', `${usual.width} / ${usual.height}`);
    const viewport = page.getViewport({ scale: width / usual.width });
    const canvas = h('canvas', { width: Math.floor(viewport.width), height: Math.floor(viewport.height), role: 'img', 'aria-label': t('pdf.page', { number: leaf.number }) });
    const task = page.render({ canvas, viewport });
    leaf.drawing = task;
    try {
      await task.promise;
      if (leaf.drawn !== width) return;
      leaf.dom.querySelector('canvas')?.remove();
      leaf.dom.prepend(canvas);
    } catch {
      if (leaf.drawn === width) leaf.drawn = undefined; // It was stopped, since something else was wanted.
    }
  }
}
