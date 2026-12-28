// Reads Word files. What the editor can show and change becomes text and marks.
// Everything else is kept as the XML it was, tied to its place in the text.
import { unzipSync } from 'fflate';
import { t } from '../../shared/i18n';
import type { DocMeta, DocObject, NoteText, RichDocument } from '../../shared/document';
import { BLOCK, BODY, OBJECT, PAGE_BREAK, parted, SOFT_BREAK, startsWithIndent, tidyPara, tidySpans, type Align, type Mark, type Para, type ParaStyle, type Span } from '../../shared/rich';
import { alignmentOf, FIRST_INDENT, FIRST_LINE, INLINE_CODE_NAMES, STEP, STYLE_NAMES, text, WORD_NAME } from './docx-common';
import { all, child, descend, isOn, parseXml, type XmlElement } from './xml';

const LIMIT = 600 * 1024 * 1024;

export interface StyleInfo {
  id: string;
  name: string;
  type: string;
  basedOn?: string;
  isDefault: boolean;
  element: XmlElement;
}
export interface Relationship {
  id: string;
  type: string;
  target: string;
  external: boolean;
}

export function unpack(file: Uint8Array): Record<string, Uint8Array> {
  if (file[0] === 0xd0 && file[1] === 0xcf) throw new Error(t('error.locked'));
  let total = 0;
  try {
    return unzipSync(file, {
      filter: ({ name, originalSize }) => {
        total += originalSize;
        if (total > LIMIT) throw new Error('too big');
        return !name.endsWith('/');
      },
    });
  } catch (error) {
    throw new Error(total > LIMIT ? t('error.wordTooBig') : t('error.notWord', { reason: (error as Error).message }));
  }
}

export function relationships(parts: Record<string, Uint8Array>, of: string): Relationship[] {
  const slash = of.lastIndexOf('/') + 1;
  const source = parts[`${of.slice(0, slash)}_rels/${of.slice(slash)}.rels`];
  if (!source) return [];
  return all(parseXml(text(source)).children[0], 'Relationship').map(({ attrs }) => ({
    id: attrs.Id, type: attrs.Type?.split('/').pop() ?? '', target: attrs.Target ?? '', external: attrs.TargetMode === 'External',
  }));
}
export const resolvePath = (from: string, target: string): string => {
  if (target.startsWith('/')) return target.slice(1);
  const out = from.split('/').slice(0, -1);
  for (const part of target.split('/')) if (part === '..') out.pop();
    else if (part !== '.') out.push(part);
  return out.join('/');
};
export const mainPart = (parts: Record<string, Uint8Array>): string =>
  relationships(parts, '').find((r) => r.type === 'officeDocument')?.target.replace(/^\//, '') ?? 'word/document.xml';

export function readStyles(source: string): { styles: Map<string, StyleInfo>; defaults?: XmlElement } {
  const styles = new Map<string, StyleInfo>();
  if (!source) return { styles };
  const root = parseXml(source).children[0];
  for (const element of all(root, 'w:style')) {
    const { attrs } = element;
    styles.set(attrs['w:styleId'], {
      id: attrs['w:styleId'],
      name: (child(element, 'w:name')?.attrs['w:val'] ?? attrs['w:styleId']).toLowerCase(),
      type: attrs['w:type'] ?? 'paragraph',
      basedOn: child(element, 'w:basedOn')?.attrs['w:val'],
      isDefault: isOn({ ...element, attrs: { 'w:val': attrs['w:default'] ?? '0' } }),
      element,
    });
  }
  return { styles, defaults: child(root, 'w:docDefaults') };
}

/** Objects can go from one document to another, so no two of them have the same name. */
let counter = 0;
export const objectId = (): string => `o${++counter}`;

/** Paragraphs and tables one after the other: the text itself, or what a note says. */
interface Story {
  lines: string[];
  paras: Para[];
  /** Whether each of them begins further in, if that can be told. */
  firsts: (boolean | undefined)[];
  spans: Span[];
  objects: Record<string, DocObject>;
}

/** What has to be known about a file before anything in it can be read. */
function readerOf(parts: Record<string, Uint8Array>) {
  const main = mainPart(parts);
  const mainRels = relationships(parts, main);
  const related = (type: string) => {
    const rel = mainRels.find((r) => r.type === type && !r.external);
    return rel ? text(parts[resolvePath(main, rel.target)]) : '';
  };
  const { styles, defaults } = readStyles(related('styles'));
  const themeFonts = readTheme(related('theme'));
  const formats = readNumbering(related('numbering'));
  const defaultStyle = [...styles.values()].find((s) => s.type === 'paragraph' && s.isDefault);

  // ---- what a style says, followed up through the styles it is based on
  const chain = (id: string | undefined): StyleInfo[] => {
    const out: StyleInfo[] = [];
    for (let style = id ? styles.get(id) : undefined; style && !out.includes(style); style = style.basedOn ? styles.get(style.basedOn) : undefined) out.push(style);
    return out;
  };
  const fromStyle = (id: string | undefined, block: 'w:pPr' | 'w:rPr', name: string): XmlElement | undefined => {
    for (const style of chain(id)) {
      const found = child(child(style.element, block), name);
      if (found) return found;
    }
    return child(child(child(defaults, block === 'w:rPr' ? 'w:rPrDefault' : 'w:pPrDefault'), block), name);
  };
  const fontOf = (element: XmlElement | undefined): string | undefined => {
    if (!element) return undefined;
    const theme = element.attrs['w:asciiTheme'] ?? element.attrs['w:hAnsiTheme'];
    return (theme && themeFonts[theme.startsWith('major') ? 'major' : 'minor']) || element.attrs['w:ascii'] || element.attrs['w:hAnsi'];
  };
  const base = {
    font: fontOf(fromStyle(defaultStyle?.id, 'w:rPr', 'w:rFonts')) ?? 'Times New Roman',
    size: Number(fromStyle(defaultStyle?.id, 'w:rPr', 'w:sz')?.attrs['w:val'] ?? 20) / 2,
  };

  /** `part` is where the elements are, and `source` what it says. */
  function story(elements: XmlElement[], part: string, source: string): Story {
    const rels = part === main ? mainRels : relationships(parts, part);
    const lines: string[] = [];
    const paras: Para[] = [];
    const firsts: (boolean | undefined)[] = [];
    const spans: Span[] = [];
    const objects: Record<string, DocObject> = {};
    let offset = 0;
    let waiting: string[] = []; // Bookmarks and such between paragraphs.
    const keep = (object: DocObject): string => {
      const id = objectId();
      objects[id] = object;
      return id;
    };
    const raw = (element: XmlElement) => source.slice(element.start, element.end);

    const endParagraph = (content: string, para: Para, first?: boolean) => {
      lines.push(content);
      paras.push(para);
      firsts.push(first);
      offset += content.length + 1;
    };
    const addBlock = (element: XmlElement, object: Omit<DocObject, 'xml' | 'block'>) => {
      spans.push({ from: offset, to: offset + 1, mark: 'object', value: keep({ ...object, xml: raw(element), block: true }) });
      endParagraph(OBJECT, BLOCK);
    };

    for (const element of elements) {
      switch (element.name) {
        case 'w:p':
          paragraph(element);
          break;
        case 'w:tbl':
          addBlock(element, {
            kind: 'table', label: t('word.tableName'),
            rows: all(element, 'w:tr').map((row) => all(row, 'w:tc').map((cell) => [...paragraphsIn(cell)].map(plainText).join(' ').trim())),
          });
          break;
        case 'w:sectPr':
          break; // Stays in the file: the writer copies everything after the last block.
        case 'w:bookmarkStart':
        case 'w:bookmarkEnd':
        case 'w:commentRangeStart':
        case 'w:commentRangeEnd':
        case 'w:permStart':
        case 'w:permEnd':
          waiting.push(raw(element));
          break;
        case 'w:proofErr':
          break;
        default: {
          const gallery = [...descend(element)].find((e) => e.name === 'w:docPartGallery')?.attrs['w:val'] ?? '';
          const label = /table of contents/i.test(gallery) ? t('word.contents') : plainText(element).slice(0, 90) || t('word.object');
          addBlock(element, { kind: 'other', label });
        }
      }
    }
    if (!lines.length) endParagraph('', BODY);
    // What is left over, such as the end of a bookmark, goes last.
    for (const xml of waiting) spans.push({ from: offset - 1, to: offset - 1, mark: 'anchor', value: keep({ kind: 'other', xml }) });

    function paragraph(element: XmlElement): void {
      const pPr = child(element, 'w:pPr');
      const styleId = child(pPr, 'w:pStyle')?.attrs['w:val'];
      const info = styleId ? styles.get(styleId) : undefined;
      const style: ParaStyle = info ? (STYLE_NAMES[info.name] ?? STYLE_NAMES[chain(info.id).find((s) => STYLE_NAMES[s.name] && s.name !== 'normal')?.name ?? ''] ?? 'body') : 'body';

      const para: { -readonly [K in keyof Para]: Para[K] } = { style };
      let first = info?.name === FIRST_INDENT ? true : undefined;
      const numPr = child(pPr, 'w:numPr') ?? (info ? fromStyle(info.id, 'w:pPr', 'w:numPr') : undefined);
      const numId = child(numPr, 'w:numId')?.attrs['w:val'];
      if (numId && numId !== '0' && style !== 'h1' && !/^h\d$/.test(style)) {
        const level = Number(child(numPr, 'w:ilvl')?.attrs['w:val'] ?? 0);
        para.list = formats.get(numId)?.[level] === 'bullet' ? 'bullet' : 'number';
        para.level = level;
        if (child(pPr, 'w:numPr')) para.numId = numId;
      }
      // Only styles that the writer would not choose by itself have to be remembered.
      if (para.list) {
        if (info?.name !== 'list paragraph') para.styleId = info?.id ?? defaultStyle?.id;
      } else if (info && info.name !== WORD_NAME[style].toLowerCase() && info.name !== FIRST_INDENT) {
        para.styleId = info.id;
      }

      let rest = '';
      let align: Align | undefined;
      for (const property of pPr?.children ?? []) {
        const { name, attrs } = property;
        if (name === 'w:pStyle') continue;
        if (name === 'w:numPr') {
          if (!para.list) rest += raw(property);
        } else if (name === 'w:jc') {
          align = alignmentOf(attrs['w:val']);
          if (!align) rest += raw(property);
        } else if (name === 'w:ind') {
          const left = Number(attrs['w:left'] ?? attrs['w:start'] ?? 0);
          const known = Object.keys(attrs).every((key) => ['w:left', 'w:start', 'w:firstLine'].includes(key));
          if (known && !para.list) {
            if (left) para.level = left / STEP;
            if (attrs['w:firstLine'] !== undefined) first = Number(attrs['w:firstLine']) > 0;
          } else {
            rest += raw(property);
          }
        } else {
          rest += raw(property);
        }
      }
      if (rest) para.rest = rest;
      align ??= alignmentOf(/<w:jc\b/.test(rest) ? '' : fromStyle(info?.id ?? defaultStyle?.id, 'w:pPr', 'w:jc')?.attrs['w:val']);
      if (align !== 'left') para.align = align;
      if (first === undefined && style === 'body' && !para.list) {
        const inherited = fromStyle(info?.id ?? defaultStyle?.id, 'w:pPr', 'w:ind');
        first = Number(inherited?.attrs['w:firstLine'] ?? 0) > 0 && !/<w:ind\b/.test(rest);
      }

      // ---- the text
      let content = '';
      const at = () => offset + content.length;
      const anchor = (xml: string) => spans.push({ from: at(), to: at(), mark: 'anchor', value: keep({ kind: 'other', xml }) });
      for (const xml of waiting) anchor(xml);
      waiting = [];
      const styleFont = fontOf(fromStyle(info?.id ?? defaultStyle?.id, 'w:rPr', 'w:rFonts')) ?? base.font;
      const styleSize = fromStyle(info?.id ?? defaultStyle?.id, 'w:rPr', 'w:sz')?.attrs['w:val'];

      type Outer = { mark: Mark; value: string }[];
      const walk = (parent: XmlElement, outer: Outer) => {
        for (const node of parent.children) {
          switch (node.name) {
            case 'w:pPr':
            case 'w:proofErr':
              break;
            case 'w:r':
              run(node, outer);
              break;
            case 'w:hyperlink': {
              const rel = rels.find((r) => r.id === node.attrs['r:id']);
              const target = (rel?.target ?? '') + (node.attrs['w:anchor'] ? `#${node.attrs['w:anchor']}` : '');
              walk(node, target ? [...outer, { mark: 'link', value: target }] : outer);
              break;
            }
            case 'w:ins':
            case 'w:moveTo':
              walk(node, [...outer, { mark: 'ins', value: source.slice(node.start, node.contentStart) }]);
              break;
            case 'w:smartTag':
            case 'w:customXml':
            case 'w:dir':
            case 'w:bdo':
              walk(node, outer);
              break;
            case 'w:bookmarkStart':
              if (node.attrs['w:name'] !== '_GoBack') anchor(raw(node));
              break;
            case 'w:del':
            case 'w:moveFrom':
            case 'w:bookmarkEnd':
            case 'w:commentRangeStart':
            case 'w:commentRangeEnd':
            case 'w:permStart':
            case 'w:permEnd':
            case 'w:moveFromRangeStart':
            case 'w:moveFromRangeEnd':
            case 'w:moveToRangeStart':
            case 'w:moveToRangeEnd':
              anchor(raw(node));
              break;
            default:
              // Content controls, simple fields, formulas: one unit, shown by its text.
              object(raw(node), describe(node), outer);
          }
        }
      };
      const object = (xml: string, about: Omit<DocObject, 'xml'>, outer: Outer) => {
        const from = at();
        content += OBJECT;
        spans.push({ from, to: from + 1, mark: 'object', value: keep({ ...about, xml }) });
        for (const { mark, value } of outer) spans.push({ from, to: from + 1, mark, value });
      };

      const run = (node: XmlElement, outer: Outer) => {
        const rPr = child(node, 'w:rPr');
        const marks: { mark: Mark; value: string }[] = [...outer];
        let other = '';
        const inLink = outer.some((m) => m.mark === 'link');
        for (const property of rPr?.children ?? []) {
          const { name, attrs } = property;
          const value = attrs['w:val'];
          const toggle = { 'w:b': 'bold', 'w:i': 'italic', 'w:strike': 'strike' }[name] as Mark | undefined;
          if (toggle && isOn(property)) marks.push({ mark: toggle, value: '' });
          else if (name === 'w:bCs' || name === 'w:iCs' || name === 'w:szCs') continue;
          else if (name === 'w:u' && isOn(property)) marks.push({ mark: 'underline', value: value === 'single' || !value ? '' : value });
          else if (name === 'w:vertAlign' && (value === 'superscript' || value === 'subscript')) marks.push({ mark: value === 'superscript' ? 'sup' : 'sub', value: '' });
          else if (name === 'w:highlight' && isOn(property)) marks.push({ mark: 'highlight', value: value === 'yellow' ? '' : value });
          else if (name === 'w:color' && /^[0-9a-f]{6}$/i.test(value ?? '') && !attrs['w:themeColor'] && !inLink) marks.push({ mark: 'color', value: value.toLowerCase() });
          else if (name === 'w:sz') {
            if (value !== (styleSize ?? String(base.size * 2))) marks.push({ mark: 'size', value: String(Number(value) / 2) });
          } else if (name === 'w:rFonts') {
            const font = fontOf(property);
            if (font && font !== styleFont) marks.push({ mark: 'font', value: font });
            else if (!font) other += raw(property);
          } else if (name === 'w:rStyle') {
            const character = styles.get(value)?.name;
            if (character === 'strong') marks.push({ mark: 'bold', value: '' });
            else if (character === 'emphasis') marks.push({ mark: 'italic', value: '' });
            else if (character && INLINE_CODE_NAMES.includes(character)) marks.push({ mark: 'code', value: '' });
            else if (character !== 'hyperlink' || !inLink) other += raw(property);
          } else if (name === 'w:u' && inLink) continue;
          else other += raw(property);
        }
        if (other) marks.push({ mark: 'rest', value: other });

        let piece = '';
        const flush = () => {
          if (!piece) return;
          const from = at();
          content += piece;
          for (const { mark, value } of marks) spans.push({ from, to: from + piece.length, mark, value });
          piece = '';
        };
        const properties = rPr ? raw(rPr) : '';
        for (const part of node.children) {
          switch (part.name) {
            case 'w:rPr':
            case 'w:lastRenderedPageBreak':
            case 'w:footnoteRef': // The number of a note, where it is written out.
            case 'w:endnoteRef':
              break;
            case 'w:t':
              // Line breaks in the source are only spaces.
              piece += part.text.replace(/[\r\n]+/g, ' ').replaceAll(OBJECT, '');
              break;
            case 'w:tab':
              piece += '\t';
              break;
            case 'w:cr':
              piece += SOFT_BREAK;
              break;
            case 'w:br':
              if (part.attrs['w:type'] === 'page') piece += PAGE_BREAK;
              else if (!part.attrs['w:type'] || part.attrs['w:type'] === 'textWrapping') piece += SOFT_BREAK;
              else {
                flush();
                object(`<w:r>${properties}${raw(part)}</w:r>`, { kind: 'break', label: t('word.columnBreak') }, outer);
              }
              break;
            case 'w:noBreakHyphen':
              piece += '\u2011';
              break;
            case 'w:softHyphen':
              piece += '\u00ad';
              break;
            case 'w:fldChar':
            case 'w:instrText':
            case 'w:commentReference':
            case 'w:delText':
            case 'w:delInstrText':
            case 'w:annotationRef':
              flush();
              anchor(`<w:r>${properties}${raw(part)}</w:r>`);
              break;
            default:
              flush();
              object(`<w:r>${properties}${raw(part)}</w:r>`, describe(part), outer);
          }
        }
        flush();
      };
      walk(element, []);
      endParagraph(content, tidyPara(para), first);
    }

    function describe(node: XmlElement): Omit<DocObject, 'xml'> {
      if (/^w:(foot|end)noteReference$/.test(node.name)) return { kind: 'note', label: node.attrs['w:id'] };
      if (node.name.startsWith('m:')) return { kind: 'formula', label: plainText(node) || t('word.formula') };
      if (node.name === 'w:sym') return { kind: 'other', label: String.fromCharCode(parseInt(node.attrs['w:char'] ?? '25a1', 16) & 0xffff) };
      if (/^(w:drawing|w:pict|w:object|mc:AlternateContent)$/.test(node.name)) {
        const inside = [...descend(node)];
        const blip = inside.find((e) => e.name === 'a:blip');
        const legacy = inside.find((e) => e.name === 'v:imagedata');
        const id = blip?.attrs['r:embed'] ?? legacy?.attrs['r:id'];
        const rel = rels.find((r) => r.id === id && !r.external);
        const extent = inside.find((e) => e.name === 'wp:extent');
        const label = inside.find((e) => e.name === 'wp:docPr')?.attrs.descr;
        const path = rel && resolvePath(part, rel.target);
        if (path && parts[path]) {
          const type = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp', bmp: 'image/bmp' }[path.split('.').pop()!.toLowerCase()];
          return {
            kind: 'image', label: label ?? t('word.picture'),
            src: type ? `part:${path}|${type}` : undefined,
            width: extent ? Number(extent.attrs.cx) / 12700 : undefined,
            height: extent ? Number(extent.attrs.cy) / 12700 : undefined,
          };
        }
        return { kind: 'image', label: label ?? (plainText(node).slice(0, 60) || t('word.picture')) };
      }
      return { kind: 'other', label: plainText(node).slice(0, 90) || t('word.object') };
    }

    return { lines, paras, firsts, spans: tidySpans(spans), objects };
  }

  return { main, mainRels, base, story, gap: Number(fromStyle(defaultStyle?.id, 'w:pPr', 'w:spacing')?.attrs['w:after'] ?? 0) / 20 };
}

/** Paragraphs that begin in another way than the others say so themselves. */
const settled = ({ lines, paras, firsts }: Story, paragraphs: DocMeta['paragraphs']): Para[] => paras.map((para, i) => {
  if (para.style !== 'body' || para.list || firsts[i] === undefined || !lines[i]) return para;
  return startsWithIndent(paras, (n) => lines[n].length, i, paragraphs) === firsts[i] ? para : tidyPara({ ...para, first: firsts[i] });
});

export const readDocx = (file: Uint8Array): RichDocument => readParts(unpack(file));

/**
 * What comes after an empty row in a paragraph looks as it did: it begins where the other rows do,
 * and on the same page. In a list, a new paragraph would have been a new item.
 */
const afterGap = (para: Para): Para | undefined =>
  para.list ? undefined : tidyPara({ ...para, first: undefined, rest: para.rest?.replace(/<w:pageBreakBefore\b[^>]*>| w:(?:hanging|firstLine)(?:Chars)?="[^"]*"/g, '') });

/** Reads the parts of a Word file, which may come from an older format. */
export function readParts(parts: Record<string, Uint8Array>): RichDocument {
  const { main, base, gap, story } = readerOf(parts);
  const source = text(parts[main]);
  if (!source) throw new Error(t('error.noDocument'));
  const documentElement = parseXml(source).children[0];
  const body = child(documentElement, 'w:body');
  if (!body) throw new Error(t('error.noDocument'));
  const told = story(body.children, main, source);
  const { lines, paras, firsts, spans, objects } = told;

  // ---- does this document indent its paragraphs, or put space between them?
  const lengthOf = (i: number) => lines[i].length;
  const candidates = paras.flatMap((_, i) => (startsWithIndent(paras, lengthOf, i, 'indent') ? [i] : []));
  const indented = candidates.filter((i) => firsts[i]).length;
  // When no paragraph comes right after another, there is still no space to show if the file has none.
  const paragraphs: DocMeta['paragraphs'] = (candidates.length ? indented * 2 >= candidates.length : !gap) ? 'indent' : 'space';
  return {
    ...parted(lines.join('\n'), settled(told, paragraphs), afterGap), spans,
    meta: { font: base.font, size: base.size, original: { ...base }, paragraphs, gap, objects, parts, firstLine: usualFirstLine(documentElement) },
  };
}

export type NoteKind = 'footnote' | 'endnote';
/** Where a file keeps its notes, if it has any. */
export function notePart(parts: Readonly<Record<string, Uint8Array>>, kind: NoteKind): string | undefined {
  const main = mainPart(parts);
  const rel = relationships(parts, main).find((r) => r.type === `${kind}s` && !r.external);
  const part = rel ? resolvePath(main, rel.target) : `word/${kind}s.xml`;
  return parts[part] ? part : undefined;
}
/** What all the notes in a file say. They are called `footnote 2` and the like, after the marks in the text. */
export function readNotes(parts: Readonly<Record<string, Uint8Array>>): Map<string, NoteText> {
  const { story } = readerOf(parts);
  const notes = new Map<string, NoteText>();
  for (const kind of ['footnote', 'endnote'] as const) {
    const part = notePart(parts, kind);
    if (!part) continue;
    const source = text(parts[part]);
    for (const element of all(parseXml(source).children[0], `w:${kind}`)) {
      // The lines that separate them from the text are among them.
      if (/separator|notice/i.test(element.attrs['w:type'] ?? '')) continue;
      const told = story(element.children, part, source);
      // The number and what comes after it are not a part of what it says.
      const [{ length }] = /^[ \t\u00a0]*/.exec(told.lines[0])!;
      told.lines[0] = told.lines[0].slice(length);
      const back = (at: number) => Math.max(0, at - length);
      const spans = tidySpans(told.spans.map((span) => ({ ...span, from: back(span.from), to: back(span.to) })));
      notes.set(`${kind} ${element.attrs['w:id']}`, { text: told.lines.join('\n'), lines: settled(told, 'space'), spans, objects: told.objects });
    }
  }
  return notes;
}

/** The first-line indent that this document uses most. */
function usualFirstLine(root: XmlElement): number {
  const counts = new Map<number, number>();
  for (const element of descend(root)) {
    const value = element.name === 'w:ind' ? Number(element.attrs['w:firstLine'] ?? 0) : 0;
    if (value > 0) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? FIRST_LINE;
}

/** Also those in tables inside the cell. */
function* paragraphsIn(element: XmlElement): Generator<XmlElement> {
  for (const each of element.children) if (each.name === 'w:p') yield each;
    else yield* paragraphsIn(each);
}

export function plainText(element: XmlElement): string {
  let out = element.name === 'w:t' || element.name === 'm:t' ? element.text : /^w:(tab|br|cr)$/.test(element.name) ? ' ' : '';
  for (const c of element.children) {
    if (c.name === 'w:instrText' || c.name === 'w:delText' || c.name === 'mc:Fallback') continue;
    if (c.name === 'w:p' && out) out += ' ';
    out += plainText(c);
  }
  return out;
}

export function readTheme(source: string): { major?: string; minor?: string } {
  if (!source) return {};
  const fonts = [...descend(parseXml(source))].filter((e) => /^a:(major|minor)Font$/.test(e.name));
  const typeface = (name: string) => child(fonts.find((f) => f.name === name), 'a:latin')?.attrs.typeface || undefined;
  return { major: typeface('a:majorFont'), minor: typeface('a:minorFont') };
}

/** For each list in the file, the kind of number on each level. */
function readNumbering(source: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  if (!source) return out;
  const root = parseXml(source).children[0];
  const kinds = new Map<string, string[]>();
  for (const abstract of all(root, 'w:abstractNum')) {
    const levels: string[] = [];
    for (const level of all(abstract, 'w:lvl')) levels[Number(level.attrs['w:ilvl'])] = child(level, 'w:numFmt')?.attrs['w:val'] ?? 'decimal';
    kinds.set(abstract.attrs['w:abstractNumId'], levels);
  }
  for (const num of all(root, 'w:num')) out.set(num.attrs['w:numId'], kinds.get(child(num, 'w:abstractNumId')?.attrs['w:val'] ?? '') ?? []);
  return out;
}
