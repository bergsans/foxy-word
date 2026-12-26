import { describe, expect, it, vi } from 'vitest';
import { Copies } from '../src/renderer/copies';
import type { Clip, Content } from '../src/renderer/formats/clip';

/** A computer with a clipboard, and somebody who copies things in another program. */
function computer({ shared = true } = {}) {
  let there: Content = { text: 'old' };
  const [read, box] = [vi.fn(() => there), [] as string[]];
  const copies = new Copies({ read, write: (content) => void (there = content), add: (clip) => void box.unshift(clip.text), shared: () => shared });
  let now = 10_000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  return {
    copies, read, box, there: () => there,
    /** The window gets to know about it in one of two ways. */
    elsewhere(content: Content, how: 'focus' | 'heard' = 'focus') {
      there = content;
      now += 60_000;
      if (how === 'focus') copies.away();
      else copies.heard();
    },
    p: () => copies.forFirst()?.text,
  };
}
const word = (text: string): Clip => ({ text });

describe('what was copied last', () => {
  it('is what p gives, wherever it was copied', () => {
    const { copies, p, elsewhere, there, box } = computer();
    copies.out(word('here'));
    expect([p(), there().text]).toEqual(['here', 'here']);
    elsewhere({ text: 'there' });
    expect(p()).toBe('there');
    expect(box).toEqual(['there', 'here']);
  });
  it('is asked for only when somebody may have copied something', () => {
    const { copies, p, elsewhere, read } = computer();
    copies.out(word('here'));
    p();
    expect(read).toHaveBeenCalledTimes(0);
    elsewhere({ text: 'there' });
    expect(read).toHaveBeenCalledTimes(0);
    p();
    p();
    expect(read).toHaveBeenCalledTimes(1);
  });
  it('is Vim’s own when something small was taken away after that', () => {
    const { copies, p, elsewhere, there } = computer();
    elsewhere({ text: 'there' });
    copies.aside();
    expect(p()).toBeUndefined();
    // It is still on the computer’s clipboard, and nobody has touched that.
    expect(copies.now()?.text).toBe('there');
    expect(p()).toBeUndefined();
    expect(there().text).toBe('there');
    elsewhere({ text: 'something else' });
    expect(p()).toBe('something else');
  });
  it('is the same thing once more, when it is copied once more', () => {
    const { copies, p, elsewhere } = computer();
    elsewhere({ text: 'there' }, 'heard');
    expect(p()).toBe('there');
    copies.aside();
    elsewhere({ text: 'there' }, 'heard');
    expect(p()).toBe('there');
    // Somebody who has only looked at something else has not copied anything.
    copies.aside();
    elsewhere({ text: 'there' }, 'focus');
    expect(p()).toBeUndefined();
  });
  it('is not somebody else’s because the computer says that something was copied here', () => {
    const { copies, p } = computer();
    copies.out(word('here'));
    copies.aside();
    expect(copies.heard()).toBe(false);
    expect(p()).toBeUndefined();
  });
  it('comes back with its form, but not when only the text is asked for', () => {
    const { copies, there } = computer();
    copies.out({ text: 'A **fox**', markdown: { midway: false } });
    const back = { text: there().text, html: `<meta charset='utf-8'>${there().html}` };
    copies.away();
    expect(copies.pasted(back)?.markdown).toBeTruthy();
    expect(copies.pasted({ text: back.text })).toEqual({ text: 'A **fox**' });
    expect(copies.forFirst()?.markdown).toBeTruthy();
  });
  it('still has its form when the text alone was pasted before anybody knew of it', () => {
    const { copies, p, elsewhere, read } = computer();
    elsewhere({ text: 'A fox', html: 'A <b>fox</b>' });
    expect(copies.pasted({ text: 'A fox' })).toEqual({ text: 'A fox' });
    expect(p()).toBe('A fox');
    expect(copies.forFirst()?.form?.spans).toHaveLength(1);
    expect(read).toHaveBeenCalledTimes(1);
  });
  it('stays apart from Vim’s registers when somebody wants that', () => {
    const { copies, p, elsewhere } = computer({ shared: false });
    copies.out(word('here'));
    elsewhere({ text: 'there' });
    expect(p()).toBeUndefined();
    expect(copies.now()?.text).toBe('there');
    // Something that is chosen in the box is wanted in the text.
    copies.out(word('chosen'), { first: true });
    expect(p()).toBe('chosen');
  });
  it('is nothing new when there is no text on the clipboard', () => {
    const { copies, p, elsewhere } = computer();
    copies.out(word('here'));
    elsewhere({ text: '' });
    expect(p()).toBe('here');
  });
});
