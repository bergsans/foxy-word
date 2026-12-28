// How a picture stands in the text on the screen, whatever format it is written in.
import type { Size } from '../formats/pictures';

/** What is about as tall as the letters goes by them. Everything else goes by the width of the lines, which is not the same here as on paper. */
export const widthOf = ({ width, height }: Size, line: number, textSize: number, scale: number): string =>
  height > textSize * 3 ? `${Math.min(100, (width / line) * 100).toFixed(1)}%` : `${(width * scale).toFixed(1)}px`;

/** Somebody pulls at the corner of a picture. `share`: how much of the width of the lines it takes, in percent. */
export interface Pulled {
  id: string;
  share: number;
  done: boolean;
}
export const PULLED = 'fw-pulled';

/** `ratio`: how wide it is for each step in height. Then there is room for it before it has been loaded. */
export function pictureDom({ src, label, width, ratio, id }: { src: string; label: string; width?: string; ratio?: number; id?: string }): HTMLElement {
  const span = document.createElement('span');
  span.className = 'fw-object fw-object-image';
  const img = document.createElement('img');
  img.src = src;
  img.alt = label;
  img.draggable = false; // It is the text with the picture in it that is dragged.
  span.append(img);
  if (ratio) img.style.aspectRatio = ratio.toFixed(4);
  if (width) {
    span.style.width = width;
    if (id) span.append(corner(span, id));
  }
  return span;
}

/** What to pull at. It is on the side that is not held by the edge of the text. */
function corner(span: HTMLElement, id: string): HTMLElement {
  const dom = document.createElement('span');
  dom.className = 'fw-corner';
  dom.onmousedown = (event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  dom.onpointerdown = (event) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    dom.setPointerCapture(event.pointerId);
    const line = span.closest<HTMLElement>('.cm-line')!;
    const { paddingLeft, paddingRight, textAlign } = getComputedStyle(line);
    const across = line.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
    const { left, right, width } = span.getBoundingClientRect();
    let share = Math.round((width / across) * 100);
    const tell = (done: boolean) => span.dispatchEvent(new CustomEvent<Pulled>(PULLED, { bubbles: true, detail: { id, share, done } }));
    dom.onpointermove = ({ clientX }) => {
      const wide = textAlign === 'center' ? Math.abs(clientX - (left + right) / 2) * 2 : textAlign === 'right' ? right - clientX : clientX - left;
      share = Math.round(Math.max(3, Math.min(100, (wide / across) * 100)));
      span.style.width = `${share}%`;
      tell(false);
    };
    dom.onpointerup = dom.onpointercancel = () => {
      dom.onpointermove = dom.onpointerup = dom.onpointercancel = null;
      tell(true);
    };
  };
  return dom;
}
