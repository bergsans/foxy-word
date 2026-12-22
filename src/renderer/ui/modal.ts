// What opens on top of the text: a window like the others, with a tag line and no ornament.
import { t } from '../../shared/i18n';
import { h } from './dom';

export interface Modal {
  dom: HTMLDialogElement;
  body: HTMLElement;
  close: () => void;
}

let current: Modal | undefined;
export const openModal = (): Modal | undefined => current;

export function modal(name: string, title: string, options: { onClose?: () => void; tag?: (Node | string)[] } = {}): Modal {
  current?.close();
  const body = h('div.modal-body');
  const close = () => {
    if (!dom.open) return;
    dom.close();
    dom.remove();
    if (current === self) current = undefined;
    options.onClose?.();
  };
  const dom = h('dialog.modal', { class: `modal-${name}`, 'aria-label': title },
    h('header.modal-tag', null, h('span.modal-title', null, title), ...(options.tag ?? []), h('button.word.modal-close', { onclick: () => close(), tabIndex: -1 }, h('kbd', null, 'esc'), t('dialog.close'))),
    body);
  const self: Modal = { dom, body, close };
  dom.addEventListener('cancel', (event) => {
    event.preventDefault();
    close();
  });
  // Caps Lock arrives as an Escape of our own making, which the browser does not act on.
  dom.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  });
  dom.addEventListener('mousedown', (event) => {
    if (event.target === dom) close();
  });
  document.body.append(dom);
  dom.showModal();
  current = self;
  return self;
}

export interface Choice {
  title: string | Node;
  about?: string | Node;
  /** What the filter looks at. */
  words: string;
  current?: boolean;
  run: () => void;
}

/** A list to choose from, with a line to type in. Arrows, Ctrl+N and Ctrl+P move, Enter chooses. */
export function picker(name: string, title: string, choices: Choice[] | ((filter: string) => Choice[]), options: { placeholder: string; empty?: string | Node; onClose?: () => void; below?: Node }): Modal {
  const view = modal(name, title, { onClose: options.onClose });
  let shown: Choice[] = [];
  let at = 0;
  const list = h('div.pick-list', { role: 'listbox' });
  const input = h('input.pick-input', { type: 'text', placeholder: options.placeholder, spellcheck: false, 'aria-label': options.placeholder });
  const mark = () => {
    [...list.children].forEach((row, i) => row.classList.toggle('is-at', i === at));
    list.children[at]?.scrollIntoView({ block: 'nearest' });
  };
  const draw = () => {
    const wanted = input.value.trim().toLowerCase();
    const all = typeof choices === 'function' ? choices(wanted) : choices.filter((c) => c.words.toLowerCase().includes(wanted));
    shown = all;
    at = Math.max(0, wanted ? 0 : all.findIndex((c) => c.current));
    list.replaceChildren(...(all.length ? all.map((choice, i) => h('div.pick', {
      role: 'option', class: choice.current && 'is-current', onmousemove: () => { if (at !== i) { at = i; mark(); } }, onclick: () => { view.close(); choice.run(); },
    }, h('span.pick-title', null, choice.title), choice.about && h('span.pick-about', null, choice.about))) : [h('div.pick-empty', null, options.empty ?? t('dialog.none'))]));
    mark();
  };
  input.oninput = draw;
  input.onkeydown = (event) => {
    const step = event.key === 'ArrowDown' || (event.ctrlKey && /^[nj]$/.test(event.key)) ? 1 : event.key === 'ArrowUp' || (event.ctrlKey && /^[pk]$/.test(event.key)) ? -1 : 0;
    if (step && shown.length) {
      at = (at + step + shown.length) % shown.length;
      mark();
    } else if (event.key === 'Enter' && shown[at]) {
      const choice = shown[at];
      view.close();
      choice.run();
    } else return;
    event.preventDefault();
  };
  view.body.append(input, list, ...(options.below ? [options.below] : []));
  draw();
  input.focus();
  return view;
}
