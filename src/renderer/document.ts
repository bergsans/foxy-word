// Between the bytes of a file and what the editor holds.
import type { DocMeta, DocObject, Format, RichDocument } from '../shared/document';
import { newMeta } from '../shared/document';
import type { Settings } from '../shared/options';
import { startsWithIndent } from '../shared/rich';
import type { EditorState } from '@codemirror/state';
import type { Content } from './editor/editor';
import { isRich, metaField, richField } from './editor/richtext';
import { fontFiles } from './fonts';
import { readDocx } from './formats/docx-read';
import { writeDocx } from './formats/docx-write';
import { toHtml } from './formats/html';
import { fromMarkdown, toMarkdown } from './formats/markdown';

export const formatOf = (path: string): Format => (/\.docx$/i.test(path) ? 'docx' : 'md');
/** Text that is not Markdown: settings, scripts, and files with other endings. */
export const isCode = (path: string): boolean => !/\.(docx|md|markdown|mdown|txt|text)$/i.test(path);
export const fileName = (path: string): string => path.split(/[\\/]/).pop() ?? path;
export const stemOf = (name: string): string => name.replace(/\.[^.]+$/, '');

export interface Loaded {
  content: Content;
  /** Line endings are kept as they were. */
  crlf: boolean;
  /** Pictures that were unpacked for showing. */
  urls: string[];
}

function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes); // An old text file from Windows.
  }
}

export function loadDocument(bytes: Uint8Array, format: Format, code: boolean): Loaded {
  if (format === 'md') {
    const text = decodeText(bytes);
    return { content: { format, code, text: text.replace(/\r\n?/g, '\n') }, crlf: text.includes('\r\n'), urls: [] };
  }
  const document = readDocx(bytes);
  const { meta, urls } = withPictures(document.meta);
  return { content: { format, text: document.text, rich: document, meta }, crlf: false, urls };
}

/** Pictures come out of the Word file as the name of a part. The window needs an address. */
function withPictures(meta: DocMeta): { meta: DocMeta; urls: string[] } {
  const urls: string[] = [];
  const objects: Record<string, DocObject> = {};
  for (const [id, object] of Object.entries(meta.objects)) {
    const [, path, type] = /^part:(.*)\|(.*)$/.exec(object.src ?? '') ?? [];
    const data = path && meta.parts?.[path];
    if (!data) {
      objects[id] = object;
      continue;
    }
    const src = URL.createObjectURL(new Blob([data as Uint8Array<ArrayBuffer>], { type }));
    urls.push(src);
    objects[id] = { ...object, src };
  }
  return { meta: { ...meta, objects }, urls };
}

export const richDocument = (state: EditorState): RichDocument => ({ text: state.doc.toString(), ...state.field(richField), meta: state.field(metaField) });

export interface Written {
  bytes: Uint8Array;
  /** What the other format could not hold. */
  lost: string[];
  /** Pictures that belong beside a Markdown file, by their names. */
  pictures: { name: string; bytes: Uint8Array }[];
}

/** The document as a file, in its own format or the other one. */
export async function writeDocument(state: EditorState, target: Format, settings: Settings, options: { crlf?: boolean; folder?: string; bare?: boolean } = {}): Promise<Written> {
  const encode = (text: string) => new TextEncoder().encode(options.crlf ? text.replace(/\n/g, '\r\n') : text);
  if (!isRich(state)) {
    const text = state.doc.toString();
    if (target === 'md') return { bytes: encode(text), lost: [], pictures: [] };
    return { bytes: await wordFile(fromMarkdown(text, newMeta(settings.docfont, settings.paragraphs))), lost: [], pictures: [] };
  }
  const document = richDocument(state);
  if (target === 'docx') return { bytes: await wordFile(document, options.bare), lost: [], pictures: [] };
  const pictures: Written['pictures'] = [];
  const { text, lost } = toMarkdown(document, (object) => {
    const relation = /r:(?:embed|link)="([^"]+)"/.exec(object.xml)?.[1];
    const part = relation && options.folder && pictureOf(document.meta, relation);
    if (!part) return undefined;
    const name = `bild-${pictures.length + 1}${/\.[^.]+$/.exec(part)?.[0] ?? ''}`;
    pictures.push({ name, bytes: document.meta.parts![part] });
    return `${options.folder}/${name}`;
  });
  return { bytes: encode(text), lost, pictures };
}

/** Finds the file behind a relationship in the main part of a Word document. */
function pictureOf(meta: DocMeta, relation: string): string | undefined {
  for (const [path, data] of Object.entries(meta.parts ?? {})) {
    if (!/^word\/_rels\/[^/]+\.rels$/.test(path)) continue;
    const target = new RegExp(`<Relationship\\b[^>]*\\bId="${relation}"[^>]*>`).exec(new TextDecoder().decode(data))?.[0].match(/\bTarget="([^"]+)"/)?.[1];
    const part = target && (target.startsWith('/') ? target.slice(1) : `word/${target}`);
    if (part && meta.parts![part]) return part;
  }
  return undefined;
}

async function wordFile(document: RichDocument, bare = false): Promise<Uint8Array> {
  const names = [document.meta.font, ...document.spans.filter((span) => span.mark === 'font').map((span) => span.value)];
  return writeDocx(document, bare ? {} : await fontFiles(names));
}

/** The document as it looks on paper. */
export function paper(state: EditorState, settings: Settings): { html: string; font: string; size: number } {
  const document = isRich(state) ? richDocument(state) : fromMarkdown(state.doc.toString(), newMeta(settings.docfont, settings.paragraphs));
  const lines = document.text.split('\n');
  const html = toHtml(document, document.meta, (i) => (startsWithIndent(document.lines, (n) => lines[n].length, i, document.meta.paragraphs) ? 'first' : document.meta.paragraphs === 'space' ? 'spaced' : undefined));
  return { html, font: document.meta.font, size: document.meta.size };
}

/** A name for a document that has none: its heading, or its first words. */
export function suggestName(state: EditorState): string {
  for (const line of state.doc.iterLines()) {
    const words = line.replace(/^[\s#>*-]+/, '').replace(/[*_`~\ufffc\f]/g, '').replace(/[\\/:"<>|?]/g, '').trim();
    if (words) return words.split(/\s+/).slice(0, 6).join(' ').slice(0, 50).replace(/[.,;:!]+$/, '');
  }
  return 'Utan namn';
}

const WORD = /[\p{L}\p{N}]+(?:[’'.:\u2011-][\p{L}\p{N}]+)*/gu;
export const countWords = (text: string): number => text.match(WORD)?.length ?? 0;

/** What the first page shows, to remember a text by. */
export function aboutText(text: string): { ending: string; shape: number[]; words: number } {
  const paragraphs = text.split('\n').map((line) => line.replace(/^[\s#>*+-]+|[*_`~\ufffc\f]/g, '').trim()).filter(Boolean);
  const shape = paragraphs.map(countWords);
  // The last paragraphs, until there is something to remember.
  let ending = '';
  for (let i = paragraphs.length - 1; i >= 0 && ending.length < 60; i--) ending = `${paragraphs[i]} ${ending}`;
  return { ending: ending.trim().slice(-200), shape, words: shape.reduce((sum, n) => sum + n, 0) };
}
