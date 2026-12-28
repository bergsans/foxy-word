// What has been copied and cut, the latest first. The marked one is what `p` puts in, and what
// other programs get when you paste there.
import { t } from '../../shared/i18n';
import { pictureIn, type Clip } from '../formats/clip';
import { addressOf } from '../formats/pictures';
import { h } from './dom';

const LIMIT = 12;
/** What tells one from another: the words, or the picture when there are none. */
const saying = (clip: Clip): string | Uint8Array | undefined => pictureIn(clip) ?? clip.text.replace(/\n$/, '');

export class Clips {
  readonly dom: HTMLElement;
  private readonly list = h('div.clips-list', { role: 'listbox', tabIndex: 0, 'aria-label': t('clips.title') });
  private clips: Clip[] = [];
  private at = 0;

  constructor(private readonly host: { choose(clip: Clip): void; current(): Clip; leave(): void; paste(): void }) {
    this.dom = h('aside.clips', { hidden: true },
      h('header.tree-tag', null, h('span.tree-title', null, t('clips.title')), h('button.word', { tabIndex: -1, onclick: () => this.toggle() }, h('kbd', null, 'esc'), t('dialog.close'))),
      this.list,
      h('footer.tree-keys', null, h('span', null, h('kbd', null, '1–9'), t('clips.choose')), h('span', null, h('kbd', null, 'p'), t('clips.paste'))));
    this.list.onkeydown = (event) => this.key(event);
    // Only the marking changes: a list that was drawn anew under the mouse would lose the click.
    this.list.onfocus = this.list.onblur = () => this.mark();
  }

  get isOpen(): boolean {
    return !this.dom.hidden;
  }

  /** Single letters that were only deleted are not worth remembering. */
  add(clip: Clip, kept = true): void {
    if (!pictureIn(clip) && (!clip.text.trim() || (!kept && clip.text.trim().length < 2))) return;
    const same = (other: Clip) => saying(other) === saying(clip);
    // Formatting that is already known is kept, when the same text comes back without it.
    const known = this.clips.find(same);
    this.clips = [clip.form || clip.markdown || !known ? clip : known, ...this.clips.filter((other) => !same(other))].slice(0, LIMIT);
    this.at = 0;
    this.draw();
  }

  toggle(): void {
    if (this.isOpen) {
      this.dom.hidden = true;
      return this.host.leave();
    }
    this.dom.hidden = false;
    this.at = Math.max(0, this.marked());
    this.draw();
    this.list.focus();
  }

  private marked(): number {
    const now = saying(this.host.current());
    return this.clips.findIndex((clip) => saying(clip) === now);
  }

  private choose(at: number): void {
    const clip = this.clips[at];
    if (!clip) return;
    this.at = at;
    this.host.choose(clip);
    this.draw();
  }

  draw(): void {
    if (!this.isOpen) return;
    const marked = this.marked();
    this.list.replaceChildren(...(this.clips.length
      ? this.clips.map((clip, i) => h('button.clip', { role: 'option', tabIndex: -1, 'aria-selected': String(i === marked), onmousedown: (event: Event) => event.preventDefault(), onclick: () => { this.choose(i); this.host.leave(); } },
          h('kbd', null, i < 9 ? String(i + 1) : ''), pictureIn(clip) ? h('img.clip-picture', { src: addressOf(pictureIn(clip)!), alt: t('word.picture') }) : h('span.clip-text', null, clip.text.trim().slice(0, 400))))
      : [h('p.tree-empty', null, t('clips.empty'))]));
    this.mark();
  }
  private mark(): void {
    const here = this.dom.contains(document.activeElement);
    [...this.list.querySelectorAll('.clip')].forEach((row, i) => row.classList.toggle('is-at', here && i === this.at));
  }

  private key(event: KeyboardEvent): void {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const { key } = event;
    if (key === 'j' || key === 'ArrowDown') this.at = Math.min(this.clips.length - 1, this.at + 1);
    else if (key === 'k' || key === 'ArrowUp') this.at = Math.max(0, this.at - 1);
    else if (key === 'Enter' || key === ' ') this.choose(this.at);
    else if (/^[1-9]$/.test(key)) this.choose(Number(key) - 1);
    else if (key === 'p') {
      this.choose(this.at);
      this.host.leave();
      this.host.paste();
      return event.preventDefault();
    } else if (key === 'Escape' || key === 'q') {
      this.dom.hidden = true;
      this.host.leave();
    } else return;
    event.preventDefault();
    event.stopPropagation();
    this.draw();
    this.list.children[this.at]?.scrollIntoView({ block: 'nearest' });
  }
}
