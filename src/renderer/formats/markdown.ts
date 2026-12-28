// Markdown to and from formatted text, for saving a document in the other format.
import { markdownLanguage } from '@codemirror/lang-markdown';
import type { SyntaxNode } from '@lezer/common';
import type { MarkdownConfig, MarkdownParser } from '@lezer/markdown';
import { t } from '../../shared/i18n';
import type { DocMeta, DocObject, NoteText, RichDocument } from '../../shared/document';
import { BLOCK, BODY, nextPara, OBJECT, PAGE_BREAK, parted, SOFT_BREAK, tidyPara, tidySpans, without, type Align, type Mark, type Para, type ParaStyle, type Span } from '../../shared/rich';
import { footnotes, frontmatter } from '../editor/markdown';
import { alignedAt, alignedIn, alignTag } from './aligned';
import { objectId } from './docx-read';
import { formulaAt } from './formula';
import { attribute, fromHtml, inAddress, runs, sizedTo, type FindPicture } from './html';
import { newNote, noteNumbers, noteOf } from './notes';
import { fitting, lineWidth, measure, pictureData } from './pictures';
import { encode } from './xml';

// ---------------------------------------------------------------- Markdown → formatted text

/** A formula stands as it is written in LaTeX, and nothing in it means anything else. */
const formulas: MarkdownConfig = {
  defineNodes: ['Formula'],
  parseInline: [{
    name: 'Formula', before: 'Escape',
    parse(cx, next, pos) {
      const found = next === 36 && formulaAt(cx.text, pos - cx.offset);
      return found ? cx.addElement(cx.elt('Formula', pos, pos + found.length)) : -1;
    },
  }],
};
const parser = (markdownLanguage.parser as MarkdownParser).configure([frontmatter, footnotes, formulas]);
const INLINE: Record<string, Mark> = { Emphasis: 'italic', StrongEmphasis: 'bold', Strikethrough: 'strike', Superscript: 'sup', Subscript: 'sub' };
const TAGS: Record<string, Mark> = { u: 'underline', ins: 'underline', mark: 'highlight', sup: 'sup', sub: 'sub', b: 'bold', strong: 'bold', i: 'italic', em: 'italic', s: 'strike', del: 'strike', code: 'code' };
/** What stands for a scene break in a printed book. */
const SCENE_BREAK = '* * *';

function entity(source: string): string {
  return new DOMParser().parseFromString(source, 'text/html').body.textContent ?? source;
}

/** `picture` finds what the text only says where it is. Without it, those places become links. */
export function fromMarkdown(source: string, meta: DocMeta, picture?: FindPicture): RichDocument {
  const tree = parser.parse(source);
  let text = '';
  let lines: Para[] = [];
  let spans: Span[] = [];
  let objects: Record<string, DocObject> = { ...meta.objects };
  let opened: { mark: Mark; from: number }[] = [];
  const slice = (node: { from: number; to: number }) => source.slice(node.from, node.to);
  const nameOf = (definition: SyntaxNode) => slice(definition.getChild('NoteLabel')!).slice(2, -2);
  const nodes = (node: SyntaxNode): SyntaxNode[] => {
    const out: SyntaxNode[] = [];
    for (let child = node.firstChild; child; child = child.nextSibling) out.push(child);
    return out;
  };

  const references = new Map<string, string>();
  /** What the notes say, by their names. */
  const notes = new Map<string, SyntaxNode>();
  const wanted = new Set<string>();
  let inNote = false;
  let inCell = false;
  const find: FindPicture = (address) => picture?.(address) ?? inAddress(address);
  tree.iterate({
    enter(node) {
      if (node.name === 'NoteReference') wanted.add(slice(node).slice(2, -1));
      if (node.name === 'NoteDefinition' && !notes.has(nameOf(node.node))) notes.set(nameOf(node.node), node.node);
      if (node.name !== 'LinkReference') return;
      const label = node.node.getChild('LinkLabel');
      const url = node.node.getChild('URL');
      if (label && url) references.set(slice(label).slice(1, -1).toLowerCase(), slice(url));
    },
  });

  /** What a note says is a text of its own. */
  const noteIn = (definition: SyntaxNode): NoteText => {
    const outer = { text, lines, spans, objects, opened };
    [text, lines, spans, objects, opened, inNote] = ['', [], [], {}, [], true];
    for (const child of nodes(definition)) if (child.name !== 'NoteLabel') block(child, 'body');
    if (!lines.length) lines.push(BODY);
    const said = { text, lines, spans: tidySpans(spans), objects };
    ({ text, lines, spans, objects, opened } = outer);
    inNote = false;
    return said;
  };

  const aligned = alignedIn(source);
  /** How everything stands that is written now. */
  let align: Align | undefined;
  const start = (para: Parameters<typeof tidyPara>[0]) => {
    if (lines.length) text += '\n';
    lines.push(tidyPara(align && align !== 'left' ? { align, ...para } : para));
  };
  const span = (mark: Mark, from: number, value = '') => {
    if (text.length > from) spans.push({ from, to: text.length, mark, value });
  };

  /** A picture where one is said to be. Otherwise it is a link to it. */
  const show = (address: string, label: string, width?: string) => {
    const from = text.length;
    const found = inNote || inCell ? undefined : find(address);
    if (!found) {
      text += label || t('word.picture');
      return span('link', from, address);
    }
    const id = objectId();
    objects[id] = { kind: 'image', xml: '', data: found.data, label, address, ...fitting(sizedTo(found, width), lineWidth(meta)) };
    text += OBJECT;
    span('object', from, id);
  };

  /** Writes what lies between two positions, with the nodes inside it understood. */
  const inline = (parent: SyntaxNode, from: number, to: number) => {
    let pos = from;
    const raw = (end: number) => {
      // Line ends inside a paragraph are only there for whoever reads the file.
      if (end > pos) text += source.slice(pos, end).replace(/[ \t]*\n[ \t]*/g, ' ');
      pos = Math.max(pos, end);
    };
    for (const node of nodes(parent)) {
      if (node.from < from || node.to > to) continue;
      raw(node.from);
      const began = text.length;
      const { name } = node;
      const mark = INLINE[name];
      if (mark) {
        inline(node, node.firstChild!.to, node.lastChild!.from);
        span(mark, began);
      } else if (name === 'InlineCode') {
        const inside = source.slice(node.firstChild!.to, node.lastChild!.from).replace(/\n/g, ' ');
        text += /^ .*[^ ].* $/.test(inside) ? inside.slice(1, -1) : inside;
        span('code', began);
      } else if (name === 'Link' || name === 'Image') {
        const marks = node.getChildren('LinkMark');
        const url = node.getChild('URL');
        const label = node.getChild('LinkLabel');
        const close = marks.find((m) => slice(m) === ']') ?? marks[1];
        const words = source.slice(marks[0].to, close?.from ?? node.to);
        const address = url ? slice(url).replace(/^<|>$/g, '') : references.get(((label && slice(label).slice(1, -1)) || words).toLowerCase());
        if (address === undefined) raw(node.to);
        else if (name === 'Image') show(address, words.replace(/\\([!-/:-@[-`{-~])/g, '$1').replace(/\s+/g, ' '));
        else {
          inline(node, marks[0].to, close.from);
          if (text.length === began) text += address;
          span('link', began, address);
        }
      } else if (name === 'Autolink' || name === 'URL') {
        const url = name === 'URL' ? node : node.getChild('URL')!;
        text += slice(url);
        span('link', began, slice(url));
      } else if (name === 'NoteReference' && !inNote && notes.has(slice(node).slice(2, -1))) {
        const id = objectId();
        objects[id] = newNote(noteIn(notes.get(slice(node).slice(2, -1))!));
        text += OBJECT;
        span('object', began, id);
      } else if (name === 'Formula') text += slice(node).replace(/\s*\n\s*/g, ' ');
      else if (name === 'Escape') text += source[node.from + 1];
      else if (name === 'Entity') text += entity(slice(node));
      else if (name === 'HardBreak') text += SOFT_BREAK;
      else if (name === 'QuoteMark') {
        // The > in front of the second line of a quote.
        text = text.replace(/[ \t]+$/, ' ');
        if (source[node.to] === ' ') pos = node.to + 1;
      } else if (name === 'HTMLTag') {
        const [, closing, tag] = /^<(\/?)([a-z0-9]+)/i.exec(slice(node)) ?? [];
        const known = TAGS[tag?.toLowerCase()];
        if (tag?.toLowerCase() === 'br') text += SOFT_BREAK;
        else if (tag?.toLowerCase() === 'img') show(attribute(slice(node), 'src'), attribute(slice(node), 'alt'), attribute(slice(node), 'width'));
        else if (known && !closing) opened.push({ mark: known, from: text.length });
        else if (known) {
          const index = opened.findLastIndex((o) => o.mark === known);
          if (index >= 0) span(known, opened.splice(index, 1)[0].from);
        } else text += slice(node);
      } else if (!/Mark$|^Comment$|^TaskMarker$/.test(name)) text += slice(node);
      pos = Math.max(pos, node.to);
      if (name === 'HardBreak') while (/[ \t]/.test(source[pos] ?? '')) pos++;
    }
    raw(to);
  };

  const block = (node: SyntaxNode, style: ParaStyle, list?: { kind: 'bullet' | 'number'; level: number }, first = false) => {
    const { name } = node;
    const heading = /^(ATX|Setext)Heading(\d)$/.exec(name);
    if (heading) {
      const marks = node.getChildren('HeaderMark');
      const from = heading[1] === 'ATX' ? marks[0].to : node.from;
      const to = heading[1] === 'Setext' ? marks[0].from : marks.length > 1 ? marks[1].from : node.to;
      start({ style: `h${heading[2]}` as ParaStyle });
      const at = text.length;
      inline(node, from + (/^\s*/.exec(source.slice(from, to))![0].length), to);
      text = text.slice(0, at) + text.slice(at).trimEnd();
      return;
    }
    if (name === 'Paragraph' || name === 'Task') {
      if (list && first) start({ style: style === 'quote' ? 'quote' : 'body', list: list.kind, level: list.level });
      else start({ style, level: list ? list.level + 1 : undefined });
      let { from } = node;
      const task = node.getChild('TaskMarker');
      if (task) {
        text += /x/i.test(slice(task)) ? '☑ ' : '☐ ';
        from = task.to + 1;
      }
      const began = text.length;
      inline(node, from, node.to);
      // Pictures by themselves do not begin further in, as the first line of a paragraph would.
      if (!task && !lines[lines.length - 1].list && new RegExp(`^[${OBJECT} ]+$`).test(text.slice(began)) && spans.some((each) => each.from >= began && objects[each.value]?.kind === 'image')) lines.push(tidyPara({ ...lines.pop()!, first: false }));
      return;
    }
    if (name === 'BulletList' || name === 'OrderedList') {
      const kind = name === 'BulletList' ? 'bullet' : 'number';
      const level = list ? list.level + 1 : 0;
      for (const item of node.getChildren('ListItem')) {
        const inside = nodes(item).filter((n) => n.name !== 'ListMark');
        if (!inside.length) start({ style: 'body', list: kind, level });
        inside.forEach((child, i) => block(child, style, { kind, level }, i === 0));
      }
      return;
    }
    if (name === 'Blockquote') {
      for (const child of nodes(node)) if (child.name !== 'QuoteMark') block(child, 'quote', list);
      return;
    }
    if (name === 'FencedCode' || name === 'CodeBlock') {
      const code = node.getChildren('CodeText').map(slice).join('');
      for (const line of code.split('\n')) {
        start({ style: 'code' });
        text += line;
      }
      return;
    }
    if (name === 'HorizontalRule') {
      start({ style: 'body', align: 'center' });
      text += SCENE_BREAK;
      return;
    }
    if (name === 'Table') {
      const rows = [node.getChild('TableHeader'), ...node.getChildren('TableRow')].filter((row) => row !== null).map((row) => {
        // Empty cells have no node of their own, so they are counted from the bars.
        const cells: string[] = [];
        let open = !/^\s*\|/.test(slice(row));
        if (open) cells.push('');
        for (const part of nodes(row)) {
          if (part.name === 'TableDelimiter') {
            open = part.to < row.to;
            if (open) cells.push('');
          } else if (part.name === 'TableCell') cells[cells.length - 1] = cellText(part);
        }
        return cells;
      });
      const id = objectId();
      objects[id] = { kind: 'table', block: true, label: t('word.tableName'), rows, xml: tableXml(rows) };
      start(BLOCK);
      text += OBJECT;
      spans.push({ from: text.length - 1, to: text.length, mark: 'object', value: id });
      return;
    }
    if (name === 'Frontmatter') {
      const title = /^title:\s*(["']?)(.+?)\1\s*$/m.exec(slice(node))?.[2];
      if (title) {
        start({ style: 'title' });
        text += title;
      }
      return;
    }
    // One that nothing in the text leads to stays where it is, as it is written.
    if (name === 'NoteDefinition' && wanted.has(nameOf(node)) && notes.get(nameOf(node))?.from === node.from) return;
    if (/^(LinkReference|CommentBlock|ProcessingInstructionBlock)$/.test(name)) return;
    if (name === 'HTMLBlock' && (/<img\b/i.test(slice(node)) || aligned.some(({ open, close }) => open.from >= node.from && close.to <= node.to))) {
      // Everything is HTML until the next empty line.
      const told = fromHtml(slice(node), find);
      const across = lineWidth(meta);
      for (const [id, object] of Object.entries(told.objects)) if (object.data) objects[id] = { ...object, ...fitting({ width: object.width!, height: object.height! }, across) };
      const { text: words, lines: paras, spans: marks } = without(told, (id) => !objects[id]);
      words.split('\n').forEach((line, i) => {
        start(line === OBJECT ? { ...paras[i], first: false } : paras[i]);
        text += line;
      });
      const at = text.length - words.length;
      spans.push(...marks.map((each) => ({ ...each, from: each.from + at, to: each.to + at })));
      return;
    }
    let at = node.from;
    for (const line of slice(node).split('\n')) {
      const from = at;
      at += line.length + 1;
      if (aligned.some(({ open, close }) => open.from === from || close.from === from)) continue;
      start({ style });
      text += line;
    }
  };

  /** What a table cell says, without its formatting. */
  const cellText = (cell: SyntaxNode): string => {
    const [keptText, keptSpans] = [text, spans.length];
    text = '';
    inCell = true;
    inline(cell, cell.from, cell.to);
    inCell = false;
    const said = text.replaceAll(SOFT_BREAK, ' ').trim();
    text = keptText;
    spans.length = keptSpans;
    return said;
  };

  for (const node of nodes(tree.topNode)) {
    align = alignedAt(aligned, node.from, node.to)?.align;
    block(node, 'body');
  }
  if (!lines.length) lines.push(BODY);
  return { ...parted(text, lines, afterGap), spans: tidySpans(spans), meta: { ...meta, objects } };
}

function tableXml(rows: string[][]): string {
  const columns = Math.max(1, ...rows.map((row) => row.length));
  const width = Math.floor(9026 / columns);
  const edge = (side: string) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="A39A4A"/>`;
  const cell = (text: string, bold: boolean) =>
    `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/></w:tcPr><w:p><w:r>${bold ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${encode(text)}</w:t></w:r></w:p></w:tc>`;
  return `<w:tbl><w:tblPr><w:tblW w:w="${width * columns}" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(edge).join('')}</w:tblBorders></w:tblPr>` +
    `<w:tblGrid>${`<w:gridCol w:w="${width}"/>`.repeat(columns)}</w:tblGrid>` +
    `${rows.map((row, i) => `<w:tr>${Array.from({ length: columns }, (_, c) => cell(row[c] ?? '', i === 0)).join('')}</w:tr>`).join('')}</w:tbl>`;
}

/** There are no empty rows in a paragraph in Markdown. In a list, what comes after one stands as far in as the item. */
const afterGap = (para: Para): Para | undefined => (para.style === 'code' ? undefined : para.list ? { style: 'body', level: (para.level ?? 0) + 1 } : nextPara(para));

// ---------------------------------------------------------------- formatted text → Markdown

/** From the outside in. A link has its formatting inside itself. */
const SIGNS: [Mark, (value: string) => string, (value: string) => string][] = [
  ['link', () => '[', (url) => `](${/[\s()]/.test(url) ? `<${url}>` : url})`],
  ['bold', () => '**', () => '**'],
  ['italic', () => '*', () => '*'],
  ['strike', () => '~~', () => '~~'],
  ['underline', () => '<u>', () => '</u>'],
  ['highlight', () => '<mark>', () => '</mark>'],
  ['sup', () => '<sup>', () => '</sup>'],
  ['sub', () => '<sub>', () => '</sub>'],
];

/** Puts a backslash before signs that would otherwise mean something. */
export function escapeMarkdown(text: string, atStart: boolean): string {
  let out = text
    .replace(/\\(?=[!-/:-@[-`{-~])/g, '\\\\')
    .replace(/`/g, '\\`')
    .replace(/(?<![\s])\*|\*(?![\s])/g, '\\*')
    .replace(/(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])/gu, '\\_')
    .replace(/~(?=\S)|(?<=\S)~/g, '\\~')
    .replace(/\^(?=[^\s^]+\^)/g, '\\^')
    .replace(/\[(?=[^\]]*\]\(|\^[^\]\s]+\])/g, '\\[')
    .replace(/<(?=[a-z/!?])/gi, '\\<')
    .replace(/&(?=#?\w+;)/g, '\\&');
  if (atStart) out = out.replace(/^(\s*)(?=(?:#{1,6}|[-+*])(?:\s|$)|>|-{3,}|={3,}|~{3,})/, '$1\\').replace(/^(\s*\d+)([.)])(?=\s|$)/, '$1\\$2');
  return out;
}

export interface Exported {
  text: string;
  /** What Markdown has no way of saying, in words for the reader. */
  lost: string[];
}

/** `picture` says where a picture can be found, seen from the new file. */
export function toMarkdown(document: RichDocument, picture: (object: DocObject, id: string) => string | undefined = ({ address }) => address): Exported {
  const { meta } = document;
  const { text, lines } = parted(document.text, document.lines, afterGap);
  const lost = new Set<string>();
  const notes = new Map<string, string>();
  const noteNames = noteNumbers(document.spans, meta.objects);
  const out: string[] = [];
  /** How far in the text of each open list level starts. */
  const depths: number[] = [];
  const numbers: number[] = [];
  let pos = 0;
  let previous: 'list' | 'quote' | 'code' | 'other' | undefined;

  const across = lineWidth(meta);
  /** How wide a picture is, when somebody has given it another size than it comes with. */
  const sized = (object: DocObject): string | undefined => {
    const data = object.width ? pictureData(meta, object) : undefined;
    const own = data && measure(data);
    if (!own) return undefined;
    const { width } = fitting(own, across);
    if (Math.abs(object.width! - width) < width * 0.03) return undefined;
    return object.width! < 48 ? String(Math.round(object.width! / 0.75)) : `${Math.round((object.width! / across) * 100)}%`;
  };
  const objectText = (id: string): string => {
    const object = meta.objects[id];
    if (!object) return '';
    if (object.kind === 'image') {
      const src = picture(object, id);
      const label = object.label ?? t('word.picture');
      if (!src) {
        lost.add(t('say.lostPictures'));
        return object.label ?? '';
      }
      // Markdown has no words for how large it is, but HTML has.
      const width = sized(object);
      return width ? `<img src="${encode(src.replace(/ /g, '%20'))}" alt="${encode(label)}" width="${width}">` : `![${label.replace(/[[\]\\]/g, '\\$&')}](${/[\s()]/.test(src) ? `<${src}>` : src})`;
    }
    if (object.kind === 'note') {
      const name = noteNames.get(id)!;
      const { objects, ...note } = noteOf(meta, object);
      const said = toMarkdown({ ...note, lines: note.lines.map((para) => ({ ...para, align: undefined })), meta: { ...meta, objects } }, picture);
      said.lost.forEach((what) => lost.add(what));
      // The rest of its paragraphs stand further in.
      notes.set(name, said.text.trim().replace(/\n(?=[^\n])/g, '\n    '));
      return `[^${name}]`;
    }
    return object.kind === 'break' ? '' : escapeMarkdown(object.label ?? '', false);
  };

  const inlineText = (from: number, to: number, indent: string): string => {
    let line = '';
    let space = '';
    const open: { mark: Mark; value: string }[] = [];
    const pieces = runs(document, from, to);
    const close = (depth: number) => {
      while (open.length > depth) {
        const { mark, value } = open.pop()!;
        line += SIGNS.find(([m]) => m === mark)![2](value);
      }
    };
    pieces.forEach(({ text: said, marks }, index) => {
      const object = marks.find((m) => m.mark === 'object');
      const code = marks.some((m) => m.mark === 'code') && !object;
      if (marks.some((m) => /^(font|size|color)$/.test(m.mark))) lost.add(t('say.lostLooks'));
      if (said.includes(PAGE_BREAK)) lost.add(t('say.lostPageBreaks'));
      const words = said.replaceAll(PAGE_BREAK, '').replace(/\t/g, ' ');
      const core = words.trim();
      if (!core) {
        space += words;
        return;
      }
      const wanted = SIGNS.filter(([mark]) => marks.some((m) => m.mark === mark)).map(([mark]) => ({ mark, value: marks.find((m) => m.mark === mark)!.value }));
      const same = (a: { mark: Mark; value: string }, b: { mark: Mark; value: string }) => a.mark === b.mark && a.value === b.value;
      const keep = open.findIndex((o) => !wanted.some((w) => same(w, o)));
      if (keep >= 0) close(keep);
      line += space + words.slice(0, words.length - words.trimStart().length);
      // What lasts the longest is opened first, so that the marks nest.
      const lasts = (w: { mark: Mark; value: string }) => {
        let n = index;
        while (n < pieces.length && pieces[n].marks.some((m) => same(m, w))) n++;
        return w.mark === 'link' ? Infinity : n;
      };
      for (const w of wanted.filter((it) => !open.some((o) => same(o, it))).sort((a, b) => lasts(b) - lasts(a))) {
        line += SIGNS.find(([m]) => m === w.mark)![1](w.value);
        open.push(w);
      }
      if (object) line += objectText(object.value);
      else if (code) {
        const fence = '`'.repeat(Math.max(0, ...[...core.matchAll(/`+/g)].map((m) => m[0].length)) + 1);
        line += fence.length > 1 ? `${fence} ${core} ${fence}` : `\`${core}\``;
      } else line += escapeMarkdown(core, !line.trim());
      space = words.slice(words.trimEnd().length);
    });
    close(0);
    return line.replaceAll(SOFT_BREAK, `\\\n${indent}`);
  };

  /** How this paragraph stands, and the ones before it. Those that stand the same way share their tags. */
  let align: Align | undefined;
  let open: Align | undefined;
  const turn = (next: Align | undefined) => {
    if (next === open) return;
    if (open) out.push('\n\n</div>');
    if (next) out.push(`${out.length ? '\n\n' : ''}${alignTag(next)}`);
    if (next || open) previous = 'other';
    open = next;
  };
  const add = (kind: NonNullable<typeof previous>, content: string, tight = false) => {
    turn(align);
    if (previous) out.push(tight && previous === kind ? '\n' : previous === 'quote' && kind === 'quote' ? '\n>\n' : '\n\n');
    out.push(content);
    previous = kind;
  };

  const all = text.split('\n');
  for (let i = 0; i < all.length; i++) {
    const para = lines[i];
    const [from, to] = [pos, pos + all[i].length];
    pos = to + 1;
    align = (para.align === 'center' || para.align === 'right') && all[i].trim() !== SCENE_BREAK ? para.align : undefined;
    if (para.align === 'justify') lost.add(t('say.lostAlignment'));

    if (para.style === 'code') {
      const code = [all[i]];
      while (lines[i + 1]?.style === 'code') {
        code.push(all[++i]);
        pos += all[i].length + 1;
      }
      const fence = code.some((line) => line.includes('```')) ? '~~~~' : '```';
      add('code', `${fence}\n${code.join('\n').replaceAll(SOFT_BREAK, '\n')}\n${fence}`);
      continue;
    }
    if (para.style === 'block') {
      const object = meta.objects[document.spans.find((s) => s.mark === 'object' && s.from === from)?.value ?? ''];
      if (object?.rows?.length) add('other', tableText(object.rows));
      else if (object) {
        lost.add(t('say.lostObjects'));
        if (object.label) add('other', escapeMarkdown(object.label, true));
      }
      continue;
    }
    if (!all[i].trim() && !para.list) continue;
    if (/^\s*(\*\s*){3}$/.test(all[i])) {
      add('other', '---');
      continue;
    }
    if (para.list) {
      const level = Math.min(para.level ?? 0, depths.length);
      depths.length = level;
      numbers.length = level + 1;
      numbers[level] = (numbers[level] ?? 0) + 1;
      const mark = para.list === 'bullet' ? '- ' : `${numbers[level]}. `;
      const indent = ' '.repeat(depths[level - 1] ?? 0);
      depths.push(indent.length + mark.length);
      const inside = inlineText(from, to, ' '.repeat(indent.length + mark.length));
      add('list', `${indent}${mark}${inside.replace(/^☐ /, '[ ] ').replace(/^☑ /, '[x] ')}`, true);
      continue;
    }
    // A paragraph that stands as far in as the text of the item above it belongs to that item.
    if (para.level && para.level <= depths.length && (previous === 'list' || out.at(-1)?.startsWith(' ')) && para.style === 'body') {
      const indent = ' '.repeat(depths[para.level - 1]);
      add('list', indent + inlineText(from, to, indent));
      continue;
    }
    depths.length = numbers.length = 0;
    const heading = { title: 1, subtitle: 2, h1: 1, h2: 2, h3: 3, h4: 4, h5: 5, h6: 6 }[para.style as string];
    if (heading) add('other', `${'#'.repeat(heading)} ${inlineText(from, to, '').replace(/\\\n/g, ' ')}`);
    else if (para.style === 'quote') add('quote', `> ${inlineText(from, to, '> ')}`);
    else add('other', inlineText(from, to, ''));
  }
  align = undefined;
  for (const [name, said] of notes) add('other', `[^${name}]: ${said}`);
  turn(undefined);
  return { text: out.length ? `${out.join('')}\n` : '', lost: [...lost] };
}

function tableText(rows: string[][]): string {
  const columns = Math.max(...rows.map((row) => row.length));
  const line = (row: string[]) => `| ${Array.from({ length: columns }, (_, i) => (row[i] ?? '').replace(/\|/g, '\\|').replace(/\s*\n\s*/g, '<br>')).join(' | ')} |`;
  return [line(rows[0]), `| ${new Array(columns).fill('---').join(' | ')} |`, ...rows.slice(1).map(line)].join('\n');
}
