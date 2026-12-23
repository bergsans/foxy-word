// `:grep` in the window: everything that was found, one place to each line with the words in a
// column of their own, as in a concordance, and the way from one of them to the next.
import type { EditorView } from '@codemirror/view';
import type { FoxyApi } from '../shared/api';
import { findHit, readGrep, type GrepRequest, type Hit } from '../shared/grep';
import { t } from '../shared/i18n';
import { OBJECT, PAGE_BREAK, SOFT_BREAK } from '../shared/rich';
import { fileName } from './document';
import { pointAt } from './editor/grammar';
import { leap } from './editor/vim';
import { h } from './ui/dom';
import { picker } from './ui/modal';

export interface SearchHost {
  api: FoxyApi;
  /** Where to look. */
  folder(): Promise<string | undefined>;
  about(): Pick<GrepRequest, 'capitals' | 'unsaved'>;
  open(path: string): Promise<EditorView | undefined>;
  /** Tells later whether somebody still sits and waits, and has not gone on with something else. */
  waiting(): () => boolean;
  say(message: string, lasting?: boolean): void;
  leave(): void;
}

const SIGNS = new RegExp(`[${OBJECT}${PAGE_BREAK}${SOFT_BREAK}\\t]`, 'g');
const shown = (text: string): string => text.replace(SIGNS, ' ');

export class Search {
  private hits: Hit[] = [];
  private pattern = '';
  private folder = '';
  private more = false;
  private at = -1;
  private count = 0;

  constructor(private readonly host: SearchHost) {}

  async start(line: string): Promise<void> {
    const { host } = this;
    const asked = readGrep(line);
    if ('wrong' in asked) return host.say(t('grep.flag', { flag: asked.wrong }));
    if (!asked.pattern) return host.say(t('grep.what'));
    const folder = await host.folder();
    if (!folder) return host.say(t('grep.nowhere'));
    const count = ++this.count;
    const isWaiting = host.waiting();
    const name = `${fileName(folder) || folder}/`;
    host.say(t('grep.searching', { folder: name }), true);
    const found = await host.api.grep({ ...asked, ...host.about(), folder });
    if (count !== this.count) return; // Somebody has asked for something else.
    if (!found.ok) return host.say(found.message, true);
    Object.assign(this, { hits: found.hits, pattern: asked.pattern, folder: name, more: found.more, at: -1 });
    if (!found.hits.length) return host.say(t('grep.none', { pattern: asked.pattern, folder: name }), true);
    host.say(isWaiting() ? '' : t('grep.found', { count: found.hits.length, pattern: asked.pattern }), true);
    if (isWaiting()) this.show();
  }

  /** `:copen`. */
  show(): void {
    const { hits, pattern, folder, more } = this;
    if (!hits.length) return this.host.say(t('grep.before'));
    picker('hits', t(more ? 'grep.many' : 'grep.title', { count: hits.length, pattern, folder }), (wanted) => {
      let last: string | undefined;
      return hits.map((hit, i) => ({ hit, i, name: fileName(hit.path) })).filter(({ hit, name }) => `${name} ${hit.before}${hit.match}${hit.after}`.toLowerCase().includes(wanted)).map(({ hit, i, name }) => {
        const again = hit.path === last;
        last = hit.path;
        return {
          // The name of a file is there once, above the others.
          title: h('span.hit', { title: hit.path }, h('span.hit-file', null, again ? '' : name), h('span.hit-before', null, h('span', null, shown(hit.before).replace(/ $/, '\u00a0'))), h('span.hit-rest', null, h('b', null, shown(hit.match)), shown(hit.after))),
          words: '', current: i === this.at, run: () => void this.go(i),
        };
      });
    }, { placeholder: t('grep.filter'), onClose: () => this.host.leave() });
  }

  /** `:cn` and `:cp`. */
  step(by: number): void {
    const { hits, at } = this;
    if (!hits.length) return this.host.say(t('grep.before'));
    const next = at < 0 && by < 0 ? hits.length + by : at < 0 ? by - 1 : at + by;
    if (!hits[next]) return this.host.say(t('grep.last'));
    void this.go(next);
  }
  /** `at` is counted from 0, or from the end when it is negative. */
  async go(at: number): Promise<void> {
    const { hits } = this;
    const hit = hits.at(at);
    if (!hit) return this.host.say(t(hits.length ? 'grep.last' : 'grep.before'));
    this.at = hits.indexOf(hit);
    const view = await this.host.open(hit.path);
    if (!view) return;
    const from = placeOf(view, hit);
    leap(view, from, 'center', true);
    if (view.state.sliceDoc(from, from + hit.match.length) === hit.match) pointAt(view, { from, to: from + hit.match.length, briefly: true });
    this.host.say(t('grep.at', { at: this.at + 1, count: hits.length, pattern: this.pattern }));
  }
}

/** In the line that it was in, or in the nearest one that has the same words. */
function placeOf({ state: { doc } }: EditorView, hit: Hit): number {
  const first = Math.min(hit.line, doc.lines);
  for (let away = 0; away < doc.lines; away++) for (const n of new Set([first + away, first - away])) {
    if (n < 1 || n > doc.lines) continue;
    const { from, text } = doc.line(n);
    const at = findHit(text, hit);
    if (at !== undefined) return from + at;
  }
  return doc.line(first).from;
}
