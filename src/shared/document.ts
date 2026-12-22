// A document as it travels between the editor, the file formats and the drafts.
import type { Rich } from './rich';

export type Format = 'md' | 'docx';

/** Something from a Word file that is shown but not edited: a picture, a table, a footnote mark… */
export interface DocObject {
  kind: 'image' | 'table' | 'note' | 'break' | 'formula' | 'other';
  /** The original XML, written back word for word. */
  xml: string;
  /** Stands on its own, instead of inside a paragraph. */
  block?: boolean;
  label?: string;
  /** Pictures: where the data is, and the size in points. */
  src?: string;
  width?: number;
  height?: number;
  /** Tables: the text of the cells, for the preview. */
  rows?: string[][];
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
