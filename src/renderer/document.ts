// Between the bytes of a file and what the editor holds.
import { t } from '../shared/i18n';
import { decodeText, formatOf, inLines, isLatex, kindFor, kindOf, newMeta, type DocMeta, type DocObject, type FileKind, type RichDocument } from '../shared/document';
import type { Settings } from '../shared/options';
import { BODY, startsWithIndent, without } from '../shared/rich';
import type { EditorState } from '@codemirror/state';
import type { Content } from './editor/editor';
import { isTex } from './editor/latex';
import { isRich, metaField, richField } from './editor/richtext';
import { fontFiles, HOUSE_FONTS } from './fonts';
import { docToParts } from './formats/doc-read';
import { readDocx, readParts } from './formats/docx-read';
import { fontsIn, writeDocx, writeParts } from './formats/docx-write';
import { fromHtml, toHtml, type FindPicture } from './formats/html';
import { latexToMarkdown, latexWords } from './formats/latex-read';
import { documentToLatex, type Typeface } from './formats/latex-write';
import { fromMarkdown, toMarkdown } from './formats/markdown';
import { endingOf, pictureData, typeOf } from './formats/pictures';
import { rtfToParts } from './formats/rtf-read';
import { writeRtf } from './formats/rtf-write';
import { pictureKind, type Lost } from './formats/wordml';
import { redrawn } from './pictures';

export const fileName = (path: string): string => path.split(/[\\/]/).pop() ?? path;
export const stemOf = (name: string): string => name.replace(/\.[^.]+$/, '');

export interface Loaded {
  content: Content;
  /** What the file should be when it is saved. */
  kind: FileKind;
  /** What was in the file but is not here. */
  lost: string[];
  /** Line endings are kept as they were. */
  crlf: boolean;
  /** Pictures that were unpacked for showing. */
  urls: string[];
}

/** Some files are other things than their names say. They are read as what they are. */
export function loadDocument(bytes: Uint8Array, name: string, code: boolean, settings: Settings): Loaded {
  const [found, wanted] = [kindOf(bytes, name), kindFor(name)];
  if (formatOf(found) === 'md') {
    const text = decodeText(bytes);
    return { content: { format: 'md', code, tex: isLatex(name), text: inLines(text, code) }, kind: 'text', lost: [], crlf: text.includes('\r\n'), urls: [] };
  }
  const lost = new Set<Lost>();
  const document = readWord(bytes, found, settings, lost);
  const { meta, urls } = withPictures(document.meta);
  // A Word file keeps its form, and an older one gets the form that its name promises.
  const kind = found === 'docx' ? 'docx' : wanted === 'text' ? (found === 'rtf' ? 'rtf' : 'doc') : wanted;
  return { content: { format: 'docx', text: document.text, rich: document, meta }, kind, lost: names(lost), crlf: false, urls };
}

function readWord(bytes: Uint8Array, kind: FileKind, settings: Settings, lost: Set<Lost>): RichDocument {
  if (!bytes.length) return { text: '', lines: [BODY], spans: [], meta: newMeta(settings.docfont, settings.paragraphs) };
  if (kind === 'doc') return readParts(docToParts(bytes, lost));
  if (kind === 'rtf') return readParts(rtfToParts(bytes, lost));
  if (kind === 'html') {
    const { objects, ...rich } = fromHtml(decodeText(bytes));
    return { ...without(rich, (id) => !objects[id].data), meta: { ...newMeta(settings.docfont, 'space'), objects } };
  }
  return readDocx(bytes);
}
const names = (lost: Iterable<Lost>): string[] => [...lost].map((what) => t(`lost.${what}`));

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

export interface WriteOptions {
  crlf?: boolean;
  /** Where the pictures go, for formats that do not hold them. */
  folder?: string;
  /** What one of them can be called there. Another one may have the name already. */
  choose?: (name: string, bytes: Uint8Array) => Promise<string>;
  /** Without typefaces, for drafts. */
  bare?: boolean;
  /** Whether a text is to be LaTeX. Otherwise it stays what it is. */
  tex?: boolean;
  gather?: Gather;
}
/** Gets the pictures that a text only says where they are. */
export type Gather = (addresses: Iterable<string>) => Promise<FindPicture>;

/** The document with its form, whatever it is written in. */
export async function formed(state: EditorState, settings: Settings, gather?: Gather): Promise<RichDocument> {
  if (isRich(state)) return richDocument(state);
  const text = state.doc.toString();
  const source = isTex(state) ? latexToMarkdown(text) : text;
  const read = (find?: FindPicture) => fromMarkdown(source, newMeta(settings.docfont, settings.paragraphs), find);
  // The first time only tells which ones there are.
  const wanted = new Set<string>();
  const document = read((address) => void wanted.add(address));
  return gather && wanted.size ? read(await gather(wanted)) : document;
}

/** The document as a file of any kind that can be written. */
export async function writeDocument(state: EditorState, target: FileKind, settings: Settings, options: WriteOptions = {}): Promise<Written> {
  const encode = (text: string) => new TextEncoder().encode(options.crlf ? text.replace(/\n/g, '\r\n') : text);
  const tex = isTex(state);
  const wanted = options.tex ?? tex;
  if (target === 'text' && wanted && !tex) {
    const document = await formed(state, settings, options.gather);
    const { pictures } = documentToLatex(document);
    const files = await called(await drawn(pictures), options);
    const { latex } = documentToLatex(document, { folder: options.folder, names: new Map(pictures.map(({ bytes }, i) => [bytes, files[i].name])) });
    return { bytes: encode(latex), lost: [], pictures: files };
  }
  if (!isRich(state)) {
    const text = state.doc.toString();
    if (target === 'text' && tex && !wanted) {
      const names = new Set<string>();
      latexToMarkdown(text, (address) => (names.add(address), address));
      const find = await options.gather?.(names);
      return { bytes: encode(latexToMarkdown(text, (address) => find?.(address)?.address ?? address)), lost: [], pictures: [] };
    }
    if (target === 'text') return { bytes: encode(text), lost: [], pictures: [] };
    return { ...(await wordFile(await formed(state, settings, options.gather), target)), pictures: [] };
  }
  const document = richDocument(state);
  if (target !== 'text') return { ...(await wordFile(document, target, options.bare)), pictures: [] };
  // One that is there twice is still one file.
  const seen = new Set<Uint8Array>();
  toMarkdown(document, (object) => {
    const bytes = options.folder ? pictureData(document.meta, object) : undefined;
    return void (bytes && seen.add(bytes));
  });
  const pictures = await called([...seen].map((bytes, i) => ({ name: `${t('say.picture', { number: i + 1 })}.${endingOf(bytes)}`, bytes })), options);
  const names = new Map(pictures.map(({ name, bytes }) => [bytes, `${options.folder}/${name}`]));
  const { text, lost } = toMarkdown(document, (object) => names.get(pictureData(document.meta, object)!));
  return { bytes: encode(text), lost, pictures };
}
/** The pictures with the names that they can have where they are going. */
async function called(pictures: Written['pictures'], { choose }: WriteOptions): Promise<Written['pictures']> {
  const out: Written['pictures'] = [];
  for (const { name, bytes } of pictures) out.push({ name: choose ? await choose(name, bytes) : name, bytes });
  return out;
}

/** A picture as an address with the whole picture in it, for programs that cannot look for it here. */
export function dataAddress(data: Uint8Array): string {
  let letters = '';
  for (let at = 0; at < data.length; at += 8192) letters += String.fromCharCode(...data.subarray(at, at + 8192));
  return `data:${typeOf(data) ?? 'image/png'};base64,${btoa(letters)}`;
}
export function pictureAddress(meta: DocMeta, object: DocObject): string | undefined {
  const data = pictureData(meta, object);
  return data && dataAddress(data);
}

async function wordFile(document: RichDocument, kind: FileKind, bare = false): Promise<Pick<Written, 'bytes' | 'lost'>> {
  if (kind === 'docx') {
    return { bytes: writeDocx(document, bare ? {} : await fontFiles(fontsIn(document))), lost: [] };
  }
  const parts = writeParts(document);
  const { bytes, lost } = writeRtf(parts, await asPng(parts));
  return { bytes, lost: names(lost) };
}

/** The older formats know fewer kinds of pictures. The others are drawn anew as PNG. */
async function asPng(parts: Record<string, Uint8Array>): Promise<Record<string, Uint8Array>> {
  const out: Record<string, Uint8Array> = {};
  for (const [path, data] of Object.entries(parts)) {
    if (!/\.(gif|webp|bmp|svg)$/i.test(path) || /^(png|jpeg)$/.test(pictureKind(data) ?? '')) continue;
    // Without it, the writer says that it could not be brought along.
    const png = await redrawn(data);
    if (png) out[path] = png.data;
  }
  return out;
}

/** Pictures in the kinds that LaTeX knows. */
const drawn = (pictures: Written['pictures']): Promise<Written['pictures']> =>
  Promise.all(pictures.map(async ({ name, bytes }) => ({ name, bytes: /^(png|jpeg)$/.test(pictureKind(bytes) ?? '') ? bytes : ((await redrawn(bytes))?.data ?? bytes) })));

/** Everything LaTeX needs to set this document, with the typefaces that belong to it. */
export async function forLatex(state: EditorState, settings: Settings, gather?: Gather): Promise<{ source: string; files: Written['pictures'] }> {
  const document = await formed(state, settings, gather);
  const names = new Set(fontsIn(document));
  const files: Written['pictures'] = [];
  const fonts: Record<string, Typeface> = {};
  for (const [name, cuts] of Object.entries(await fontFiles([...names].filter((name) => HOUSE_FONTS.some((font) => font.name === name))))) {
    const own: NonNullable<Typeface['files']> = {};
    for (const cut of ['regular', 'bold', 'italic', 'boldItalic'] as const) {
      if (!cuts[cut]) continue;
      own[cut] = `${name.replace(/\W/g, '')}-${cut}`;
      files.push({ name: `fonts/${own[cut]}.ttf`, bytes: cuts[cut] });
    }
    if (own.regular) fonts[name] = { name, files: own };
  }
  const { latex, pictures } = documentToLatex(document, { fonts });
  return { source: latex, files: [...files, ...(await drawn(pictures))] };
}

/** The document as it looks on paper. */
export async function paper(state: EditorState, settings: Settings, gather?: Gather): Promise<{ html: string; font: string; size: number }> {
  const document = await formed(state, settings, gather);
  const lines = document.text.split('\n');
  const html = toHtml(document, document.meta, (i) => (startsWithIndent(document.lines, (n) => lines[n].length, i, document.meta.paragraphs) ? 'first' : document.meta.paragraphs === 'space' ? 'spaced' : undefined));
  return { html, font: document.meta.font, size: document.meta.size };
}

/** A name for a document that has none: its heading, or its first words. */
export function suggestName(state: EditorState): string {
  const title = isTex(state) && /^[^%\n]*\\title\{([^{}]+)\}/m.exec(state.doc.toString())?.[1];
  for (const line of isTex(state) ? [title || '', ...readable(state).split('\n')] : state.doc.iterLines()) {
    const words = line.replace(UNREAD, '').replace(/^[\s#>*-]+/, '').replace(/[*_`~\ufffc\f]/g, '').replace(/[\\/:"<>|?]/g, '').trim();
    if (words) return words.split(/\s+/).slice(0, 6).join(' ').slice(0, 50).replace(/[.,;:!]+$/, '');
  }
  return t('say.untitled');
}

const WORD = /[\p{L}\p{N}]+(?:[’'.:\u2011-][\p{L}\p{N}]+)*/gu;
const PLACE = String.raw`\((?:<[^>\n]*>|[^()\s]*(?:\([^()\s]*\)[^()\s]*)*)(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\)`;
/** What nobody reads in Markdown: the marks of notes, pictures and where they are, where links lead, and HTML. */
const UNREAD = new RegExp(String.raw`\[\^[^\]\s]+\]:?|!\[(?:\\.|[^\]\\\n])*\](?:${PLACE}|\[[^\]\n]*\])|(?<=\])${PLACE}|</?[a-z][^<>\n]*>`, 'gi');
export const countWords = (text: string): number => text.replace(UNREAD, ' ').match(WORD)?.length ?? 0;

/** What counts in LaTeX is what will be read, and not the commands. */
export const readable = (state: EditorState, from = 0, to = state.doc.length): string => (isTex(state) ? latexWords(state.sliceDoc(from, to)) : state.sliceDoc(from, to));

/** What the first page shows, to remember a text by. */
export function aboutText(text: string): { ending: string; words: number } {
  const paragraphs = text.replace(UNREAD, '').split('\n').map((line) => line.replace(/^[\s#>*+-]+|[*_`~\ufffc\f]/g, '').trim()).filter(Boolean);
  return { ending: (paragraphs.at(-1) ?? '').slice(-200), words: countWords(paragraphs.join('\n')) };
}
