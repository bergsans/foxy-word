// The menu is a tag line, as in Acme: words at the top of the window that do what they say.
// It is put away until you ask for it, with the mouse or with the space bar.
import type { Format } from '../../shared/document';
import type { MenuKey } from '../editor/vim';
import { t, type Phrase } from '../../shared/i18n';
import { h } from './dom';

type ItemId = Phrase extends infer Name ? (Name extends `menu.items.${infer Id}` ? Id : never) : never;

export interface MenuItem {
  id: ItemId;
  /** Pressed after the space bar. */
  key: string;
  /** Only shown when the menu is unfolded. */
  extra?: boolean;
  only?: Format;
  /** b, i, u… wait for something to work on, as `d` does. */
  operator?: boolean;
  /** Only when more than one file is open. */
  several?: boolean;
  /** On the first page as well, where there is no text to do anything to. */
  always?: boolean;
}

export const MENU: MenuItem[][] = [
  [{ id: 'new', key: 'n' }, { id: 'files', key: 'e', always: true }, { id: 'other', key: '<Space>', several: true, always: true }, { id: 'save', key: 'w' }, { id: 'pdf', key: 'v' }, { id: 'split', key: 'V', extra: true }, { id: 'headings', key: 'O', extra: true }, { id: 'grep', key: '/', extra: true, always: true }, { id: 'changes', key: 'd', extra: true }, { id: 'clips', key: 'y' }],
  [
    { id: 'bold', key: 'b', operator: true }, { id: 'italic', key: 'i', operator: true },
    { id: 'underline', key: 'u', operator: true }, { id: 'strike', key: 's', operator: true, extra: true },
    { id: 'highlight', key: 'h', operator: true, extra: true }, { id: 'code', key: 'c', operator: true, extra: true },
    { id: 'clear', key: 'r', extra: true, only: 'docx' },
  ],
  [
    { id: 'h1', key: '1' }, { id: 'h2', key: '2' }, { id: 'h3', key: '3', extra: true },
    { id: 'body', key: '0', extra: true }, { id: 'quote', key: 'q' }, { id: 'bullet', key: 'l' },
    { id: 'number', key: 'o', extra: true }, { id: 'note', key: 'N', extra: true }, { id: 'indent-style', key: 'p', only: 'docx' },
    { id: 'align-left', key: 'al', extra: true, only: 'docx' }, { id: 'align-center', key: 'ac', extra: true, only: 'docx' },
    { id: 'align-right', key: 'ar', extra: true, only: 'docx' }, { id: 'align-justify', key: 'aj', extra: true, only: 'docx' },
  ],
  [
    { id: 'font', key: 'f' }, { id: 'theme', key: 't', extra: true, always: true }, { id: 'focus', key: 'z', extra: true },
    { id: 'spell', key: 'S', extra: true }, { id: 'grammar', key: 'g' }, { id: 'fullscreen', key: 'F', extra: true, always: true }, { id: 'scripts', key: 'x' },
  ],
  [{ id: 'settings', key: ',', always: true }, { id: 'fox', key: '?', always: true }],
];
const ITEMS = MENU.flat();
/** The formatting operators are defined in vim.ts, since they wait for a motion. */
export const MENU_KEYS: MenuKey[] = ITEMS.filter((item) => !item.operator).map(({ id, key }) => ({ id, key }));

const TARGETS = [['iw', 'word'], ['is', 'sentence'], ['ip', 'paragraph'], ['$', 'rest'], ['3w', 'three']] as const;

export class TagLine {
  readonly dom: HTMLElement;
  private shown: 'closed' | 'peek' | 'open' = 'closed';
  private unfolded = false;
  private pending: string | undefined;

  constructor(
    private readonly act: (id: string) => void,
    private readonly state: () => { format?: Format; active: Set<string>; several: boolean; empty: boolean },
    private readonly closed: () => void,
  ) {
    this.dom = h('div.tag', { role: 'toolbar', 'aria-label': t('menu.title'), hidden: true, onkeydown: (event: KeyboardEvent) => this.key(event) });
  }

  get isOpen(): boolean {
    return this.shown === 'open';
  }

  /** `peek` shows the keys while the editor still has them. `open` moves there. */
  show(how: 'peek' | 'open'): void {
    if (this.shown === how) return;
    this.shown = how;
    this.unfolded = how === 'peek';
    this.pending = undefined;
    this.draw();
    if (how === 'open') this.dom.querySelector('button')?.focus();
  }

  /** After `b`: what can be made bold. */
  showTargets(operator: string): void {
    if (this.pending === operator && this.shown === 'peek') return;
    this.shown = 'peek';
    this.pending = operator;
    this.draw();
  }

  hide(): void {
    if (this.shown === 'closed') return;
    const back = this.shown === 'open';
    this.shown = 'closed';
    this.pending = undefined;
    this.dom.hidden = true;
    if (back) this.closed();
  }

  refresh(): void {
    if (this.shown !== 'closed') this.draw();
  }

  private draw(): void {
    const { active, empty } = this.state();
    this.dom.hidden = false;
    if (this.pending) {
      const item = ITEMS.find((it) => it.id === this.pending)!;
      // Except for italics, where ii is the beginning of iiw.
      const twice = item.id === 'italic' ? [] : [[item.key.repeat(2), 'line'] as const];
      this.dom.replaceChildren(h('span.tag-lead', null, `${t(`menu.items.${item.id}`)}:`), h('div.tag-group', null, [...TARGETS, ...twice].map(([keys, target]) => h('span.word', null, h('kbd', null, keys), t(`menu.targets.${target}`)))));
      return;
    }
    const focused = this.dom.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.id : undefined;
    const groups = MENU.map((group) => group.filter((item) => (this.unfolded || !item.extra || empty) && this.fits(item))).filter((group) => group.length);
    this.dom.replaceChildren(
      ...groups.map((group) => h('div.tag-group', null, group.map((item) =>
        h('button.word', { 'data-id': item.id, class: active.has(item.id) && 'is-on', tabIndex: -1, onmousedown: (event: Event) => event.preventDefault(), onclick: () => this.run(item.id) }, h('kbd', null, item.key === '<Space>' ? t('keys.Space') : item.key), t(`menu.items.${item.id}`))))),
      ...(empty ? [] : [h('button.word.tag-more', { 'data-id': 'more', tabIndex: -1, onmousedown: (event: Event) => event.preventDefault(), onclick: () => { this.unfolded = !this.unfolded; this.draw(); } }, t(this.unfolded ? 'menu.fewer' : 'menu.more'))]),
    );
    if (focused) this.dom.querySelector<HTMLElement>(`[data-id="${focused}"]`)?.focus();
  }

  private fits({ only, several, always }: MenuItem): boolean {
    const { format, several: more, empty } = this.state();
    return (!only || !format || only === format) && (!several || more) && (!empty || !!always);
  }
  private run(id: string): void {
    this.hide();
    this.act(id);
  }

  private typed = '';
  private key(event: KeyboardEvent): void {
    const words = [...this.dom.querySelectorAll<HTMLElement>('button')];
    const at = words.indexOf(document.activeElement as HTMLElement);
    const move = { ArrowRight: 1, ArrowLeft: -1, Tab: event.shiftKey ? -1 : 1, ArrowDown: 6, ArrowUp: -6 }[event.key];
    if (move !== undefined) words[(at + move + words.length) % words.length]?.focus();
    else if (event.key === 'Escape') this.hide();
    else if (event.key.length === 1 && (event.key !== ' ' || this.state().several) && !event.metaKey && !event.ctrlKey) {
      this.typed += event.key === ' ' ? '<Space>' : event.key;
      const hit = ITEMS.find((item) => item.key === this.typed && this.fits(item));
      if (hit) this.run(hit.id);
      if (hit || !ITEMS.some((item) => item.key.startsWith(this.typed))) this.typed = '';
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }
}
