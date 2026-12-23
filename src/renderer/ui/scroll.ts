// A scroll bar on the left, as in Acme, where the hand does not cover the text.
import { h } from './dom';

export function scrollBar(): { dom: HTMLElement; attach: (scroller: HTMLElement) => void; update: () => void } {
  const thumb = h('div.scroll-thumb');
  const dom = h('div.scroll', { 'aria-hidden': 'true' }, thumb);
  let scroller: HTMLElement | undefined;
  const update = () => {
    if (!scroller) return;
    const { scrollHeight, clientHeight, scrollTop } = scroller;
    const size = Math.min(1, clientHeight / Math.max(1, scrollHeight));
    dom.classList.toggle('is-idle', size >= 1);
    thumb.style.height = `${Math.max(size * 100, 4)}%`;
    thumb.style.top = `${(scrollTop / Math.max(1, scrollHeight)) * 100}%`;
  };
  const watch = new ResizeObserver(update);
  dom.onpointerdown = (event) => {
    if (!scroller || event.button !== 0) return;
    const from = thumb.getBoundingClientRect();
    // Outside the thumb, the page moves so that the thumb ends up under the pointer.
    const grip = event.clientY >= from.top && event.clientY <= from.bottom ? event.clientY - from.top : from.height / 2;
    const move = (y: number) => {
      const box = dom.getBoundingClientRect();
      scroller!.scrollTop = ((y - box.top - grip) / box.height) * scroller!.scrollHeight;
    };
    move(event.clientY);
    dom.setPointerCapture(event.pointerId);
    dom.onpointermove = (e) => move(e.clientY);
    dom.onpointerup = () => (dom.onpointermove = null);
    event.preventDefault();
  };
  return {
    dom,
    attach(element) {
      if (scroller) watch.unobserve(scroller);
      scroller?.removeEventListener('scroll', update);
      scroller = element;
      element.addEventListener('scroll', update, { passive: true });
      watch.observe(element);
      update();
    },
    update,
  };
}
