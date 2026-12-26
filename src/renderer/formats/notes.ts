// Footnotes and endnotes: what they say, and which number each of them has.
import type { DocMeta, DocObject, NoteText } from '../../shared/document';
import { BODY, OBJECT, type Span } from '../../shared/rich';
import { readNotes, type NoteKind } from './docx-read';

export const noteKind = (object: DocObject): NoteKind => (/endnote/.test(object.xml) ? 'endnote' : 'footnote');
/** One that is not in any file yet. It gets its number there when it is saved. */
export const newNote = (note: NoteText = { text: '', lines: [BODY], spans: [], objects: {} }, kind: NoteKind = 'footnote'): DocObject => ({ kind: 'note', xml: `<w:${kind}Reference/>`, note });

const known = new WeakMap<object, Map<string, NoteText>>();
export function noteOf({ parts }: Pick<DocMeta, 'parts'>, object: DocObject): NoteText {
  if (object.note) return object.note;
  let notes = parts && known.get(parts);
  if (parts && !notes) known.set(parts, (notes = readNotes(parts)));
  return notes?.get(`${noteKind(object)} ${object.label}`) ?? { text: '', lines: [BODY], spans: [], objects: {} };
}
/** The words alone. */
export const noteText = (meta: Pick<DocMeta, 'parts'>, object: DocObject): string => noteOf(meta, object).text.replaceAll(OBJECT, '').replace(/\s+/g, ' ').trim();

const ROMAN: [string, number][] = [['c', 100], ['xc', 90], ['l', 50], ['xl', 40], ['x', 10], ['ix', 9], ['v', 5], ['iv', 4], ['i', 1]];
const roman = (n: number): string => {
  for (const [sign, worth] of ROMAN) if (n >= worth) return sign + roman(n - worth);
  return '';
};

/** The marks of the notes, in the order that they come. */
export const noteMarks = (spans: readonly Span[], objects: DocMeta['objects']): Span[] =>
  spans.filter(({ mark, value }) => mark === 'object' && objects[value]?.kind === 'note').sort((a, b) => a.from - b.from);

/** Word numbers them in the order that they come, whatever they are called in the file: footnotes 1, 2, 3 and endnotes i, ii, iii. */
export function noteNumbers(spans: readonly Span[], objects: DocMeta['objects']): Map<string, string> {
  const numbers = new Map<string, string>();
  const count = { footnote: 0, endnote: 0 };
  for (const { value } of noteMarks(spans, objects)) {
    const kind = noteKind(objects[value]);
    const number = ++count[kind];
    numbers.set(value, kind === 'endnote' ? roman(number) : String(number));
  }
  return numbers;
}

const sameNote = (a: NoteText, b: NoteText): boolean =>
  a === b || (a.text === b.text && JSON.stringify(a.lines) === JSON.stringify(b.lines) && JSON.stringify(a.spans) === JSON.stringify(b.spans));
/** Whether the notes say the same things in two versions of a document that have the same marks. */
export const sameNotes = (spans: readonly Span[], a: DocMeta, b: DocMeta): boolean =>
  a.objects === b.objects || noteMarks(spans, a.objects).every(({ value }) => a.objects[value] === b.objects[value] || (!!b.objects[value] && sameNote(noteOf(a, a.objects[value]), noteOf(b, b.objects[value]))));
