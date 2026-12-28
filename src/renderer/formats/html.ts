// Formatted text as HTML: for the clipboard, and for making PDFs.
import type { DocMeta, DocObject, NoteText } from '../../shared/document';
import { BODY, OBJECT, PAGE_BREAK, SOFT_BREAK, tidyPara, tidySpans, type Align, type Mark, type Para, type ParaStyle, type Slice, type Span } from '../../shared/rich';
import { objectId } from './docx-read';
import { noteNumbers, noteOf } from './notes';
import { addressOf, LINE, measure, type Size } from './pictures';

/** The notes come after the text, each with the number that it has there. */
type Notes = { number: string; said: NoteText }[];

const escape = (text: string): string => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Runs of text that have the same marks from start to end. */
export function runs(slice: Slice, from: number, to: number): { text: string; from: number; marks: Span[] }[] {
  const cuts = new Set([from, to]);
  const relevant = slice.spans.filter((s) => s.mark !== 'anchor' && s.from < to && s.to > from);
  for (const span of relevant) {
    if (span.from > from) cuts.add(span.from);
    if (span.to < to) cuts.add(span.to);
  }
  const points = [...cuts].sort((a, b) => a - b);
  return points.slice(1).map((end, i) => ({
    text: slice.text.slice(points[i], end),
    from: points[i],
    marks: relevant.filter((s) => s.from <= points[i] && s.to >= end),
  }));
}

const TAGS: Partial<Record<Mark, string>> = { bold: 'b', italic: 'i', underline: 'u', strike: 's', code: 'code', highlight: 'mark', sup: 'sup', sub: 'sub' };
const BLOCKS: Record<ParaStyle, string> = {
  body: 'p', title: 'h1', subtitle: 'h2', h1: 'h1', h2: 'h2', h3: 'h3', h4: 'h4', h5: 'h5', h6: 'h6', quote: 'blockquote', code: 'pre', block: 'div',
};

function inlineHtml(slice: Slice, from: number, to: number, objects?: DocMeta['objects'], numbers?: Map<string, string>): string {
  return runs(slice, from, to).map(({ text, marks }) => {
    const object = marks.find((m) => m.mark === 'object');
    if (object) {
      const it = objects?.[object.value];
      if (it?.kind === 'note') return numbers?.has(object.value) ? `<sup>${numbers.get(object.value)}</sup>` : '';
      if (it?.kind === 'image' && (it.src ?? it.data)) return `<img src="${it.src ?? addressOf(it.data!)}"${it.width ? ` style="width:${it.width}pt"` : ''} alt="${escape(it.label ?? '')}">`;
      if (it?.rows) return `<table>${it.rows.map((row) => `<tr>${row.map((cell) => `<td>${escape(cell)}</td>`).join('')}</tr>`).join('')}</table>`;
      return escape(it?.label ?? '');
    }
    let html = escape(text)
      .replaceAll(SOFT_BREAK, '<br>')
      .replaceAll(PAGE_BREAK, '<span class="page-break"></span>')
      .replaceAll('\t', '<span class="tab">\t</span>');
    const styles: string[] = [];
    for (const { mark, value } of marks) {
      if (mark === 'font') styles.push(`font-family:'${value.replace(/['"\\;]/g, '')}'`);
      if (mark === 'size') styles.push(`font-size:${Number(value)}pt`);
      if (mark === 'color') styles.push(`color:#${value}`);
    }
    if (styles.length) html = `<span style="${styles.join(';')}">${html}</span>`;
    for (const { mark } of marks) if (TAGS[mark]) html = `<${TAGS[mark]}>${html}</${TAGS[mark]}>`;
    const link = marks.find((m) => m.mark === 'link');
    return link ? `<a href="${escape(link.value)}">${html}</a>` : html;
  }).join('');
}

export function toHtml(slice: Slice, meta?: DocMeta, paragraph?: (index: number) => string | undefined): string {
  const numbers = meta && noteNumbers(slice.spans, meta.objects);
  const out = blocksHtml(slice, meta?.objects, paragraph, numbers);
  const notes: Notes = [...(numbers ?? [])].map(([id, number]) => ({ number, said: noteOf(meta!, meta!.objects[id]) }));
  if (notes.length) out.push('<hr>', ...notes.map(({ number, said }) => blocksHtml(said, said.objects, () => 'note').join('').replace(/(<\w+[^>]*>)/, `$1<sup>${number}</sup> `)));
  return out.join('');
}

const aligned = ({ align }: Para): string => (align && align !== 'left' ? `text-align:${align}` : '');
function blocksHtml(slice: Slice, objects?: DocMeta['objects'], paragraph?: (index: number) => string | undefined, numbers?: Map<string, string>): string[] {
  const out: string[] = [];
  const open: { tag: string }[] = [];
  let pos = 0;
  const closeTo = (depth: number) => {
    while (open.length > depth) out.push(`</li></${open.pop()!.tag}>`);
  };
  slice.text.split('\n').forEach((line, index) => {
    const para = slice.lines[index] ?? BODY;
    const body = inlineHtml(slice, pos, pos + line.length, objects, numbers);
    pos += line.length + 1;
    if (para.list) {
      const depth = (para.level ?? 0) + 1;
      const tag = para.list === 'bullet' ? 'ul' : 'ol';
      closeTo(depth);
      if (open.length === depth && open[depth - 1].tag !== tag) closeTo(depth - 1);
      else if (open.length === depth) out.push('</li>');
      while (open.length < depth) {
        out.push(`<${tag}>`);
        open.push({ tag });
        if (open.length < depth) out.push('<li>');
      }
      out.push(`<li${aligned(para) && ` style="${aligned(para)}"`}>${body}`);
      return;
    }
    closeTo(0);
    const tag = BLOCKS[para.style];
    const styles = [aligned(para), para.level ? `margin-left:${para.level * 1.27}cm` : ''].filter(Boolean);
    const name = [para.style === 'title' || para.style === 'subtitle' ? para.style : '', paragraph?.(index) ?? ''].filter(Boolean).join(' ');
    out.push(`<${tag}${name ? ` class="${name}"` : ''}${styles.length ? ` style="${styles.join(';')}"` : ''}>${body || '<br>'}</${tag}>`);
  });
  closeTo(0);
  return out;
}

// ---------------------------------------------------------------- reading

const SKIP = new Set(['SCRIPT', 'STYLE', 'HEAD', 'META', 'TITLE', 'TEMPLATE', 'NOSCRIPT', 'SVG', 'IFRAME', 'OBJECT']);
/** What Word calls the paragraphs that HTML has no name for. */
const WORDS: Record<string, ParaStyle> = { MsoTitle: 'title', MsoSubtitle: 'subtitle', MsoQuote: 'quote', MsoIntenseQuote: 'quote' };
const BROKEN = new RegExp(`${SOFT_BREAK} *$`);
/** Signs that nobody sees, such as those that say where a word can be divided, and the one that stands for something else here. */
const UNSEEN = new RegExp(`[\u00ad\u200b\ufeff${OBJECT}]`, 'g');
/** What is one paragraph, however many line breaks there are in it. A mail that is quoted in another is not. */
const isOne = (el: HTMLElement, tag: string): boolean => /^(?:P|H[1-6]|LI|D[TD]|FIGCAPTION)$/.test(tag) || (tag === 'BLOCKQUOTE' && !el.querySelector('div'));
/** `[1]`, or another sign for something that is further down on the page. */
const REFERENCE = /^\s*(?:\[[^\]]{1,8}\]|[\d*†‡§]{1,4}|[a-z])\s*$/i;
const BLOCK = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'BLOCKQUOTE', 'PRE', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'UL', 'OL', 'TABLE', 'TR', 'FIGURE', 'FIGCAPTION', 'DL', 'DT', 'DD', 'HR', 'CENTER']);

/**
 * Browsers write a space that would not show as one that cannot be broken. Somebody who writes puts
 * one between a number and what belongs to it, and there it stays.
 */
const spaces = (text: string): string =>
  text.replace(/\u00a0/g, (space, at: number) => (/^(?:\d\S|\S\d)$/.test(`${text[at - 1] ?? ' '}${text[at + 1] ?? ' '}`) ? space : ' '));

/** What an address in HTML shows. `address`: a better one. */
export type FindPicture = (address: string) => (Size & { data: Uint8Array; address?: string }) | undefined;
/** One that has the whole picture in it can be read here. */
export function inAddress(address: string): ReturnType<FindPicture> {
  const [, letters] = /^data:image\/[\w.+-]+;base64,([\s\S]+)$/i.exec(address) ?? [];
  if (!letters) return undefined;
  try {
    const data = Uint8Array.from(atob(letters.replace(/\s+/g, '')), (letter) => letter.charCodeAt(0));
    const size = measure(data);
    return size && { data, width: size.width, height: size.height };
  } catch {
    return undefined;
  }
}
/** What a tag in HTML says, by the name that it has there. */
export const attribute = (tag: string, name: string): string => {
  const [, , quoted, bare] = new RegExp(`\\s${name}\\s*=\\s*(?:(["'])(.*?)\\1|([^\\s"'>]+))`, 'i').exec(tag) ?? [];
  return (quoted ?? bare ?? '').replace(/&amp;/g, '&').replace(/&quot;/g, '"');
};
/** As it is to be, when somebody has said how wide: in dots, or as a share of the width of the lines. */
export function sizedTo({ width, height }: Size, said: string | null | undefined): Size {
  const [, amount, unit] = /^\s*([\d.]+)\s*(px|pt|%|cm|mm|in)?/.exec(said ?? '') ?? [];
  const wanted = Number(amount) * ({ pt: 1, '%': LINE / 100, cm: 28.35, mm: 2.835, in: 72 }[unit] ?? 0.75);
  return wanted >= 1 ? { width: wanted, height: (height * wanted) / width } : { width, height };
}

/** Reads what another program put on the clipboard. Only looks we have a name for are kept. */
export function fromHtml(html: string, picture: FindPicture = inAddress): Slice & { objects: DocMeta['objects'] } {
  const page = new DOMParser().parseFromString(html, 'text/html');
  const lines: { text: string; para: Para; spans: Span[] }[] = [];
  const objects: Record<string, DocObject> = {};
  let line: (typeof lines)[number] | undefined;
  type Context = {
    marks: { mark: Mark; value: string }[]; para: Para; list: ('bullet' | 'number')[];
    /** The item of a list that this is in, and how far in the rest of it stands when its first paragraph is there. */
    item?: { rest?: number };
    /** What the white space means: nothing much, what it looks like, or what it does in a program. */
    space: 'folded' | 'kept' | 'code';
    /** In a table, where a row is a line. */
    cell?: boolean;
    /** In something that is one paragraph. */
    one?: boolean;
  };

  const breakLine = () => (line = undefined);
  const begin = ({ para, item }: Context) => {
    if (para.list && item?.rest !== undefined) para = tidyPara({ ...para, list: undefined, level: item.rest });
    // The rest of an item stands as far in as its text does. After a heading there is nothing to stand under.
    else if (item) item.rest = para.list ? (para.level ?? 0) + 1 : 0;
    lines.push((line = { text: '', para, spans: [] }));
    return line;
  };
  /** A line break. Inside a paragraph it is soft, but two of them are how many pages begin a new one. */
  const endLine = (context: Context) => {
    if (context.cell) {
      if (line && /\S$/.test(line.text)) line.text += ' ';
      return;
    }
    if (context.space === 'code' && !line) begin(context);
    if (context.space === 'code' || !context.one || (line && BROKEN.test(line.text))) breakLine();
    else if (line) line.text += SOFT_BREAK;
  };
  const write = (text: string, context: Context) => {
    text = (context.space === 'code' ? text.replace(/\u00a0/g, ' ') : spaces(text)).replace(UNSEEN, '');
    if (context.space === 'folded') text = text.replace(/[\t\n\r ]+/g, ' ');
    if (!line) {
      if (context.space !== 'code') text = text.trimStart();
      if (!text) return;
      line = begin(context);
    } else if (context.space === 'folded' && /\s$/.test(line.text)) text = text.trimStart();
    if (!text) return;
    const from = line.text.length;
    line.text += text;
    for (const { mark, value } of context.marks) line.spans.push({ from, to: from + text.length, mark, value });
  };

  const visit = (node: Node, context: Context) => {
    if (node.nodeType === 3) {
      const parts = node.nodeValue!.split(context.space === 'folded' ? /[\u2028\u2029]/ : /\r\n?|[\n\u2028\u2029]/);
      parts.forEach((part, i) => {
        if (i && context.space === 'code') {
          breakLine();
          // An empty line is a part of a program. In a text it only stands between two paragraphs.
          if (part === '' && i < parts.length - 1) begin(context);
        } else if (i) endLine(context);
        write(part, context);
      });
      return;
    }
    if (node.nodeType !== 1 && node.nodeType !== 9 && node.nodeType !== 11) return;
    const el = node as HTMLElement;
    const tag = (el.tagName ?? '').toUpperCase();
    if (SKIP.has(tag)) return;
    if (tag === 'BR') return endLine(context);
    if (tag === 'IMG') {
      const [label, address] = [el.getAttribute('alt') ?? '', el.getAttribute('src') ?? ''];
      // On many pages they are pictures.
      if (/^\p{Extended_Pictographic}[^\p{L}\p{N}]*$/u.test(label)) return write(label, context);
      const said = /(?:^|;)\s*width:\s*([^;]+)/i.exec(el.getAttribute('style') ?? '')?.[1] ?? el.getAttribute('width');
      const found = context.cell ? undefined : picture(address);
      // One that is on the web can be mentioned, unless it is one of the small signs that belong to the page.
      if (!found && (context.cell || !/^https?:/i.test(address) || Number.parseInt(said ?? el.getAttribute('height') ?? '99') < 48)) return;
      const id = objectId();
      objects[id] = { kind: 'image', xml: '', data: found?.data, label, ...(!/^(?:data|blob|file|cid):/i.test(address) && { address }), ...(found && sizedTo(found, said)) };
      line ??= begin(context);
      line.spans.push({ from: line.text.length, to: line.text.length + 1, mark: 'object', value: id });
      line.text += OBJECT;
      return;
    }
    const style = el.style;
    // The browser does not know the words that only Word has.
    const css = el.getAttribute?.('style') ?? '';
    if (style?.display === 'none' || /mso-list:\s*ignore/i.test(css)) return;
    const next: Context = { ...context, marks: [...context.marks], list: context.list, one: context.one || isOne(el, tag) };
    const [, space] = /white-space(?:-collapse)?:\s*(pre|preserve|break-spaces|normal|nowrap|collapse)/i.exec(css) ?? [];
    if (space && context.space !== 'code') next.space = /^[pb]/i.test(space) ? 'kept' : 'folded';
    const put = (mark: Mark, value = '') => {
      next.marks = next.marks.filter((m) => m.mark !== mark);
      next.marks.push({ mark, value });
    };
    const drop = (mark: Mark) => (next.marks = next.marks.filter((m) => m.mark !== mark));

    // Google Docs wraps everything in <b style="font-weight:normal">.
    const weight = style?.fontWeight;
    if (/^(B|STRONG)$/.test(tag) && !/^(normal|[1-4]00)$/.test(weight ?? '')) put('bold');
    else if (/^(bold|bolder|[6-9]00)$/.test(weight ?? '')) put('bold');
    else if (weight === 'normal' || weight === '400') drop('bold');
    if (/^(I|EM|CITE)$/.test(tag) || style?.fontStyle === 'italic') put('italic');
    else if (style?.fontStyle === 'normal') drop('italic');
    const decoration = `${style?.textDecoration ?? ''} ${style?.textDecorationLine ?? ''}`;
    if (/^(U|INS)$/.test(tag) || /underline/.test(decoration)) put('underline');
    if (/^(S|DEL|STRIKE)$/.test(tag) || /line-through/.test(decoration)) put('strike');
    const sign = /^(?:SUP|A)$/.test(tag) && REFERENCE.test(el.textContent ?? '') ? el.textContent! : '';
    const leads = !!sign && [el, ...el.querySelectorAll('a')].some((each) => /#/.test(each.getAttribute('href') ?? ''));
    if ((tag === 'SUP' && !(leads && /\[/.test(sign))) || style?.verticalAlign === 'super') put('sup');
    if (tag === 'SUB' || style?.verticalAlign === 'sub') put('sub');
    if (tag === 'MARK') put('highlight');
    if (/^(CODE|KBD|SAMP|TT)$/.test(tag) && context.space !== 'code') put('code');
    if (tag === 'A') {
      const href = el.getAttribute('href') ?? '';
      // What a number leads to stayed behind on the page.
      if (/^(https?|mailto):/i.test(href) && !(leads && (el.closest('sup') || el.querySelector('sup')))) put('link', href);
      drop('underline');
    }

    const block = BLOCK.has(tag) && !context.cell;
    if (context.cell && BLOCK.has(tag) && line && /\S$/.test(line.text)) line.text += ' ';
    if (block) {
      breakLine();
      let para: { -readonly [K in keyof Para]: Para[K] } = { ...context.para };
      const heading = /^H([1-6])$/.exec(tag);
      if (heading) {
        para = { style: `h${heading[1]}` as ParaStyle, align: para.align };
        drop('bold');
      }
      if (tag === 'BLOCKQUOTE') para.style = 'quote';
      if (tag === 'P') para.style = WORDS[el.className] ?? para.style;
      if (tag === 'PRE') {
        para.style = 'code';
        next.space = 'code';
      }
      if (tag === 'UL' || tag === 'OL') next.list = [...context.list, tag === 'UL' ? 'bullet' : 'number'];
      if (tag === 'LI') next.item = {};
      if (tag === 'LI' && next.list.length) para = { style: 'body', list: next.list[next.list.length - 1], level: next.list.length - 1 };
      // In Word an item is a paragraph like the others, with a sign that is drawn in front of it.
      const [, level] = /mso-list:\s*l\d+\s+level(\d)/i.exec(css) ?? [];
      if (level && !heading) {
        const drawn = [...el.querySelectorAll('[style]')].find((each) => /mso-list:\s*ignore/i.test(each.getAttribute('style')!))?.textContent ?? '';
        para = { style: 'body', list: /^\s*\(?(?:\d+|[a-z]|[ivxlc]+)[.)]/i.test(drawn) ? 'number' : 'bullet', level: Number(level) - 1 };
        next.item = {};
      }
      // The same word on a table is about where the table is.
      const align = (/\btext-align:\s*(?:-\w+-)?(\w+)/i.exec(css)?.[1] ?? (tag === 'CENTER' ? 'center' : tag === 'TABLE' ? '' : (el.getAttribute('align') ?? ''))).toLowerCase();
      if (/^(?:center|right|justify)$/.test(align)) para.align = align as Align;
      else if (/^(?:left|start)$/.test(align)) para.align = undefined;
      next.para = tidyPara(para);
    }
    if (tag === 'TD' || tag === 'TH') {
      // Where there is a table in it, this one is only there to put things in their places.
      next.cell = !el.querySelector('table');
      if (next.cell && (el as HTMLTableCellElement).cellIndex > 0) {
        line ??= begin(context);
        line.text = line.text.replace(/ ?$/, '\t');
      }
    }
    for (const child of [...el.childNodes]) visit(child, next);
    if (block) breakLine();
  };
  visit(page.body, { marks: [], para: BODY, space: 'folded', list: [] });

  const spans: Span[] = [];
  let offset = 0;
  const texts = lines.map(({ text, spans: own }) => {
    const trimmed = text.replace(new RegExp(`[ ${SOFT_BREAK}]+$`), '');
    for (const s of own) if (s.from < trimmed.length) spans.push({ ...s, from: s.from + offset, to: Math.min(s.to, trimmed.length) + offset });
    offset += trimmed.length + 1;
    return trimmed;
  });
  return { text: texts.join('\n'), lines: lines.length ? lines.map((l) => l.para) : [BODY], spans: tidySpans(spans), objects };
}
