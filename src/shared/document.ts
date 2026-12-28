// A document as it travels between the editor, the file formats and the drafts.
import type { Rich } from './rich';

/** How the editor holds a text: as plain text with signs in it, or together with its form. */
export type Format = 'md' | 'docx';

/** What a file is. `text` is everything that can be read as it stands: Markdown, LaTeX, notes. */
export type FileKind = 'text' | 'docx' | 'doc' | 'rtf' | 'html' | 'pdf';
/** The files that the file panel shows. */
export const OPENABLE = ['.md', '.markdown', '.mdown', '.txt', '.text', '.docx', '.doc', '.rtf', '.tex', '.latex', '.pdf'];
export const isLatex = (name: string): boolean => /\.(tex|latex|ltx)$/i.test(name);
/** Text that is not Markdown: settings, scripts, and files with other endings. */
export const isCode = (path: string): boolean => !/\.(docx?|rtf|md|markdown|mdown|txt|text|tex|latex|ltx|pdf)$/i.test(path);
export const formatOf = (kind: FileKind): Format => (kind === 'text' || kind === 'pdf' ? 'md' : 'docx');

export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes); // An old text file from Windows.
  }
}

/** Text with the line endings that are used here. A line separator, which some programs write, ends a line as well, but not in a piece of a program. */
export const inLines = (text: string, code: boolean): string => text.replace(code ? /\r\n?/g : /\r\n?|[\u2028\u2029]/g, '\n');

/** Goes by what is in the file, since the name is only what somebody has called it. */
export function kindOf(bytes: Uint8Array, name: string): FileKind {
  const start = String.fromCharCode(...bytes.subarray(0, 1024));
  if (start.startsWith('PK\x03\x04')) return 'docx';
  if (start.startsWith('\xd0\xcf\x11\xe0')) return 'doc';
  if (start.startsWith('%PDF-') || /\.pdf$/i.test(name)) return 'pdf';
  if (!/\.(docx?|rtf)$/i.test(name)) return 'text';
  // Many programs have saved other things under the names of Word.
  if (/^\s*\{\\rtf/.test(start)) return 'rtf';
  if (/^\W*<(!doctype html|html|head|body)\b/i.test(start)) return 'html';
  return /\.docx$/i.test(name) ? 'docx' : 'text';
}
/** What a file with this name should be written as. */
export const kindFor = (name: string): FileKind => (/\.(docx|doc|rtf)$/i.exec(name)?.[1].toLowerCase() as FileKind | undefined) ?? 'text';

/** Something that stands in the text as one character: a picture, a table, the mark of a footnote… */
export interface DocObject {
  kind: 'image' | 'table' | 'note' | 'break' | 'formula' | 'other';
  /** The original XML, written back word for word. */
  xml: string;
  /** Stands on its own, instead of inside a paragraph. */
  block?: boolean;
  label?: string;
  /** A picture that has been put in here, which has no XML yet. The others are in the file that the document came from. */
  data?: Uint8Array;
  /** Where a picture is, in a text that only says so. */
  address?: string;
  /** Pictures: an address for the window, and the size in points. */
  src?: string;
  width?: number;
  height?: number;
  /** Tables: the text of the cells, for the preview. */
  rows?: string[][];
  /** Notes: what they say, when that has been written here. Otherwise it is in the file that the document came from. */
  note?: NoteText;
}
/** What a footnote or an endnote says. It is a small document, without a look of its own. */
export interface NoteText extends Rich {
  text: string;
  objects: Readonly<Record<string, DocObject>>;
}

/** The parts of a Word document that are not text. */
export interface DocMeta {
  font: string;
  /** Points. */
  size: number;
  paragraphs: 'indent' | 'space';
  /** Space after each paragraph, in points. */
  gap?: number;
  /** How far the first line goes in, in twentieths of a point. */
  firstLine?: number;
  objects: Readonly<Record<string, DocObject>>;
  /** The typeface and size the file came with, to tell whether they have been changed. */
  original?: { font: string; size: number };
  /** The file it was read from, unzipped. Everything we do not touch is saved back unchanged. */
  parts?: Readonly<Record<string, Uint8Array>>;
}

export interface RichDocument extends Rich {
  text: string;
  meta: DocMeta;
}

export const newMeta = (font: string, paragraphs: DocMeta['paragraphs']): DocMeta => ({
  font, size: 12, paragraphs, gap: paragraphs === 'space' ? 8 : 0, objects: {},
});
