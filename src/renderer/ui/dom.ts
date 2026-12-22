// The little that is needed to build a window without a framework.
import { locale, t } from '../../shared/i18n';

type Child = Node | string | number | false | null | undefined | Child[];
type Props = Record<string, unknown>;

function add(parent: Node, child: Child): void {
  if (Array.isArray(child)) for (const each of child) add(parent, each);
  else if (child instanceof Node) parent.appendChild(child);
  else if (child !== null && child !== undefined && child !== false) parent.appendChild(document.createTextNode(String(child)));
}

/** `h('button.word', { onclick }, t('dialog.save'))` */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K | `${K}.${string}`, props?: Props | null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const [name, ...classes] = tag.split('.');
  const element = document.createElement(name) as HTMLElementTagNameMap[K];
  if (classes.length) element.className = classes.join(' ');
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') element.className = [element.className, value].filter(Boolean).join(' ');
    else if (key === 'html') element.innerHTML = value as string; // Only for our own drawings.
    else if (key === 'style' && typeof value === 'object') for (const [k, v] of Object.entries(value as object)) element.style.setProperty(k, String(v));
    else if (key.startsWith('on') || key in element) (element as unknown as Props)[key] = value;
    else element.setAttribute(key, value === true ? '' : String(value));
  }
  add(element, children);
  return element;
}

const drawing = (width: number, body: string) =>
  `<svg width="${width}" height="16" viewBox="0 0 ${width} 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
export const ICONS = {
  panel: drawing(20, '<rect x="1.2" y="1.2" width="17.6" height="13.6" rx="3.6"/><path d="M6 5.200v5.6"/>'),
  menu: drawing(18, '<path d="M2 3.500h14M2 8h14M2 12.500h14"/>'),
};

/** Keys drawn as small caps, next to what they do. */
export const caps = (keys: string[]): HTMLElement => h('span.caps', null, keys.map((key) => h('kbd', null, key)));

/** "i dag 14.30", "i går 9.05", "12 mars" */
export function when(time: number, now = Date.now()): string {
  const [then, today] = [new Date(time), new Date(now)];
  const clock = t('time.clock', { hours: String(then.getHours()), minutes: String(then.getMinutes()).padStart(2, '0') });
  const days = Math.round((new Date(today.toDateString()).getTime() - new Date(then.toDateString()).getTime()) / 86_400_000);
  if (days === 0) return t('time.today', { time: clock });
  if (days === 1) return t('time.yesterday', { time: clock });
  return then.toLocaleDateString(locale(), { day: 'numeric', month: 'long', ...(then.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) });
}
