// The page, or one half of it when two texts lie beside each other: a text with its scroll bar,
// and a tag line with its name when there is another one to tell it from.
import type { EditorView } from '@codemirror/view';
import { t } from '../../shared/i18n';
import { h } from './dom';
import { keep, kept } from './kept';
import { scrollBar } from './scroll';

const SHARE = 'foxy-half';

export class Half<Doc> {
  readonly dom: HTMLElement;
  /** What it shows, and the editor that shows it. */
  doc?: Doc;
  view?: EditorView;
  private readonly scroll = scrollBar();
  private readonly text = h('div.half-text', null, this.scroll.dom);
  private readonly name = h('span.half-name');

  /** `go`: somebody wants to be here, and `into` what they have put the keyboard in. */
  constructor(host: { go(into?: Node): void; close(): void }) {
    const close = t('halves.close');
    this.dom = h('section.half', null,
      h('header.half-tag', { onmousedown: (event: Event) => event.preventDefault(), onclick: () => host.go() },
        h('span.half-box'), this.name,
        h('button.half-close', { tabIndex: -1, title: close, 'aria-label': close, onclick: (event: Event) => { event.stopPropagation(); host.close(); } }, '×')),
      this.text,
      h('div.half-edge', { onpointerdown: (event: PointerEvent) => this.resize(event) }));
    this.dom.addEventListener('focusin', (event) => host.go(event.target as Node));
  }

  show(doc: Doc, view: EditorView, frame: HTMLElement): void {
    Object.assign(this, { doc, view });
    if (frame.parentElement !== this.text) this.text.append(frame);
    this.scroll.attach(view.scrollDOM);
  }
  clear(): void {
    this.doc = this.view = undefined;
  }
  /** Where the editor of a new text is going to be. */
  get place(): HTMLElement {
    return this.text;
  }
  call(name: string, folder: string | undefined, dirty: boolean, current: boolean): void {
    this.name.replaceChildren(name, ...(dirty ? [h('span.tab-dirty', null, '*')] : []), ...(folder ? [h('span.tab-folder', null, folder)] : []));
    this.dom.classList.toggle('is-current', current);
  }
  update(): void {
    this.scroll.update();
  }

  /** The line between the two can be moved, and stays there the next time. */
  private resize(event: PointerEvent): void {
    event.preventDefault();
    const edge = event.currentTarget as HTMLElement;
    const page = this.dom.parentElement!;
    edge.setPointerCapture(event.pointerId);
    edge.onpointermove = ({ clientX }) => {
      const { left, width } = page.getBoundingClientRect();
      const share = Math.max(0.25, Math.min(0.75, (clientX - left) / width)).toFixed(3);
      page.style.setProperty('--half', share);
      keep(SHARE, share);
    };
    edge.onpointerup = () => (edge.onpointermove = null);
  }
}
/** Where the line between the two was the last time. */
export const lastShare = (): string => kept(SHARE) ?? '0.5';
