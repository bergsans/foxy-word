// What a misspelt word may have been, in a small box below it. One key or one click puts it right.
import { t } from '../../shared/i18n';
import { h } from './dom';

export interface Place {
  left: number;
  top: number;
  bottom: number;
}

export class Suggestions {
  readonly dom = h('div.suggest', { hidden: true, tabIndex: -1, role: 'listbox', 'aria-label': t('spell.title') });
  /** What there is to choose between. The last one adds the word to the list. */
  private rows: { button: HTMLElement; act: () => void }[] = [];
  private at = 0;

  constructor(private readonly host: { choose(word: string): void; learn(): void; leave(): void }) {
    this.dom.onkeydown = (event) => this.key(event);
    this.dom.onblur = () => this.hide();
  }

  get isOpen(): boolean {
    return !this.dom.hidden;
  }

  show(words: string[], place: Place): void {
    this.rows = [];
    const row = (kind: string, key: string, what: string, act: () => void) => {
      const i = this.rows.length;
      const button = h(`button.${kind}` as 'button', {
        tabIndex: -1, role: 'option', onclick: () => this.choose(i),
        onmousedown: (event: Event) => event.preventDefault(),
        // A pointer that happens to be there when the box opens has not chosen anything.
        onmousemove: ({ movementX, movementY }: MouseEvent) => (movementX || movementY) && this.mark(i),
      }, h('kbd', null, key), h('span', null, what));
      this.rows.push({ button, act });
      return button;
    };
    this.dom.replaceChildren(
      ...(words.length ? words.map((word, i) => row('suggest-word', String(i + 1), word, () => this.host.choose(word))) : [h('p.suggest-none', null, t('spell.none'))]),
      row('suggest-add', 'g', t('spell.add'), () => this.host.learn()));
    this.dom.hidden = false;
    this.move(place);
    this.mark(0);
    this.dom.focus({ preventScroll: true });
  }
  /** `place` is where the word is, in the element that the box is in. The box is below it, or above it when there is no room, and never outside. */
  move({ left, top, bottom }: Place): void {
    const { offsetWidth: width, offsetHeight: height } = this.dom;
    const { clientWidth, clientHeight } = this.dom.parentElement!;
    const inset = this.dom.querySelector('span')!.offsetLeft + this.dom.clientLeft; // The words stand right below the one that is wrong.
    const above = top - height - 6;
    const lowest = clientHeight - height - 6;
    this.dom.style.left = `${Math.max(8, Math.min(left - inset, clientWidth - width - 8))}px`;
    this.dom.style.top = `${Math.max(6, bottom + 6 > lowest && above > 6 ? above : Math.min(bottom + 6, lowest))}px`;
  }
  hide(): void {
    this.dom.hidden = true;
  }

  private mark(at: number): void {
    this.at = Math.max(0, Math.min(this.rows.length - 1, at));
    for (const [i, { button }] of this.rows.entries()) {
      button.classList.toggle('is-at', i === this.at);
      button.setAttribute('aria-selected', String(i === this.at));
    }
  }
  private choose(at: number): void {
    this.hide();
    this.rows[at]?.act();
  }

  private key(event: KeyboardEvent): void {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const { key } = event;
    if (key === 'Enter' || key === ' ') this.choose(this.at);
    else if (key === 'g') this.choose(this.rows.length - 1);
    else if (/^[1-9]$/.test(key)) {
      if (Number(key) < this.rows.length) this.choose(Number(key) - 1);
    } else if (key === 'j' || key === 'ArrowDown') this.mark(this.at + 1);
    else if (key === 'k' || key === 'ArrowUp') this.mark(this.at - 1);
    else if (key === 'Escape' || key === 'q') {
      this.hide();
      this.host.leave();
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }
}
