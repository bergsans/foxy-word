// The menu is a tag line, as in Acme: words at the top of the window that do what they say.
// It is put away until you ask for it, with the mouse or with the space bar.
import type { Format } from '../../shared/document';
import type { MenuKey } from '../editor/vim';
import { h } from './dom';

export interface MenuItem {
  id: string;
  /** Pressed after the space bar. */
  key: string;
  label: string;
  /** Only shown when the menu is unfolded. */
  extra?: boolean;
  only?: Format;
  /** b, i, u… wait for something to work on, as `d` does. */
  operator?: boolean;
}

export const MENU: MenuItem[][] = [
  [{ id: 'new', key: 'n', label: 'Nytt' }, { id: 'files', key: 'e', label: 'Filer' }, { id: 'save', key: 'w', label: 'Spara' }, { id: 'clips', key: 'y', label: 'Urklipp' }],
  [
    { id: 'bold', key: 'b', label: 'Fet', operator: true }, { id: 'italic', key: 'i', label: 'Kursiv', operator: true },
    { id: 'underline', key: 'u', label: 'Understruken', operator: true }, { id: 'strike', key: 's', label: 'Genomstruken', operator: true, extra: true },
    { id: 'highlight', key: 'h', label: 'Överstruken', operator: true, extra: true }, { id: 'code', key: 'c', label: 'Kod', operator: true, extra: true },
    { id: 'clear', key: 'r', label: 'Rensa', extra: true, only: 'docx' },
  ],
  [
    { id: 'h1', key: '1', label: 'Rubrik' }, { id: 'h2', key: '2', label: 'Mellanrubrik' }, { id: 'h3', key: '3', label: 'Underrubrik', extra: true },
    { id: 'body', key: '0', label: 'Brödtext', extra: true }, { id: 'quote', key: 'q', label: 'Citat' }, { id: 'bullet', key: 'l', label: 'Lista' },
    { id: 'number', key: 'o', label: 'Numrerad', extra: true }, { id: 'indent-style', key: 'p', label: 'Indrag', only: 'docx' },
    { id: 'align-left', key: 'al', label: 'Vänster', extra: true, only: 'docx' }, { id: 'align-center', key: 'ac', label: 'Centrera', extra: true, only: 'docx' },
    { id: 'align-right', key: 'ar', label: 'Höger', extra: true, only: 'docx' }, { id: 'align-justify', key: 'aj', label: 'Raka kanter', extra: true, only: 'docx' },
  ],
  [
    { id: 'font', key: 'f', label: 'Typsnitt' }, { id: 'theme', key: 't', label: 'Tema', extra: true }, { id: 'focus', key: 'z', label: 'Fokus', extra: true },
    { id: 'fullscreen', key: 'F', label: 'Helskärm', extra: true }, { id: 'scripts', key: 'x', label: 'Skript' },
  ],
  [{ id: 'settings', key: ',', label: 'Inställningar' }, { id: 'fox', key: '?', label: 'Räven' }],
];
const ITEMS = MENU.flat();
/** The formatting operators are defined in vim.ts, since they wait for a motion. */
export const MENU_KEYS: MenuKey[] = ITEMS.filter((item) => !item.operator).map(({ id, key }) => ({ id, key }));

const TARGETS: [keys: string, label: string][] = [['iw', 'ordet'], ['is', 'meningen'], ['ip', 'stycket'], ['$', 'resten av raden'], ['3w', 'tre ord']];

export class TagLine {
  readonly dom: HTMLElement;
  private shown: 'closed' | 'peek' | 'open' = 'closed';
  private unfolded = false;
  private pending: string | undefined;

  constructor(
    private readonly act: (id: string) => void,
    private readonly state: () => { format?: Format; active: Set<string> },
    private readonly closed: () => void,
  ) {
    this.dom = h('div.tag', { role: 'toolbar', 'aria-label': 'Meny', hidden: true, onkeydown: (event: KeyboardEvent) => this.key(event) });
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
    const { format, active } = this.state();
    this.dom.hidden = false;
    if (this.pending) {
      const item = ITEMS.find((it) => it.id === this.pending)!;
      const twice = [item.key.repeat(2), 'hela raden'] as [string, string];
      this.dom.replaceChildren(h('span.tag-lead', null, `${item.label}:`), h('div.tag-group', null, [...TARGETS, twice].map(([keys, label]) => h('span.word', null, h('kbd', null, keys), label))));
      return;
    }
    const focused = this.dom.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.id : undefined;
    const groups = MENU.map((group) => group.filter((item) => (this.unfolded || !item.extra) && (!item.only || !format || item.only === format))).filter((group) => group.length);
    this.dom.replaceChildren(
      ...groups.map((group) => h('div.tag-group', null, group.map((item) =>
        h('button.word', { 'data-id': item.id, class: active.has(item.id) && 'is-on', tabIndex: -1, onmousedown: (event: Event) => event.preventDefault(), onclick: () => this.run(item.id) }, h('kbd', null, item.key), item.label)))),
      h('button.word.tag-more', { tabIndex: -1, onclick: () => { this.unfolded = !this.unfolded; this.draw(); } }, this.unfolded ? 'Färre' : 'Fler'),
    );
    if (focused) this.dom.querySelector<HTMLElement>(`[data-id="${focused}"]`)?.focus();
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
    else if (event.key.length === 1 && event.key !== ' ' && !event.metaKey && !event.ctrlKey) {
      this.typed += event.key;
      const hit = ITEMS.find((item) => item.key === this.typed);
      if (hit) this.run(hit.id);
      if (hit || !ITEMS.some((item) => item.key.startsWith(this.typed))) this.typed = '';
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }
}
