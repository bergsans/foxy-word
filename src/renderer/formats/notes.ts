// Footnotes and endnotes in a Word file: what they say, and which number each of them has.
import type { DocMeta, DocObject } from '../../shared/document';
import type { Span } from '../../shared/rich';
import { plainText } from './docx-read';
import { descend, parseXml } from './xml';

export const isEndnote = (object: DocObject): boolean => /endnote/.test(object.xml);

const known = new WeakMap<Uint8Array, Map<string, string>>();
export function noteText(meta: Pick<DocMeta, 'parts'>, object: DocObject): string {
  const kind = isEndnote(object) ? 'endnote' : 'footnote';
  const part = Object.entries(meta.parts ?? {}).find(([path]) => path.endsWith(`/${kind}s.xml`))?.[1];
  if (!part) return '';
  let texts = known.get(part);
  if (!texts) {
    texts = new Map();
    for (const element of descend(parseXml(new TextDecoder().decode(part)))) if (element.name === `w:${kind}`) texts.set(element.attrs['w:id'], plainText(element).trim());
    known.set(part, texts);
  }
  return texts.get(object.label ?? '') ?? '';
}

const ROMAN: [string, number][] = [['c', 100], ['xc', 90], ['l', 50], ['xl', 40], ['x', 10], ['ix', 9], ['v', 5], ['iv', 4], ['i', 1]];
const roman = (n: number): string => {
  for (const [sign, worth] of ROMAN) if (n >= worth) return sign + roman(n - worth);
  return '';
};

/** Word numbers them in the order that they come, whatever they are called in the file: footnotes 1, 2, 3 and endnotes i, ii, iii. */
export function noteNumbers(spans: readonly Span[], objects: DocMeta['objects']): Map<string, string> {
  const numbers = new Map<string, string>();
  const count = { foot: 0, end: 0 };
  for (const { mark, value } of [...spans].sort((a, b) => a.from - b.from)) {
    const object = mark === 'object' ? objects[value] : undefined;
    if (object?.kind === 'note') numbers.set(value, isEndnote(object) ? roman(++count.end) : String(++count.foot));
  }
  return numbers;
}
