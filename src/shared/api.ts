// What the window can ask of the computer. The preload script puts this on
// `window.foxy`; everything else in the window is an ordinary web page.
import type { FileKind, Format } from './document';
import type { GrepRequest, GrepResult } from './grep';
import type { Place } from './place';
import type { Tongue } from './spelling/speller';

export interface OpenedFile {
  path: string;
  name: string;
  bytes: Uint8Array;
  modified: number;
  /** False when the file is locked or belongs to someone else. */
  writable: boolean;
  /** Where somebody was in it the last time. */
  place?: Place;
}
/** The texts that a window holds, in the order of their tabs. */
export interface OpenTexts {
  texts: { path?: string; draft?: string }[];
  /** The one on the page. */
  current: number;
}
export interface SaveRequest {
  path: string;
  bytes: Uint8Array;
  /** When we last saw the file. Saving stops if somebody else has changed it since. */
  modified?: number;
  /** Do not write over a file that is already there. */
  mustBeNew?: boolean;
}
export type SaveResult = { ok: true; modified: number } | { ok: false; reason: 'changed' | 'exists' | 'failed'; message: string };

export interface Draft {
  id: string;
  title: string;
  format: Format;
  path?: string;
  saved: number;
  /** The document as a file: Markdown, LaTeX or Word. */
  data: Uint8Array;
  /** It is LaTeX. */
  tex?: boolean;
  /** What it is called, though it has not been saved. */
  name?: string;
  /** The PDF that it was taken from. */
  original?: string;
  /** Where somebody was in it. */
  at?: number;
}
export interface Recent {
  path: string;
  name: string;
  opened: number;
  /** The last words of the text, to remember it by. */
  ending?: string;
  words?: number;
}
export interface StartInfo {
  /** The language of the computer, such as `sv-SE`. */
  system: string;
  fullscreen: boolean;
  rc: string;
  rcPath: string;
  /** What somebody has added to the word lists. */
  words: string;
  version: string;
  /** The files that it was started with. */
  files: string[];
  /** What was open the last time. */
  again?: OpenTexts;
  recent: Recent[];
  drafts: Omit<Draft, 'data'>[];
}

export interface ShellRequest {
  id: number;
  command: string;
  input?: string;
  /** Runs a script from the script folder instead of a command line. */
  script?: string;
  args?: string[];
  shell?: string;
  file?: string;
  env?: Record<string, string>;
}
export interface ShellResult {
  code: number | null;
  stdout: string;
  stderr: string;
  /** The command never started, or was stopped. */
  failed?: string;
}
export interface Script {
  file: string;
  title: string;
  about: string;
}

export interface TypesetRequest {
  /** Which document it is. What LaTeX remembers about one is no use for another. */
  id: string;
  /**
   * In the window, a newer text takes the place of an older one. What is for a file is finished,
   * whatever happens in the window meanwhile, unless the same document is saved once more.
   */
  purpose: 'view' | 'save' | 'export';
  /** LaTeX. */
  source: string;
  /** The file it comes from, so that what it refers to is found. */
  path?: string;
  /** Pictures and typefaces that belong to it. */
  files?: { name: string; bytes: Uint8Array }[];
}
export type TypesetResult =
  | { ok: true; pdf: Uint8Array }
  /** `missing`: there is no LaTeX on this computer. */
  | { ok: false; reason: 'missing' | 'failed' | 'stopped'; message: string; line?: number };

export type FoxState =
  | { state: 'absent'; model: string; size: number }
  | { state: 'fetching'; model: string; done: number; total: number }
  | { state: 'waking'; model: string }
  | { state: 'awake'; model: string }
  | { state: 'broken'; model: string; message: string };

export type FoxAnswer = { id: number; raw: string } | { id: number; error: string };
/** What the language model has made of a sentence. */
export type ProofAnswer = { raw: string } | { error: string };

/** One line in the file panel. */
export interface TreeEntry {
  name: string;
  path: string;
  folder: boolean;
}
export type FileChange =
  | { kind: 'new-file' | 'new-folder'; folder: string; name: string }
  | { kind: 'rename'; path: string; name: string }
  | { kind: 'trash'; path: string };
export type FileChangeResult = { ok: true; path?: string } | { ok: false; message: string };

export interface FoxyApi {
  platform: 'mac' | 'windows' | 'linux';
  start(): Promise<StartInfo>;

  openDialog(): Promise<string | undefined>;
  /** Asks for pictures to put into a text. */
  pictureDialog(): Promise<string[]>;
  /** A picture as a file that the window can show. A Mac has kinds of its own, and makes them over itself. */
  picture(path: string): Promise<{ path: string; name: string; bytes: Uint8Array }>;
  saveDialog(name: string, kind: FileKind): Promise<string | undefined>;
  /** `aside` is for something that lies beside the text, and not for a file that somebody has opened. */
  read(path: string, aside?: boolean): Promise<OpenedFile>;
  /** The same for a file that may not be there. */
  find(path: string): Promise<OpenedFile | undefined>;
  /** When the file at a place was written last, if there is one. */
  modified(path: string): Promise<number | undefined>;
  /** What there is at a place, if there is anything. */
  look(path: string): Promise<'file' | 'folder' | undefined>;
  /** Where somebody is in a text, for the next time. */
  keepPlace(path: string, place: Place): void;
  /** Where a file lies that was dropped on the window. */
  pathOf(file: File): string;
  save(request: SaveRequest): Promise<SaveResult>;
  /** The window as it looks on paper, as a PDF. */
  printPdf(): Promise<Uint8Array>;
  /** The same with LaTeX, which does it better. */
  typeset(request: TypesetRequest): Promise<TypesetResult>;
  openWindow(): void;
  recent(): Promise<Recent[]>;
  /** What the first page shows about a file. */
  note(path: string, about: Pick<Recent, 'ending' | 'words'>): void;

  openFolderDialog(): Promise<string | undefined>;
  /** Folders and the files Foxy Word can open, folders first. `pictures`: the pictures that are there instead. */
  list(folder: string, pictures?: boolean): Promise<TreeEntry[]>;
  /** The folder above, or nothing at the top. */
  above(folder: string): string | undefined;
  change(change: FileChange): Promise<FileChangeResult>;
  /** Tells about changes in these folders with the event `tree`. */
  watch(folders: string[]): void;
  /** Where a name typed on the command line leads. */
  resolve(name: string, from?: string): string;
  /** Tells the system what the window holds, for its title and for unsaved changes. `busy`: a file is still being made. `open`: what to open again the next time. */
  describe(state: { title: string; path?: string; dirty: boolean; busy?: boolean; format?: Format; open?: OpenTexts }): void;
  /** Whether the system's own window buttons should show. */
  frame(visible: boolean, colours: { paper: string; ink: string }): void;
  fullScreen(on?: boolean): void;
  closeWindow(): void;
  /** Somebody wanted to close the window, but there is something to see to first. */
  stay(): void;
  /** Asks about unsaved changes. */
  askToSave(title: string): Promise<'save' | 'discard' | 'cancel'>;
  confirm(message: string, detail: string, yes: string, no: string): Promise<boolean>;

  writeRc(text: string): Promise<void>;
  writeWords(text: string): Promise<void>;
  writeDraft(draft: Draft): Promise<void>;
  readDraft(id: string): Promise<Draft | undefined>;
  removeDraft(id: string): Promise<void>;

  /** Searches all the texts in a folder. Another search takes the place of one that is not done. */
  grep(request: GrepRequest): Promise<GrepResult>;
  run(request: ShellRequest): Promise<ShellResult>;
  stop(id: number): void;
  scripts(): Promise<Script[]>;
  openScriptFolder(): void;

  /** What is on the computer's clipboard. It is there at once, since the next key may be waiting for it. */
  readClipboard(): { text: string; html: string; picture?: Uint8Array; id?: string };
  /** The same when nobody has asked for it yet. It says nothing when it is a password, or when the computer would have to ask somebody first. */
  glanceAtClipboard(): Promise<{ text: string; html: string }>;
  /** Whether it got there. `picture`: as PNG, and `id` comes back with it. */
  writeClipboard(content: { text: string; html?: string; picture?: Uint8Array; id?: string }): Promise<boolean>;
  openLink(url: string): void;

  foxState(model: string): Promise<FoxState>;
  foxFetch(model: string): void;
  foxCancel(): void;
  foxForget(model: string): Promise<void>;
  /** Only the question goes in, and only what fox-brain.ts allows comes out. */
  foxAsk(model: string, id: number, question: string): void;
  /** One sentence goes in, when somebody has asked for its grammar. What comes out has to pass grammar/sieve.ts. */
  proofread(model: string, tongue: Tongue, sentence: string): Promise<ProofAnswer>;
  /** How much likelier the model finds each version than the sentence itself, as a logarithm, if it can tell. */
  weigh(model: string, tongue: Tongue, sentence: string, versions: string[]): Promise<number[] | undefined>;
  /** A no is remembered, so that nobody is asked about the same thing the next day. */
  refuse(change: string): void;
  isRefused(change: string): Promise<boolean>;

  /** Turns off Caps Lock when the window is left, if it was used as Esc. */
  capsOff(): void;
  /** The system's own menu, where the pointer is. `wrong`: a misspelt word, and what it may have been. `word`: something to look up. */
  contextMenu(about: { selected: boolean; wrong?: { word: string; suggestions: string[] }; word?: string }): void;

  on(event: 'fullscreen', listener: (on: boolean) => void): () => void;
  on(event: 'command', listener: (id: string) => void): () => void;
  on(event: 'close', listener: () => void): () => void;
  on(event: 'open', listener: (path: string) => void): () => void;
  on(event: 'rc' | 'words', listener: (text: string) => void): () => void;
  on(event: 'tree', listener: (folder: string) => void): () => void;
  on(event: 'fox-state', listener: (state: FoxState) => void): () => void;
  on(event: 'fox-answer', listener: (answer: FoxAnswer) => void): () => void;
}

declare global {
  interface Window {
    foxy: FoxyApi;
  }
}
