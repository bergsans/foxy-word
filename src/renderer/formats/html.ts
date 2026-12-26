// Formatted text as HTML: for the clipboard, and for making PDFs.
import type { DocMeta, NoteText } from '../../shared/document';
import { BODY, OBJECT, PAGE_BREAK, SOFT_BREAK, tidyPara, tidySpans, type Align, type Mark, type Para, type ParaStyle, type Slice, type Span } from '../../shared/rich';
import { noteNumbers, noteOf } from './notes';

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
      if (it?.kind === 'image' && it.src) return `<img src="${it.src}"${it.width ? ` style="width:${it.width}pt"` : ''} alt="${escape(it.label ?? '')}">`;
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
      out.push(`<li>${body}`);
      return;
    }
    closeTo(0);
    const tag = BLOCKS[para.style];
    const styles = [para.align && para.align !== 'left' ? `text-align:${para.align}` : '', para.level ? `margin-left:${para.level * 1.27}cm` : ''].filter(Boolean);
    const name = [para.style === 'title' || para.style === 'subtitle' ? para.style : '', paragraph?.(index) ?? ''].filter(Boolean).join(' ');
    out.push(`<${tag}${name ? ` class="${name}"` : ''}${styles.length ? ` style="${styles.join(';')}"` : ''}>${body || '<br>'}</${tag}>`);
  });
  closeTo(0);
  return out;
}

// ---------------------------------------------------------------- reading

const SKIP = new Set(['SCRIPT', 'STYLE', 'HEAD', 'META', 'TITLE', 'TEMPLATE', 'NOSCRIPT', 'SVG', 'IFRAME', 'OBJECT']);
const BLOCK = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'BLOCKQUOTE', 'PRE', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'UL', 'OL', 'TABLE', 'TR', 'FIGURE', 'FIGCAPTION', 'DL', 'DT', 'DD', 'HR']);

/** Reads what another program put on the clipboard. Only looks we have a name for are kept. */
export function fromHtml(html: string): Slice {
  const page = new DOMParser().parseFromString(html, 'text/html');
  const lines: { text: string; para: Para; spans: Span[] }[] = [];
  let line: (typeof lines)[number] | undefined;
  type Context = { marks: { mark: Mark; value: string }[]; para: Para; pre: boolean; list: ('bullet' | 'number')[] };

  const breakLine = () => (line = undefined);
  const write = (text: string, context: Context) => {
    if (!context.pre) text = text.replace(/[\t\n\r ]+/g, ' ');
    if (!line) {
      if (!context.pre) text = text.trimStart();
      if (!text) return;
      lines.push((line = { text: '', para: context.para, spans: [] }));
    } else if (!context.pre && /\s$/.test(line.text)) text = text.trimStart();
    if (!text) return;
    const from = line.text.length;
    line.text += text;
    for (const { mark, value } of context.marks) line.spans.push({ from, to: from + text.length, mark, value });
  };

  const visit = (node: Node, context: Context) => {
    if (node.nodeType === 3) {
      const parts = context.pre ? node.nodeValue!.split('\n') : [node.nodeValue!];
      parts.forEach((part, i) => {
        if (i) {
          breakLine();
          if (part === '' && i < parts.length - 1) lines.push((line = { text: '', para: context.para, spans: [] }));
        }
        write(part, context);
      });
      return;
    }
    if (node.nodeType !== 1 && node.nodeType !== 9 && node.nodeType !== 11) return;
    const el = node as HTMLElement;
    const tag = (el.tagName ?? '').toUpperCase();
    if (SKIP.has(tag)) return;
    if (tag === 'BR') {
      if (line) line.text += SOFT_BREAK;
      return;
    }
    const style = el.style;
    if (style?.display === 'none') return;
    const next: Context = { ...context, marks: [...context.marks], list: context.list };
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
    if (tag === 'SUP' || style?.verticalAlign === 'super') put('sup');
    if (tag === 'SUB' || style?.verticalAlign === 'sub') put('sub');
    if (tag === 'MARK') put('highlight');
    if (/^(CODE|KBD|SAMP|TT)$/.test(tag) && !context.pre) put('code');
    if (tag === 'A') {
      const href = el.getAttribute('href') ?? '';
      if (/^(https?|mailto):/i.test(href)) put('link', href);
      drop('underline');
    }

    const block = BLOCK.has(tag);
    if (block) {
      breakLine();
      let para: { -readonly [K in keyof Para]: Para[K] } = { ...context.para };
      const heading = /^H([1-6])$/.exec(tag);
      if (heading) {
        para = { style: `h${heading[1]}` as ParaStyle };
        drop('bold');
      }
      if (tag === 'BLOCKQUOTE') para.style = 'quote';
      if (tag === 'PRE') {
        para.style = 'code';
        next.pre = true;
      }
      if (tag === 'UL' || tag === 'OL') next.list = [...context.list, tag === 'UL' ? 'bullet' : 'number'];
      if (tag === 'LI' && next.list.length) para = { style: 'body', list: next.list[next.list.length - 1], level: next.list.length - 1 };
      const align = style?.textAlign as Align | '' | undefined;
      if (align && ['center', 'right', 'justify'].includes(align)) para.align = align;
      next.para = tidyPara(para);
    }
    if (tag === 'TD' || tag === 'TH') {
      if (line && line.text && !line.text.endsWith('\t')) line.text += '\t';
    }
    for (const child of [...el.childNodes]) visit(child, next);
    if (block) breakLine();
  };
  visit(page.body, { marks: [], para: BODY, pre: false, list: [] });

  const spans: Span[] = [];
  let offset = 0;
  const texts = lines.map(({ text, spans: own }) => {
    const trimmed = text.replace(new RegExp(`[ ${SOFT_BREAK}]+$`), '');
    for (const s of own) if (s.from < trimmed.length) spans.push({ ...s, from: s.from + offset, to: Math.min(s.to, trimmed.length) + offset });
    offset += trimmed.length + 1;
    return trimmed.replaceAll(OBJECT, '');
  });
  return { text: texts.join('\n'), lines: lines.length ? lines.map((l) => l.para) : [BODY], spans: tidySpans(spans) };
}
