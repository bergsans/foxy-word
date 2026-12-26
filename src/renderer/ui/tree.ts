// The file panel. A folder is a list of names, as in Acme, that unfolds where it stands. The
// keys are those that a Vim user tries first, and they are written at the bottom.
import type { FileChange, FoxyApi, TreeEntry } from '../../shared/api';
import { t } from '../../shared/i18n';
import { h } from './dom';
import { keep, kept } from './kept';

export interface TreeHost {
  api: FoxyApi;
  open(path: string): void;
  /** Beside the text that is on the page. */
  beside(path: string): void;
  current(): { path?: string; dirty: boolean };
  say(message: string): void;
  /** Hands the keyboard back to the text. */
  leave(): void;
  renamed(from: string, to: string): void;
}

interface Row {
  entry: TreeEntry;
  depth: number;
}
type Typing = { kind: 'new-file' | 'new-folder' | 'rename'; at: string; depth: number; value: string };

/** Whether something lies in a folder, and not in one whose name only begins in the same way. */
const isIn = (path: string, folder: string): boolean => path.startsWith(folder) && (/[\\/]$/.test(folder) || /^[\\/]?$/.test(path.slice(folder.length, folder.length + 1)));
const MIN = 180;
const WIDTH = 'foxy-tree-width';
const ROOT = 'foxy-tree-root';

export class Tree {
  readonly dom: HTMLElement;
  private readonly list = h('div.tree-list', { role: 'tree', tabIndex: 0, 'aria-label': t('files.title') });
  private readonly title = h('button.tree-title', { tabIndex: -1, title: t('files.change') });
  private readonly filter = h('input.tree-filter', { type: 'text', placeholder: t('files.filter'), spellcheck: false, hidden: true });
  private root: string | undefined;
  private readonly inside = new Map<string, TreeEntry[]>();
  private readonly unfolded = new Set<string>();
  private rows: Row[] = [];
  private at = 0;
  private typing: Typing | undefined;
  private firstG = false;

  constructor(private readonly host: TreeHost) {
    const key = (keys: string, label: string) => h('span', null, h('kbd', null, keys), label);
    this.dom = h('aside.tree', { hidden: true },
      h('header.tree-tag', null, this.title, h('button.word', { tabIndex: -1, title: t('files.above'), onclick: () => void this.up() }, h('kbd', null, '-'), t('files.up'))),
      this.filter, this.list,
      h('footer.tree-keys', null, key('a', t('files.keys.new')), key('A', t('files.keys.folder')), key('r', t('files.keys.rename')), key('d', t('files.keys.trash')), key('v', t('files.keys.beside')), key('/', t('files.keys.filter')), key('esc', t('files.keys.text'))),
      h('div.tree-edge', { onpointerdown: (event: PointerEvent) => this.resize(event) }));
    const width = Number(kept(WIDTH));
    if (width) this.dom.style.width = `${width}px`;
    this.title.onclick = () => void this.choose();
    this.list.onkeydown = (event) => this.key(event);
    this.list.onfocus = () => this.mark();
    this.list.onblur = () => this.mark();
    this.filter.oninput = () => this.draw();
    this.filter.onkeydown = (event) => {
      if (event.key === 'Escape') {
        this.filter.value = '';
        this.filter.hidden = true;
        this.draw();
        this.list.focus();
      } else if (event.key === 'Enter' || event.key === 'ArrowDown') this.list.focus();
      else return;
      event.preventDefault();
      event.stopPropagation();
    };
    host.api.on('tree', (folder) => void this.reload(folder));
  }

  get isOpen(): boolean {
    return !this.dom.hidden;
  }

  async toggle(): Promise<void> {
    if (this.isOpen) return this.hide();
    if (!this.root) await this.setRoot(await this.startFolder());
    if (!this.root) return this.choose();
    this.dom.hidden = false;
    await this.reveal(this.host.current().path);
    this.list.focus();
  }
  focus(): void {
    this.list.focus();
  }
  /** With this folder in it. */
  async show(folder: string): Promise<void> {
    await this.setRoot(folder);
    this.dom.hidden = false;
    this.list.focus();
  }
  hide(): void {
    if (!this.isOpen) return;
    this.dom.hidden = true;
    this.host.leave();
  }

  /** The one that shows, or that would show, if somebody opened the panel. */
  async folder(): Promise<string | undefined> {
    const { path } = this.host.current();
    return this.root && (!path || isIn(path, this.root)) ? this.root : this.startFolder();
  }
  /** Where somebody is who has no text open: in the folder that shows, or in the one with the text that they had last. */
  async here(): Promise<string | undefined> {
    if (this.isOpen && this.root) return this.root;
    const last = (await this.host.api.recent())[0]?.path;
    return (last && this.host.api.above(last)) ?? this.root ?? kept(ROOT) ?? undefined;
  }
  /** The folder from last time, or the one above the folder of the document, so that its neighbours show. */
  private async startFolder(): Promise<string | undefined> {
    const { above } = this.host.api;
    const path = this.host.current().path ?? (await this.host.api.recent())[0]?.path;
    const last = kept(ROOT);
    if (last && (!path || isIn(path, last))) return last;
    const folder = path && above(path);
    const parent = folder && above(folder);
    // Not all the way up to where everybody's files are.
    return parent && parent.split(/[\\/]/).filter(Boolean).length > 2 ? parent : folder;
  }
  private async choose(): Promise<void> {
    const folder = await this.host.api.openFolderDialog();
    if (folder) await this.show(folder);
  }
  async setRoot(folder: string | undefined): Promise<void> {
    if (!folder) return;
    this.root = folder;
    keep(ROOT, folder);
    this.at = 0;
    this.unfolded.clear();
    this.inside.clear();
    this.title.textContent = `${folder.split(/[\\/]/).filter(Boolean).pop() ?? folder}/`;
    this.title.title = t('files.changeHint', { folder });
    await this.load(folder);
    this.draw();
  }
  private async up(): Promise<void> {
    const above = this.root && this.host.api.above(this.root);
    if (!above) return;
    const from = this.root!;
    await this.setRoot(above);
    this.select(from);
  }
  private async load(folder: string): Promise<void> {
    try {
      this.inside.set(folder, await this.host.api.list(folder));
    } catch {
      this.inside.set(folder, []);
      this.host.say(t('files.unreadable', { folder }));
    }
    this.host.api.watch([...this.inside.keys()]);
  }
  private async reload(folder: string): Promise<void> {
    if (!this.inside.has(folder)) return;
    const here = this.rows[this.at]?.entry.path;
    await this.load(folder);
    if (this.typing) return;
    this.draw();
    if (here) this.select(here);
  }

  /** Unfolds the way to a file, if it is somewhere under the folder that shows. */
  async reveal(path: string | undefined): Promise<void> {
    if (path && this.root && path.startsWith(this.root)) {
      const way: string[] = [];
      for (let folder = this.host.api.above(path); folder && folder.length > this.root.length; folder = this.host.api.above(folder)) way.unshift(folder);
      for (const folder of way) {
        if (!this.inside.has(folder)) await this.load(folder);
        this.unfolded.add(folder);
      }
      this.draw();
      this.select(path);
    } else this.draw();
  }

  private select(path: string): void {
    const at = this.rows.findIndex((row) => row.entry.path === path);
    if (at >= 0) this.at = at;
    this.mark();
  }

  private walk(folder: string, depth: number, out: Row[], wanted: string): void {
    for (const entry of this.inside.get(folder) ?? []) {
      if (wanted) {
        // With a filter, only names that fit show, and the folders they are in.
        const below: Row[] = [];
        if (entry.folder && this.inside.has(entry.path)) this.walk(entry.path, depth + 1, below, wanted);
        if (below.length || entry.name.toLowerCase().includes(wanted)) out.push({ entry, depth }, ...below);
      } else {
        out.push({ entry, depth });
        if (entry.folder && this.unfolded.has(entry.path)) this.walk(entry.path, depth + 1, out, wanted);
      }
    }
  }

  private draw(): void {
    this.rows = [];
    if (this.root) this.walk(this.root, 0, this.rows, this.filter.value.trim().toLowerCase());
    this.at = Math.max(0, Math.min(this.at, this.rows.length - 1));
    const { path, dirty } = this.host.current();
    const rows: HTMLElement[] = [];
    const { typing } = this;
    if (typing && typing.kind !== 'rename' && typing.at === this.root) rows.push(this.field(typing));
    for (const [i, { entry, depth }] of this.rows.entries()) {
      if (typing?.kind === 'rename' && typing.at === entry.path) {
        rows.push(this.field(typing));
        continue;
      }
      const open = entry.folder && (this.unfolded.has(entry.path) || !!this.filter.value);
      const [, stem, extension] = /^(.+?)(\.[^.]+)?$/.exec(entry.name)!;
      rows.push(h('div.tree-row', {
        role: 'treeitem', class: [entry.folder ? 'is-folder' : 'is-file', open && 'is-unfolded', entry.path === path && 'is-current'].filter(Boolean).join(' '),
        style: { '--depth': depth }, 'aria-expanded': entry.folder ? String(open) : undefined, title: entry.path,
        onclick: () => { this.at = i; this.mark(); void this.use(entry); },
      }, h('span.tree-name', null, entry.folder ? entry.name : stem, h('span.tree-ext', null, entry.folder ? '/' : (extension ?? ''))), entry.path === path && dirty && h('span.tree-dirty', { title: t('files.unsaved') }, '*')));
      if (typing && typing.kind !== 'rename' && typing.at === entry.path) rows.push(this.field(typing));
    }
    if (!rows.length) rows.push(h('p.tree-empty', null, t(this.filter.value ? 'files.none' : 'files.empty')));
    this.list.replaceChildren(...rows);
    this.mark();
  }

  private mark(): void {
    const rows = [...this.list.querySelectorAll('.tree-row')];
    const here = this.dom.contains(document.activeElement);
    rows.forEach((row, i) => row.classList.toggle('is-at', here && i === this.at));
    if (here) rows[this.at]?.scrollIntoView({ block: 'nearest' });
  }

  /** The line to type a name in, where the name is going to be. */
  private field(typing: Typing): HTMLElement {
    let done = false;
    const input = h('input.tree-input', { type: 'text', value: typing.value, spellcheck: false });
    const finish = async (save: boolean) => {
      if (done) return;
      done = true;
      this.typing = undefined;
      const name = input.value.trim();
      if (save && name && name !== typing.value) await this.change(typing.kind === 'rename' ? { kind: 'rename', path: typing.at, name } : { kind: typing.kind, folder: typing.at, name });
      else this.draw();
      this.list.focus();
    };
    input.onkeydown = (event) => {
      event.stopPropagation();
      if (event.key === 'Enter') void finish(true);
      else if (event.key === 'Escape') void finish(false);
      else return;
      event.preventDefault();
    };
    input.onblur = () => void finish(false);
    setTimeout(() => {
      input.focus();
      input.setSelectionRange(0, typing.value.replace(/\.[^.]+$/, '').length);
    });
    return h('div.tree-row.is-typing', { style: { '--depth': typing.depth } }, input);
  }

  private async change(change: FileChange): Promise<void> {
    const result = await this.host.api.change(change);
    if (!result.ok) {
      this.host.say(result.message);
      this.draw();
      return;
    }
    const folder = 'folder' in change ? change.folder : this.host.api.above(change.path)!;
    await this.load(folder);
    if (folder !== this.root) this.unfolded.add(folder);
    this.draw();
    if (result.path) this.select(result.path);
    if (change.kind === 'rename' && result.path) this.host.renamed(change.path, result.path);
    if (change.kind === 'new-file' && result.path) this.host.open(result.path);
  }

  private async use(entry: TreeEntry): Promise<void> {
    if (!entry.folder) return this.host.open(entry.path);
    if (this.unfolded.has(entry.path)) this.unfolded.delete(entry.path);
    else {
      if (!this.inside.has(entry.path)) await this.load(entry.path);
      this.unfolded.add(entry.path);
    }
    this.draw();
  }

  private type(kind: Typing['kind']): void {
    const row = this.rows[this.at];
    if (kind === 'rename') {
      if (row) this.typing = { kind, at: row.entry.path, depth: row.depth, value: row.entry.name };
    } else {
      // Beside a file, inside an unfolded folder.
      const into = row && row.entry.folder && this.unfolded.has(row.entry.path) ? row.entry.path : row ? this.host.api.above(row.entry.path)! : this.root!;
      this.typing = { kind, at: into, depth: into === this.root ? 0 : (this.rows.find((r) => r.entry.path === into)?.depth ?? 0) + 1, value: '' };
    }
    this.draw();
  }

  private key(event: KeyboardEvent): void {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const row = this.rows[this.at];
    const move = (to: number) => {
      this.at = Math.max(0, Math.min(this.rows.length - 1, to));
      this.mark();
    };
    const wasG = this.firstG;
    this.firstG = false;
    switch (event.key) {
      case 'j': case 'ArrowDown': move(this.at + 1); break;
      case 'k': case 'ArrowUp': move(this.at - 1); break;
      case 'g': if (wasG) move(0); else this.firstG = true; break;
      case 'G': move(this.rows.length - 1); break;
      case 'l': case 'ArrowRight': if (row && !(row.entry.folder && this.unfolded.has(row.entry.path))) void this.use(row.entry); break;
      case 'Enter': case 'o': if (row) void this.use(row.entry); break;
      case 'v': if (row && !row.entry.folder) this.host.beside(row.entry.path); break;
      case 'h': case 'ArrowLeft':
        if (row?.entry.folder && this.unfolded.has(row.entry.path)) void this.use(row.entry);
        else if (row) this.select(this.host.api.above(row.entry.path) ?? '');
        break;
      case '-': void this.up(); break;
      case 'a': this.type('new-file'); break;
      case 'A': this.type('new-folder'); break;
      case 'r': this.type('rename'); break;
      case 'd': case 'Delete':
        if (row) void this.host.api.confirm(t('files.trash.question', { name: row.entry.name }), t('files.trash.detail'), t('files.trash.yes'), t('files.trash.no')).then((yes) => (yes ? this.change({ kind: 'trash', path: row.entry.path }) : undefined)).then(() => this.list.focus());
        break;
      case '/': this.filter.hidden = false; this.filter.focus(); break;
      case 'R': for (const folder of [...this.inside.keys()]) void this.reload(folder); break;
      case 'q': this.hide(); break;
      case 'Escape': this.host.leave(); break;
      default: return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  /** Marks the document that is open, when it changes or is saved. */
  refresh(): void {
    if (this.isOpen && !this.typing) this.draw();
  }

  private resize(event: PointerEvent): void {
    const edge = event.currentTarget as HTMLElement;
    edge.setPointerCapture(event.pointerId);
    const { left } = this.dom.getBoundingClientRect();
    edge.onpointermove = (e) => (this.dom.style.width = `${Math.round(Math.max(MIN, Math.min(window.innerWidth / 2, e.clientX - left)))}px`);
    edge.onpointerup = () => {
      edge.onpointermove = null;
      keep(WIDTH, String(this.dom.offsetWidth));
    };
    event.preventDefault();
  }
}
