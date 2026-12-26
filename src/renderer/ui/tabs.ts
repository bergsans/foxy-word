// The files that are open, as names in a tag line. They show when there is more than one. The
// number is the one that goes before gt.
import { t } from '../../shared/i18n';
import { h } from './dom';

export interface Tab {
  name: string;
  path?: string;
  dirty: boolean;
  /** Where it is, when another one has the same name. */
  folder?: string;
}

/** Names that are the same get their folders with them. */
export function toTell(files: { name: string; path?: string; dirty: boolean }[]): Tab[] {
  const count = new Map<string, number>();
  for (const { name } of files) count.set(name, (count.get(name) ?? 0) + 1);
  return files.map(({ name, path, dirty }) => ({ name, path, dirty, folder: count.get(name)! > 1 ? path?.split(/[\\/]/).at(-2) : undefined }));
}

export class Tabs {
  readonly dom = h('div.tabs', { role: 'tablist', 'aria-label': t('tabs.title') });

  constructor(private readonly host: { go(at: number): void; close(at: number): void }) {
    new ResizeObserver(() => this.reveal()).observe(this.dom);
  }

  /** `at` is the one that somebody is in, and `shown` those that can be seen. */
  show(tabs: Tab[], at: number, shown: number[] = [at]): void {
    const still = (event: Event) => event.preventDefault(); // The keyboard stays with the text, and on Linux the middle button pastes nothing into it.
    this.dom.replaceChildren(...tabs.map(({ name, folder, path, dirty }, i) =>
      h('div.tab', { class: i === at ? 'is-current' : shown.includes(i) && 'is-shown', onmouseup: still, onauxclick: (event: MouseEvent) => event.button === 1 && this.host.close(i) },
        h('button.tab-name', { role: 'tab', tabIndex: -1, 'aria-selected': String(i === at), title: path ?? name, onmousedown: still, onclick: () => this.host.go(i) },
          h('kbd', null, String(i + 1)),
          h('span.tab-words', null, name, dirty && h('span.tab-dirty', null, '*'), folder && h('span.tab-folder', null, folder))),
        h('button.tab-close', { tabIndex: -1, title: t('tabs.close', { name }), 'aria-label': t('tabs.close', { name }), onmousedown: still, onclick: () => this.host.close(i) }, '×'))));
    this.reveal();
  }
  /** When there is not room for all of them, the one on the page is among those that show. */
  private reveal(): void {
    this.dom.querySelector('.is-current')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}
