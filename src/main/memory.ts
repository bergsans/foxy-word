// What is remembered from one time to the next: where somebody was in each text, which texts
// were open when the program closed, and what they have said no to in the grammar.
import { app } from 'electron';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import type { OpenTexts } from '../shared/api';
import type { Place } from '../shared/place';

interface Memory {
  places: Record<string, Place & { seen: number }>;
  windows: OpenTexts[];
  refused: string[];
  /** They were on their way to be opened again, and nobody has said how that went. */
  trying?: boolean;
}
const MOST = { places: 1000, refused: 5000 };
const file = (): string => join(app.getPath('userData'), 'memory.json');

let memory: Memory | undefined;
function read(): Memory {
  if (memory) return memory;
  try {
    const { places = {}, windows = [], refused = [], trying } = JSON.parse(readFileSync(file(), 'utf8')) as Partial<Memory>;
    memory = { places, windows, refused, trying };
  } catch {
    memory = { places: {}, windows: [], refused: [] };
  }
  return memory;
}

const open = new Map<number, OpenTexts>();
const all = (): OpenTexts[] => [...open.values()].filter(({ texts }) => texts.some(({ path, draft }) => path || draft));
let timer: NodeJS.Timeout | undefined;
let began = 0;
export function writeMemory(): void {
  clearTimeout(timer);
  timer = undefined;
  if (!memory) return;
  const { places, windows, refused, trying } = memory;
  const old = Object.entries(places).sort(([, a], [, b]) => b.seen - a.seen).slice(0, MOST.places);
  try {
    mkdirSync(dirname(file()), { recursive: true });
    writeFileSync(`${file()}.new`, JSON.stringify({ places: Object.fromEntries(old), windows, refused: refused.slice(-MOST.refused), ...(trying && { trying }) }));
    renameSync(`${file()}.new`, file());
  } catch {
    // Then the texts open at the top the next time.
  }
}
const write = (): void => void (timer ??= setTimeout(writeMemory, 1000));

export const placeOf = (path: string): Place | undefined => read().places[path];
export function keepPlace(path: string, { at, near, before }: Place): void {
  read().places[path] = { at, near, before, seen: Date.now() };
  write();
}
/** A file or a folder has another name now. */
export function movePlaces(from: string, to: string): void {
  const { places } = read();
  for (const [path, place] of Object.entries(places)) if (path === from || path.startsWith(from + sep)) {
    delete places[path];
    places[to + path.slice(from.length)] = place;
  }
  write();
}

/** A few letters that stand for it, so that nobody's sentences lie about here. */
const inShort = (change: string): string => createHash('sha256').update(change).digest('base64url').slice(0, 12);
export const isRefused = (change: string): boolean => read().refused.includes(inShort(change));
export function refuse(change: string): void {
  if (isRefused(change)) return;
  read().refused.push(inShort(change));
  write();
}

/**
 * What was open the last time, one for each window. If the program did not get as far as to show
 * it, one of the texts may be more than it can take, and then it is better to begin without them.
 */
export function openLastTime(): OpenTexts[] {
  const now = read();
  const last = now.trying ? [] : now.windows;
  if (!last.length) return [];
  now.trying = true;
  began = Date.now();
  writeMemory();
  return last;
}
export const openIn = (window: number): OpenTexts | undefined => open.get(window);
/** `begun`: the window has told us so itself. */
export function keepOpen(window: number, texts: OpenTexts, begun = true): void {
  open.set(window, texts);
  const now = read();
  now.windows = all();
  if (begun) now.trying = undefined;
  write();
}
/** Somebody has closed a window and goes on in another one. */
export function forgetWindow(window: number): void {
  if (!open.delete(window)) return;
  read().windows = all();
  write();
}
/** The program is closing. Whoever only changed their mind should find everything as it was. */
export function closeMemory(): void {
  if (memory?.trying && Date.now() - began < 5000) memory.trying = undefined;
  writeMemory();
}
