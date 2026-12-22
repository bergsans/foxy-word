// The first page: two windows with the same text in them, as Markdown and as a Word document.
// Choosing between the two is choosing what you want to look at while you write.
import type { Draft, Recent } from '../../shared/api';
import type { Format } from '../../shared/document';
import { fox } from '../../shared/fox-art';
import { h, when } from './dom';

export interface StartActions {
  fresh(format: Format, byMouse: boolean): void;
  open(path: string): void;
  recover(id: string): void;
  forget(id: string): void;
  act(id: string): void;
}

const kbd = (key: string) => h('kbd', null, key);

export class StartPage {
  readonly dom = h('main.start', { hidden: true, tabIndex: -1 });
  private recent: Recent[] = [];

  constructor(private readonly actions: StartActions) {
    this.dom.onkeydown = (event) => this.key(event);
  }

  get isOpen(): boolean {
    return !this.dom.hidden;
  }

  show(recent: Recent[], drafts: Omit<Draft, 'data'>[]): void {
    this.recent = recent.slice(0, 7);
    const sample = (format: Format, name: string, key: string, about: string, ...text: Node[]) =>
      h('button.sheet', { class: `sheet-${format}`, onclick: (event: MouseEvent) => this.actions.fresh(format, event.detail > 0) },
        h('span.sheet-tag', null, h('span.sheet-box'), name, h('span.sheet-key', null, kbd(key))),
        h('span.sheet-text', null, ...text),
        h('span.sheet-about', null, about));
    const line = (...parts: (string | Node)[]) => h('span', null, ...parts);
    this.dom.replaceChildren(
      h('div.start-page', null,
        h('h1.start-title', null, 'Vad ska du skriva?'),
        h('div.sheets', null,
          sample('md', 'MD', 'm', 'Ren text med enkla tecken. Går att öppna överallt.',
            line('# Räven och tangenten'), line(), line('Någon hade *stulit* Esc.'), line('**Igen.**')),
          sample('docx', 'DOC', 'd', 'Word-dokument. Du ser formen medan du skriver.',
            h('span.sheet-h1', null, 'Räven och tangenten'), line('Någon hade ', h('i', null, 'stulit'), ' Esc.'), line(h('b', null, 'Igen.')))),
        (this.recent.length > 0 || drafts.length > 0) && h('div.start-lists', null,
          this.recent.length > 0 && h('section', null, h('h2', null, 'Senast'), h('ol.start-list', null, this.recent.map((file, i) =>
            h('li', null, h('button', { onclick: () => this.actions.open(file.path) }, kbd(String(i + 1)), h('span.start-name', null, file.name), h('span.start-note', null, file.folder)))))),
          drafts.length > 0 && h('section', null, h('h2', null, 'Osparat'), h('ol.start-list', null, drafts.slice(0, 5).map((draft) =>
            h('li', null,
              h('button', { onclick: () => this.actions.recover(draft.id) }, h('span.start-name', null, draft.title || 'Utan namn'), h('span.start-note', null, when(draft.saved))),
              h('button.start-forget', { title: 'Släng utkastet', 'aria-label': `Släng utkastet ${draft.title}`, onclick: () => this.actions.forget(draft.id) }, 'släng')))))),
        h('nav.start-keys', null,
          ...([['e', 'Öppna fil', 'open'], ['f', 'Mapp', 'files'], [',', 'Inställningar', 'settings'], ['?', 'Fråga räven', 'fox']] as const).map(([key, label, id]) =>
            h('button.word', { onclick: () => this.actions.act(id) }, kbd(key), label))),
      ),
      h('button.start-fox', { title: 'Fråga räven', 'aria-label': 'Fråga räven', onclick: () => this.actions.act('fox'), html: fox('is-awake is-painted', 0.9) }),
    );
    this.dom.hidden = false;
    this.dom.focus();
  }

  hide(): void {
    this.dom.hidden = true;
  }

  private key(event: KeyboardEvent): void {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const { key } = event;
    if (key === 'm') this.actions.fresh('md', false);
    else if (key === 'd') this.actions.fresh('docx', false);
    else if (/^[1-9]$/.test(key) && this.recent[Number(key) - 1]) this.actions.open(this.recent[Number(key) - 1].path);
    else if (key === 'e' || key === 'o') this.actions.act('open');
    else if (key === 'f') this.actions.act('files');
    else if (key === ',') this.actions.act('settings');
    else if (key === '?') this.actions.act('fox');
    else if (key === ':') this.actions.act('quit');
    else return;
    event.preventDefault();
  }
}
