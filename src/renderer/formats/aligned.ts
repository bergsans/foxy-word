// Text that stands to the left, in the middle or to the right, in formats that say so with something
// before it and something after it. Markdown has no signs of its own for this. What GitHub and most
// other programs understand is a bit of HTML, with empty lines inside so that the rest is still Markdown:
//
//   <div align="center">
//
//   # Hats
//
//   </div>
import type { Text } from '@codemirror/state';
import type { Align } from '../../shared/rich';

export interface Range {
  from: number;
  to: number;
}
export interface Aligned {
  align: Align;
  /** What stands before the text, and what stands after it. */
  open: Range;
  close: Range;
  /** The element in Markdown, and the environment in LaTeX. */
  name: string;
}

const said = (attributes: string): Align | undefined =>
  /(?:\balign\s*=\s*["']?|\btext-align\s*:\s*)(left|center|right|justify)\b/i.exec(attributes)?.[1].toLowerCase() as Align | undefined;
export const alignTag = (align: Align): string => `<div align="${align}">`;
/** Another alignment for something that has one, or none at all. */
export const retag = (tag: string, align?: Align): string =>
  align ? tag.replace(/(\balign\s*=\s*["']?|\btext-align\s*:\s*)\w+/i, `$1${align}`) : tag.replace(/\s+align\s*=\s*(?:"[^"]*"|'[^']*'|\w+)/i, '').replace(/\btext-align\s*:\s*\w+;?\s*/i, '').replace(/\s+style\s*=\s*(?:""|'')/i, '');

const ALONE = /^ {0,3}<(\/?)(div|p|center|h[1-6])\b([^<>]*)>[ \t]*$/i;
const ONE_LINE = /^( {0,3}<(p|div|center|h[1-6])\b([^<>]*)>)(.*)(<\/\2>)[ \t]*$/i;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;

/** In the order that they begin. One can stand inside another, and then it is the inner one that counts. */
export function alignedIn(text: string): Aligned[] {
  if (!/\balign\s*=|\btext-align\s*:|<center\b/i.test(text)) return [];
  const out: Aligned[] = [];
  const open: { name: string; align?: Align; from: number; to: number }[] = [];
  let fence = '';
  let at = 0;
  for (const line of text.split('\n')) {
    const [from, to] = [at, at + line.length];
    at = to + 1;
    const [, sign] = FENCE.exec(line) ?? [];
    if (fence ? sign?.startsWith(fence) && !line.slice(line.indexOf(sign) + sign.length).trim() : sign) fence = fence ? '' : sign;
    if (fence || sign) continue;
    const alone = ALONE.exec(line);
    if (alone) {
      const name = alone[2].toLowerCase();
      if (!alone[1]) open.push({ name, align: said(alone[3]) ?? (name === 'center' ? 'center' : undefined), from, to });
      else {
        const index = open.findLastIndex((each) => each.name === name);
        const [mine] = index < 0 ? [] : open.splice(index);
        if (mine?.align) out.push({ align: mine.align, name, open: { from: mine.from, to: mine.to }, close: { from, to } });
      }
      continue;
    }
    const [, start, name, attributes, , end] = ONE_LINE.exec(line) ?? [];
    const align = name && (said(attributes) ?? (name.toLowerCase() === 'center' ? 'center' : undefined));
    if (align) out.push({ align, name: name.toLowerCase(), open: { from, to: from + start.length }, close: { from: from + line.lastIndexOf(end), to: from + line.lastIndexOf(end) + end.length } });
  }
  return out.sort((a, b) => a.open.from - b.open.from);
}

const ENVIRONMENTS: Record<string, Align> = { center: 'center', flushright: 'right', flushleft: 'left' };
/** LaTeX makes both edges straight unless it is told something else, so there is a name for the left as well. */
export const environmentFor = (align: Align): string | undefined => ({ center: 'center', right: 'flushright', left: 'flushleft', justify: undefined })[align];

export function alignedInLatex(text: string): Aligned[] {
  const out: Aligned[] = [];
  const open: { name: string; from: number; to: number }[] = [];
  for (const { index: from, 0: whole, 1: kind, 2: name } of text.matchAll(/(?<!\\)%.*|\\(begin|end)\{(center|flushright|flushleft)\}/g)) {
    const to = from + whole.length;
    if (kind === 'begin') open.push({ name, from, to });
    else if (kind && open.at(-1)?.name === name) {
      const mine = open.pop()!;
      out.push({ align: ENVIRONMENTS[name], name, open: { from: mine.from, to: mine.to }, close: { from, to } });
    }
  }
  return out.sort((a, b) => a.open.from - b.open.from);
}

/** The one that a place is in, if any. */
export const alignedAt = (all: readonly Aligned[], from: number, to = from): Aligned | undefined => all.findLast(({ open, close }) => open.from <= from && close.to >= to);

/** The same for a text in the editor, which is asked each time that the cursor moves. */
const remembering = (find: (text: string) => Aligned[]) => {
  const known = new WeakMap<Text, Aligned[]>();
  return (doc: Text): Aligned[] => {
    if (!known.has(doc)) known.set(doc, find(doc.toString()));
    return known.get(doc)!;
  };
};
export const markdownAligned = remembering(alignedIn);
export const latexAligned = remembering(alignedInLatex);

const HEADING = /^(\s*\\(?:part|chapter|(?:sub)*section|(?:sub)?paragraph)\*?(?:\[[^\]]*\])?\{)(?:\\(centering|raggedleft|raggedright)\b\s*)?/;
export const IN_HEADING: Record<string, Align> = { centering: 'center', raggedleft: 'right', raggedright: 'left' };
/** A heading does not listen to what is around it. */
export function inHeading(line: string): { at: number; to: number; align?: Align } | undefined {
  const [whole = '', lead, how] = HEADING.exec(line) ?? [];
  return lead === undefined ? undefined : { at: lead.length, to: whole.length, align: IN_HEADING[how] };
}
