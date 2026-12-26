// What Tab has to offer on the command line, in a row above it. Tab goes from one to the next, and
// after the last one comes what somebody had written themselves.
import type { Fitting } from '../complete';
import { h } from './dom';

interface Offered extends Fitting {
  input: HTMLInputElement;
  /** What was written, and what stands there now. */
  line: string;
  shown: string;
  /** The one that stands there, or -1 for none of them. */
  at: number;
}

export class Wild {
  readonly dom = h('div.bar-wild', { hidden: true, role: 'listbox' });
  private now: Offered | undefined;

  constructor(private readonly find: (line: string) => Promise<Fitting | undefined>) {}

  async step(input: HTMLInputElement, by: 1 | -1): Promise<void> {
    if (this.now?.input !== input || this.now.shown !== input.value) {
      const line = input.value;
      const found = await this.find(line);
      if (input.value !== line || !input.isConnected) return; // Somebody has gone on writing.
      this.hide();
      if (!found?.all.length) return;
      this.now = { ...found, input, line, shown: line, at: -1 };
    }
    const { now } = this;
    const { all, line, from } = now;
    now.at = ((now.at + 1 + by + all.length + 1) % (all.length + 1)) - 1;
    now.shown = now.at < 0 ? line : line.slice(0, from) + all[now.at];
    input.value = now.shown;
    input.setSelectionRange(now.shown.length, now.shown.length);
    input.scrollLeft = input.scrollWidth;
    // When there is only one, the next Tab goes on from there, into a folder if that is what it is.
    if (all.length === 1) this.now = undefined;
    else this.draw(now);
  }
  hide(): void {
    this.now = undefined;
    this.dom.hidden = true;
  }

  private draw({ all, at }: Offered): void {
    this.dom.replaceChildren(...all.map((name, i) => h('span.wild', { class: i === at && 'is-at', role: 'option', 'aria-selected': String(i === at) }, name)));
    this.dom.hidden = false;
    if (at < 0) this.dom.scrollLeft = 0;
    else this.dom.children[at].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}
