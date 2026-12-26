// The line at the bottom: where you are, what you have written, and what time it is.
import { FOX_IN_TEXT } from '../../shared/fox-art';
import { locale, t } from '../../shared/i18n';
import type { Mode } from '../editor/vim';
import { h } from './dom';

const MODES: Record<Mode, string> = {
  normal: 'NORMAL', insert: 'INSERT', visual: 'VISUAL', 'visual line': 'V-LINE', 'visual block': 'V-BLOCK', replace: 'REPLACE',
};

export interface StatusState {
  mode: Mode;
  name: string;
  dirty: boolean;
  pending: string;
  words: number;
  selected?: number;
}

/**
 * Words per minute as a line no bigger than a word, which is what Edward Tufte calls a
 * sparkline. The dot at the end is this minute.
 */
export function sparkline(values: readonly number[], width = 62, height = 15): string {
  if (values.length < 2 || !values.some((v) => v > 0)) return '';
  const top = Math.max(...values, 1);
  const x = (i: number) => 1 + (i * (width - 6)) / (values.length - 1);
  const y = (v: number) => height - 2.5 - (v / top) * (height - 5);
  const points = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true"><polyline points="${points}" fill="none" stroke="currentColor" stroke-width="1" stroke-linejoin="round"/><circle cx="${x(values.length - 1).toFixed(1)}" cy="${y(values[values.length - 1]).toFixed(1)}" r="1.9" fill="var(--accent)"/></svg>`;
}

/** Remembers how many words were written in each of the last minutes. */
export class Rhythm {
  private minutes = new Map<number, number>();
  private last: number | undefined;

  count(words: number, now = Date.now()): void {
    if (this.last !== undefined && words !== this.last) {
      const minute = Math.floor(now / 60_000);
      this.minutes.set(minute, (this.minutes.get(minute) ?? 0) + (words - this.last));
    }
    this.last = words;
  }
  /** Another document: start counting from there. */
  reset(words: number): void {
    this.last = words;
  }
  values(now = Date.now(), span = 30): number[] {
    const end = Math.floor(now / 60_000);
    const first = Math.max(end - span, Math.min(end - 4, ...this.minutes.keys()));
    return Array.from({ length: end - first + 1 }, (_, i) => Math.max(0, this.minutes.get(first + i) ?? 0));
  }
}

export class StatusBar {
  readonly dom: HTMLElement;
  /** Vim puts its command line here. */
  readonly command = h('div.bar-command');
  private readonly mode = h('span.bar-mode');
  private readonly name = h('button.bar-name', { tabIndex: -1, title: t('status.file') });
  private readonly pending = h('span.bar-pending');
  private readonly message = h('span.bar-message', { role: 'status', 'aria-live': 'polite' });
  private readonly words = h('button.bar-words', { tabIndex: -1, title: t('status.rhythm') });
  private readonly spark = h('span.bar-spark');
  private readonly count = h('span');
  private readonly clock = h('span.bar-clock');
  private timer: ReturnType<typeof setTimeout> | undefined;

  /** `over` is what lies over the line, when there is something to choose from. */
  constructor(act: (id: string) => void, over: HTMLElement) {
    this.name.onclick = () => act('files');
    this.words.onclick = () => act('count');
    this.words.append(this.spark, this.count);
    const fox = h('button.bar-fox', { tabIndex: -1, title: t('status.fox'), onclick: () => act('fox') }, FOX_IN_TEXT);
    this.dom = h('div.bar', null, h('div.bar-left', null, this.mode, this.name, this.pending, this.message), this.command, over, h('div.bar-right', null, this.words, fox, this.clock));
    this.tick();
    setInterval(() => this.tick(), 5000);
  }

  private tick(): void {
    this.clock.textContent = new Date().toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  }
  showClock(on: boolean): void {
    this.clock.hidden = !on;
  }

  /** `lasting` messages stay until the next thing happens. */
  say(text: string, lasting = false): void {
    clearTimeout(this.timer);
    this.message.textContent = text;
    this.dom.classList.toggle('has-message', !!text);
    if (text && !lasting) this.timer = setTimeout(() => this.say(''), 3500 + text.length * 45);
  }

  update(state: StatusState, rhythm: Rhythm): void {
    this.mode.textContent = MODES[state.mode];
    this.mode.dataset.mode = state.mode.split(' ')[0];
    this.name.textContent = state.name + (state.dirty ? '*' : '');
    this.pending.textContent = state.pending.replace(/<Space>/g, '␣').replace(/<([^>]+)>/g, '$1');
    this.count.textContent = state.selected === undefined ? t('status.words', { count: state.words }) : t('status.selected', { selected: state.selected, count: state.words });
    this.spark.innerHTML = sparkline(rhythm.values());
  }
}
