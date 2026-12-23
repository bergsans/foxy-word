// A small box below something in the text, with what can be done about it: what a misspelt word
// may have been, or how a sentence could go. One key or one click is enough.
import { h } from './dom';

export interface Place {
  left: number;
  top: number;
  bottom: number;
}
export interface Row {
  key: string;
  what: string | Node;
  /** Something that would stand in the text, and looks like it. */
  word?: boolean;
  act: () => void;
}

export class Suggestions {
  readonly dom = h('div.suggest', { hidden: true, tabIndex: -1, role: 'listbox' });
  private rows: Row[] = [];
  private at = 0;
  private left: (() => void) | undefined;

  constructor(private readonly leave: () => void) {
    this.dom.onkeydown = (event) => this.key(event);
    this.dom.onblur = () => {
      const { left } = this;
      this.hide();
      left?.();
    };
  }

  get isOpen(): boolean {
    return !this.dom.hidden;
  }

  /** `none` is what to say when there is no word among them. `left`: somebody has gone somewhere else without choosing. */
  show(title: string, rows: Row[], place: Place, { none, left }: { none?: string; left?: () => void } = {}): void {
    this.rows = rows;
    this.left = left;
    this.dom.setAttribute('aria-label', title);
    this.dom.replaceChildren(...(none && !rows.some(({ word }) => word) ? [h('p.suggest-none', null, none)] : []), ...rows.map(({ key, what, word }, i) =>
      h(`button.suggest-${word ? 'word' : 'other'}` as 'button', {
        tabIndex: -1, role: 'option', onclick: () => this.choose(i),
        onmousedown: (event: Event) => event.preventDefault(),
        // A pointer that happens to be there when the box opens has not chosen anything.
        onmousemove: ({ movementX, movementY }: MouseEvent) => (movementX || movementY) && this.mark(i),
      }, h('kbd', null, key), h('span', null, what))));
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
    this.left = undefined;
    this.dom.hidden = true;
  }

  private mark(at: number): void {
    this.at = Math.max(0, Math.min(this.rows.length - 1, at));
    for (const [i, button] of [...this.dom.querySelectorAll('button')].entries()) {
      button.classList.toggle('is-at', i === this.at);
      button.setAttribute('aria-selected', String(i === this.at));
    }
  }
  private choose(at: number): void {
    this.hide();
    this.rows[at]?.act();
  }

  private key(event: KeyboardEvent): void {
    if (event.metaKey || event.ctrlKey || event.altKey || event.key === 'Shift') return;
    const { key } = event;
    const row = this.rows.findIndex((each) => each.key === (key === 'Escape' ? 'q' : key));
    if (row >= 0) this.choose(row);
    else if (key === 'Enter' || key === ' ') this.choose(this.at);
    else if (key === 'j' || key === 'ArrowDown') this.mark(this.at + 1);
    else if (key === 'k' || key === 'ArrowUp') this.mark(this.at - 1);
    else if (key === 'Escape' || key === 'q') {
      this.hide();
      this.leave();
    }
    // Nothing else gets through to the text.
    event.preventDefault();
    event.stopPropagation();
  }
}
