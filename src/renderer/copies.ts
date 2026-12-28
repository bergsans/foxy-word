// What was copied last, here or in another program. The computer's clipboard and Vim's first
// register are one and the same, until something has come to only one of them.
import { clipFrom, forOthers, type Clip, type Content } from './formats/clip';

export interface CopiesHost {
  /** What is on the computer's clipboard. It waits for it. */
  read(): Content;
  write(content: Content): void;
  /** Something for the box of copies. `kept` is false for what was only taken away. */
  add(clip: Clip, kept: boolean): void;
  /** Whether Vim's first register is the computer's clipboard. */
  shared(): boolean;
}

export class Copies {
  /** What is on the computer's clipboard, as far as anybody knows here, and what was said to be there. */
  private clip?: Clip;
  private content: Required<Omit<Content, 'picture'>> = { text: '', html: '', id: '' };
  /** Nobody can have put anything else there since. */
  private sure = false;
  /** Vim's first register gives the same. */
  private first = false;
  /** It has something of its own, which came after what somebody may have copied somewhere else. */
  private later = false;
  /** Something has been copied somewhere else, and it may well be the same thing once more. */
  private again = false;
  /** When something was given to the computer. */
  private given = -Infinity;
  /** Goes up when something has happened, for whoever is waiting for news from the clipboard. */
  turn = 0;

  constructor(private readonly host: CopiesHost) {}

  /** Copied or cut here. `first`: it is what `p` gives, whatever the settings say. */
  out(clip: Clip, { kept = true, first = this.host.shared() } = {}): void {
    const { text, html = '', picture } = forOthers(clip);
    const id = picture ? crypto.randomUUID() : '';
    Object.assign(this, { clip, content: { text, html, id }, sure: true, first, later: false, again: false, given: performance.now() });
    this.turn++;
    this.host.write({ text, ...(html && { html }), ...(picture && { picture, id }) });
    this.host.add(clip, kept);
  }

  /** Vim's first register has got something that nobody else is to have. */
  aside(): void {
    this.first = false;
    this.later = !this.sure;
  }

  /** Somebody has been somewhere else, and may have copied something there. */
  away(): void {
    this.sure = this.later = false;
    this.turn++;
  }
  /** The computer says that something has come to its clipboard. It takes a while to say it, also about what was copied here. */
  heard(): boolean {
    if (performance.now() - this.given < 2000) return false;
    this.away();
    return (this.again = true);
  }

  /** Somebody pastes this. */
  pasted(content: Content): Clip | undefined {
    const text = content.text.replace(/\r\n?/g, '\n');
    const same = this.sure && text === this.content.text;
    if (content.html || !text || (this.sure && !same) || (same && !this.content.html)) return this.came(content);
    // Only the text was asked for, or there is no more than that. Nobody can tell from here.
    const clip = clipFrom({ text });
    this.host.add(clip, true);
    return clip;
  }

  /** This is on the computer's clipboard now. */
  came({ text, html = '', picture, id = '' }: Content): Clip | undefined {
    if (!text && !html && !picture) return undefined;
    text = text.replace(/\r\n?/g, '\n');
    // Programs and computers put their own things before the HTML and after it.
    const known = !!this.clip && (picture || this.content.id ? !!id && id === this.content.id : text === this.content.text && (this.content.html ? html.includes(this.content.html) : !html));
    if (!known) {
      Object.assign(this, { clip: clipFrom({ text, html, picture }), content: { text, html, id } });
      this.host.add(this.clip!, true);
    }
    if (!known || this.again) this.first = this.host.shared() && !this.later;
    this.sure = true;
    this.later = this.again = false;
    this.turn++;
    return this.clip;
  }

  /** What is on the computer's clipboard. */
  now(): Clip | undefined {
    if (!this.sure) this.came(this.host.read());
    return this.clip;
  }

  /** What Vim's first register is to give. Nothing, when it has something of its own. */
  forFirst(): Clip | undefined {
    if (!this.host.shared() && !this.first) return undefined;
    if (this.later) return undefined;
    const clip = this.host.shared() ? this.now() : this.clip;
    return this.first ? clip : undefined;
  }
  /** The same, as far as it is known already. */
  get known(): Clip | undefined {
    return this.first ? this.clip : undefined;
  }
}
