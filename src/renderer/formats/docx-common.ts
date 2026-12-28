// What the reader and the writer of Word files have to agree on.
import type { Align, ParaStyle } from '../../shared/rich';
import { parseXml } from './xml';

/** Word knows its own styles by these names in every language. The ids vary. */
export const STYLE_NAMES: Record<string, ParaStyle> = {
  normal: 'body', 'body text': 'body', 'body text first indent': 'body', 'first paragraph': 'body', compact: 'body', 'list paragraph': 'body',
  title: 'title', subtitle: 'subtitle',
  'heading 1': 'h1', 'heading 2': 'h2', 'heading 3': 'h3', 'heading 4': 'h4', 'heading 5': 'h5', 'heading 6': 'h6',
  quote: 'quote', 'intense quote': 'quote', 'block text': 'quote',
  'html preformatted': 'code', 'plain text': 'code', 'source code': 'code',
};
export const FIRST_INDENT = 'body text first indent';
/** The name Word should find each of our styles under. */
export const WORD_NAME: Record<ParaStyle, string> = {
  body: 'Normal', title: 'Title', subtitle: 'Subtitle', h1: 'heading 1', h2: 'heading 2', h3: 'heading 3', h4: 'heading 4', h5: 'heading 5', h6: 'heading 6',
  quote: 'Quote', code: 'HTML Preformatted', block: 'Normal',
};
export const INLINE_CODE = 'Inline Code';
/** What this style is called in files from other programs. */
export const INLINE_CODE_NAMES = ['inline code', 'verbatim char', 'html code', 'source text'];

/** The order Word's schema wants for the properties of a paragraph and of a run. */
export const PARA_ORDER =
  'pStyle keepNext keepLines pageBreakBefore framePr widowControl numPr suppressLineNumbers pBdr shd tabs suppressAutoHyphens kinsoku wordWrap overflowPunct topLinePunct autoSpaceDE autoSpaceDN bidi adjustRightInd snapToGrid spacing ind contextualSpacing mirrorIndents suppressOverlap jc textDirection textAlignment textboxTightWrap outlineLvl divId cnfStyle rPr sectPr pPrChange'.split(' ');
export const RUN_ORDER =
  'rStyle rFonts b bCs i iCs caps smallCaps strike dstrike outline shadow emboss imprint noProof snapToGrid vanish webHidden color spacing w kern position sz szCs highlight u effect bdr shd fitText vertAlign rtl cs em lang eastAsianLayout specVanish oMath rPrChange'.split(' ');

/** Half an inch, the step Word uses for indents. In twentieths of a point. */
export const STEP = 720;
export const FIRST_LINE = 340;
export const text = (bytes: Uint8Array | undefined): string => {
  if (!bytes) return '';
  const utf16 = (bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff);
  return new TextDecoder(utf16 ? (bytes[0] === 0xff ? 'utf-16le' : 'utf-16be') : 'utf-8').decode(bytes);
};
export const bytes = (source: string): Uint8Array => new TextEncoder().encode(source);

/** Puts properties in the order the schema wants. Later ones win over earlier ones. */
export function ordered(xml: string, order: string[], tag: 'w:pPr' | 'w:rPr'): string {
  if (!xml) return '';
  const found = new Map<string, string>();
  for (const element of parseXml(xml).children) found.set(element.name.replace(/^w:/, ''), xml.slice(element.start, element.end));
  const rank = (name: string) => order.indexOf(name) + 1 || order.length;
  const sorted = [...found].sort(([a], [b]) => rank(a) - rank(b));
  return `<${tag}>${sorted.map(([, part]) => part).join('')}</${tag}>`;
}

/** What Word calls the ways that a paragraph can stand. */
export const alignmentOf = (jc: string | undefined): Align | undefined => ({ left: 'left', start: 'left', center: 'center', right: 'right', end: 'right', both: 'justify' } as Record<string, Align>)[jc ?? ''];
export const JC: Record<Align, string> = { left: 'left', center: 'center', right: 'right', justify: 'both' };
