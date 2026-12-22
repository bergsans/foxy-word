// What the window can ask of the computer. The preload script puts this on
// `window.foxy`; everything else in the window is an ordinary web page.
import type { Format } from './document';

export interface OpenedFile {
  path: string;
  name: string;
  format: Format;
  bytes: Uint8Array;
  modified: number;
  /** False when the file is locked or belongs to someone else. */
  writable: boolean;
}
export interface SaveRequest {
  path: string;
  bytes: Uint8Array;
  /** When we last saw the file. Saving stops if somebody else has changed it since. */
  modified?: number;
}
export type SaveResult = { ok: true; modified: number } | { ok: false; reason: 'changed' | 'failed'; message: string };

export interface Draft {
  id: string;
  title: string;
  format: Format;
  path?: string;
  saved: number;
  /** The document as JSON. */
  data: string;
}
export interface Recent {
  path: string;
  name: string;
  folder: string;
  opened: number;
}
export interface StartInfo {
  rc: string;
  rcPath: string;
  version: string;
  file?: OpenedFile;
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

export type FoxState =
  | { state: 'absent'; model: string; size: number }
  | { state: 'fetching'; model: string; done: number; total: number }
  | { state: 'waking'; model: string }
  | { state: 'awake'; model: string }
  | { state: 'broken'; model: string; message: string };

export interface FoxMessage {
  role: 'user' | 'fox';
  text: string;
}
export interface FoxQuestion {
  id: number;
  system: string;
  history: FoxMessage[];
  question: string;
}
export type FoxAnswer = { id: number; text: string } | { id: number; done: true; error?: string };

export interface FoxyApi {
  platform: 'mac' | 'windows' | 'linux';
  start(): Promise<StartInfo>;

  openDialog(): Promise<string | undefined>;
  saveDialog(name: string, format: Format | 'pdf'): Promise<string | undefined>;
  read(path: string): Promise<OpenedFile>;
  save(request: SaveRequest): Promise<SaveResult>;
  exportPdf(html: string, path: string): Promise<SaveResult>;
  openWindow(path?: string): void;
  recent(): Promise<Recent[]>;
  /** Tells the system what the window holds, for its title and for unsaved changes. */
  describe(state: { title: string; path?: string; dirty: boolean; format?: Format }): void;
  /** Whether the system's own window buttons should show. */
  frame(visible: boolean, colours: { paper: string; ink: string }): void;
  fullScreen(on?: boolean): void;
  closeWindow(): void;
  /** Asks about unsaved changes. */
  askToSave(title: string): Promise<'save' | 'discard' | 'cancel'>;
  confirm(message: string, detail: string, yes: string, no: string): Promise<boolean>;

  writeRc(text: string): Promise<void>;
  writeDraft(draft: Draft): Promise<void>;
  readDraft(id: string): Promise<Draft | undefined>;
  removeDraft(id: string): Promise<void>;

  run(request: ShellRequest): Promise<ShellResult>;
  stop(id: number): void;
  scripts(): Promise<Script[]>;
  openScriptFolder(): void;

  readClipboard(): Promise<{ text: string; html: string }>;
  writeClipboard(content: { text: string; html?: string }): void;
  openLink(url: string): void;

  foxState(model: string): Promise<FoxState>;
  foxFetch(model: string): void;
  foxCancel(): void;
  foxForget(model: string): Promise<void>;
  foxAsk(model: string, question: FoxQuestion): void;
  foxHush(id: number): void;

  on(event: 'fullscreen', listener: (on: boolean) => void): () => void;
  on(event: 'command', listener: (id: string) => void): () => void;
  on(event: 'close', listener: () => void): () => void;
  on(event: 'open', listener: (path: string) => void): () => void;
  on(event: 'rc', listener: (text: string) => void): () => void;
  on(event: 'fox-state', listener: (state: FoxState) => void): () => void;
  on(event: 'fox-answer', listener: (answer: FoxAnswer) => void): () => void;
}

declare global {
  interface Window {
    foxy: FoxyApi;
  }
}
