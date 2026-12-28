// Markdown in the editor. The file is always the plain text you see on the current
// line. Everywhere else the markup is put away, so that the page reads like a page.
import { insertNewlineContinueMarkup, markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { HighlightStyle, syntaxHighlighting, syntaxTree } from '@codemirror/language';
import { Compartment, Facet, RangeSet, StateEffect, type EditorState, type Extension, type Range, type Text } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import type { SyntaxNode, SyntaxNodeRef } from '@lezer/common';
import { tags as t } from '@lezer/highlight';
import type { MarkdownConfig } from '@lezer/markdown';
import { markdownAligned } from '../formats/aligned';
import { attribute, sizedTo, type FindPicture } from '../formats/html';
import { LINE } from '../formats/pictures';
import type { BlockStyle, Formatter, InlineStyle } from './format';
import type { TextRange } from './richtext';
import { pictureDom, widthOf } from './shown';

/** The settings block that many tools put between `---` lines at the top of a file. */
export const frontmatter: MarkdownConfig = {
  defineNodes: [{ name: 'Frontmatter', block: true, style: t.meta }],
  parseBlock: [
    {
      name: 'Frontmatter',
      before: 'HorizontalRule',
      parse(cx, line) {
        if (cx.lineStart !== 0 || !/^---\s*$/.test(line.text)) return false;
        while (cx.nextLine()) {
          if (/^(---|\.\.\.)\s*$/.test(line.text)) {
            cx.nextLine();
            break;
          }
        }
        cx.addElement(cx.elt('Frontmatter', 0, cx.prevLineEnd()));
        return true;
      },
    },
  ],
};

/** `[^1]` in the text, and further down `[^1]:` with what the note says. What stands further in under it belongs to it too. */
const NOTE = /^\[\^([^\]\s]+)\]/;
export const footnotes: MarkdownConfig = {
  defineNodes: [
    {
      name: 'NoteDefinition', block: true,
      composite(_cx, line) {
        if (line.next >= 0 && line.indent < line.baseIndent + 4) return false;
        line.moveBaseColumn(line.baseIndent + 4);
        return true;
      },
    },
    'NoteLabel', 'NoteReference',
  ],
  parseBlock: [{
    name: 'NoteDefinition', before: 'LinkReference',
    parse(cx, line) {
      const label = line.indent < line.baseIndent + 4 && NOTE.exec(line.text.slice(line.pos));
      const end = label ? line.pos + label[0].length : 0;
      if (!label || line.text[end] !== ':') return false;
      cx.startComposite('NoteDefinition', line.pos);
      cx.addElement(cx.elt('NoteLabel', cx.lineStart + line.pos, cx.lineStart + end + 1));
      line.moveBase(line.skipSpace(end + 1));
      return null;
    },
    endLeaf: (_cx, line) => /^\[\^[^\]\s]+\]:/.test(line.text.slice(line.pos)),
  }],
  parseInline: [{
    name: 'NoteReference', before: 'Link',
    parse(cx, next, pos) {
      const label = next === 91 && NOTE.exec(cx.slice(pos, cx.end));
      return label ? cx.addElement(cx.elt('NoteReference', pos, pos + label[0].length)) : -1;
    },
  }],
};

const looks = HighlightStyle.define([
  { tag: t.strong, class: 'r-bold' },
  { tag: t.emphasis, class: 'r-italic' },
  { tag: t.strikethrough, class: 'r-strike' },
  { tag: t.monospace, class: 'r-code' },
  { tag: t.link, class: 'r-link' },
  { tag: t.url, class: 'md-url' },
  { tag: [t.processingInstruction, t.contentSeparator], class: 'md-mark' },
  { tag: [t.meta, t.comment, t.labelName, t.string], class: 'md-meta' },
]);

/** Markup that is put away on lines other than the current one. */
const HIDDEN = new Set(['HeaderMark', 'EmphasisMark', 'StrikethroughMark', 'CodeMark', 'LinkMark', 'URL', 'LinkTitle', 'QuoteMark']);
const hide = Decoration.replace({});
const lineClass = (name: string) => Decoration.line({ class: name });
const HEAD = Array.from({ length: 6 }, (_, i) => lineClass(`p-h${i + 1}`));
const SETEXT = [HEAD[0], HEAD[1]];
const QUOTE = lineClass('p-quote');
const CODE = lineClass('p-code');
const RULE = lineClass('p-rule');
const META = lineClass('p-meta');
const NOTE_MARK = Decoration.mark({ class: 'md-note' });
const TAG = Decoration.mark({ class: 'md-mark' });
export const ALIGNED = { left: lineClass('p-left'), center: lineClass('p-center'), right: lineClass('p-right'), justify: lineClass('p-justify') };

/** The picture at an address, when it is there and has been read. */
export type SeePicture = (address: string) => (NonNullable<ReturnType<FindPicture>> & { src: string }) | undefined;
export const seePicture = Facet.define<SeePicture, SeePicture>({ combine: (values) => values[0] ?? (() => undefined) });
/** Pictures that somebody has asked for have been read, or are not what they were. */
export const picturesCame = StateEffect.define<null>();

/** A picture that the text says where it is, in Markdown or in HTML. */
export interface Mentioned extends TextRange {
  address: string;
  label: string;
  /** What HTML says about its width. */
  width?: string;
}
function mentionedAt(state: EditorState, { name, from, to, node }: SyntaxNodeRef): Mentioned[] {
  const text = (part: { from: number; to: number }) => state.sliceDoc(part.from, part.to);
  if (name === 'Image') {
    const [, close] = node.getChildren('LinkMark');
    const url = node.getChild('URL');
    const label = state.sliceDoc(from + 2, close?.from ?? from + 2);
    const address = url ? text(url).replace(/^<|>$/g, '') : definitions(state.doc).get((text(node.getChild('LinkLabel') ?? { from: 0, to: 0 }).slice(1, -1) || label).toLowerCase());
    return address ? [{ from, to, address, label: label.replace(/\\([!-/:-@[-`{-~])/g, '$1') }] : [];
  }
  if (name !== 'HTMLBlock' && name !== 'HTMLTag') return [];
  return [...text(node).matchAll(/<img\b[^>]*>/gi)].map(({ index, 0: tag }) => ({ from: from + index, to: from + index + tag.length, address: attribute(tag, 'src'), label: attribute(tag, 'alt'), width: attribute(tag, 'width') || undefined }));
}
export function mentionedIn(state: EditorState, from: number, to: number): Mentioned[] {
  const out: Mentioned[] = [];
  syntaxTree(state).iterate({ from, to, enter: (node) => void out.push(...mentionedAt(state, node)) });
  return out;
}
const defined = new WeakMap<Text, Map<string, string>>();
/** `[hat]: hat.png`, somewhere else in the text. */
function definitions(doc: Text): Map<string, string> {
  if (!defined.has(doc)) defined.set(doc, new Map([...doc.toString().matchAll(/^ {0,3}\[([^\]\n]+)\]:[ \t]*(?:<([^>\n]*)>|(\S+))/gm)].map(([, name, quoted, bare]) => [name.toLowerCase(), quoted ?? bare])));
  return defined.get(doc)!;
}

class PictureWidget extends WidgetType {
  /** `below`: the line says where it is as well, and then it stands under that. */
  constructor(readonly src: string, readonly width: string, readonly ratio: number, readonly label: string, readonly below: boolean) {
    super();
  }
  eq(other: PictureWidget): boolean {
    return other.src === this.src && other.width === this.width && other.below === this.below && other.label === this.label;
  }
  toDOM(): HTMLElement {
    const picture = pictureDom(this);
    if (!this.below) return picture;
    const under = document.createElement('span');
    under.className = 'fw-below';
    under.append(picture);
    return under;
  }
  ignoreEvent(): boolean {
    return false;
  }
}

function build(view: EditorView, conceal: boolean): DecorationSet {
  const { state } = view;
  const { doc } = state;
  const out: Range<Decoration>[] = [];
  const see = state.facet(seePicture);
  const textSize = parseFloat(getComputedStyle(view.dom).getPropertyValue('--text-size')) || 19;
  const active = new Set<number>();
  for (const range of state.selection.ranges) {
    const last = doc.lineAt(range.to).number;
    for (let n = doc.lineAt(range.from).number; n <= last; n++) active.add(n);
  }
  const eachLine = (from: number, to: number, decoration: Decoration) => {
    for (let pos = from; pos <= to; ) {
      const line = doc.lineAt(pos);
      out.push(decoration.range(line.from));
      pos = line.to + 1;
    }
  };

  /** In the place of what says where it is, or under it on the line that one is on. */
  const picture = ({ from, to, address, label, width }: Mentioned): boolean => {
    const line = doc.lineAt(from);
    const found = to <= line.to ? see(address) : undefined;
    if (!found) return false;
    const instead = conceal && !active.has(line.number);
    const widget = new PictureWidget(found.src, widthOf(sizedTo(found, width), LINE, 12, textSize / 12), found.width / found.height, label, !instead);
    out.push(instead ? Decoration.replace({ widget }).range(from, to) : Decoration.widget({ widget, side: 1 }).range(line.to));
    return instead;
  };

  for (const visible of view.visibleRanges) {
    syntaxTree(state).iterate({
      from: visible.from,
      to: visible.to,
      enter(node) {
        const { name, from, to } = node;
        // Nothing is to be seen of its marks when the picture stands there instead.
        if (mentionedAt(state, node).map(picture).includes(true) && name === 'Image') return false;
        const heading = /^(ATX|Setext)Heading(\d)$/.exec(name);
        if (heading) eachLine(from, to, (heading[1] === 'ATX' ? HEAD : SETEXT)[Number(heading[2]) - 1]);
        else if (name === 'Blockquote' && node.node.parent?.name !== 'Blockquote') eachLine(from, to, QUOTE);
        else if (name === 'FencedCode' || name === 'CodeBlock') eachLine(from, to, CODE);
        else if (name === 'Frontmatter') eachLine(from, to, META);
        else if (name === 'HorizontalRule' && !active.has(doc.lineAt(from).number)) {
          out.push(RULE.range(doc.lineAt(from).from));
          if (conceal) out.push(hide.range(from, to));
        } else if (name === 'ListItem') {
          const line = doc.lineAt(from);
          const [prefix] = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/.exec(line.text) ?? [''];
          if (!prefix) return;
          const lead = /^\s*/.exec(prefix)![0].length;
          const depth = Math.floor(lead / 2);
          out.push(Decoration.line({ class: 'p-item md-item', attributes: { style: `--level:${depth}` } }).range(line.from));
          if (line.from + prefix.length > line.from + lead)
            out.push(Decoration.mark({ class: 'md-bullet' }).range(line.from, line.from + prefix.length));
        } else if (name === 'NoteReference' || name === 'NoteLabel') {
          // Of a note, only its number is there to see.
          const end = name === 'NoteLabel' ? to - 2 : to - 1;
          if (conceal && !active.has(doc.lineAt(from).number)) out.push(hide.range(from, from + 2), NOTE_MARK.range(from + 2, end), hide.range(end, to));
        } else if (HIDDEN.has(name) && conceal) {
          const line = doc.lineAt(from);
          if (active.has(line.number)) return;
          const parent = node.node.parent?.name ?? '';
          if (parent === 'FencedCode') return;
          // A bare address is its own text, and a link without text has nothing else to show.
          if (name === 'URL' && !/^(Link|Image)$/.test(parent)) return;
          if (/^(LinkMark|URL)$/.test(name) && node.node.parent && emptyLink(node.node.parent, state)) return;
          let end = to;
          // The space after # and > belongs to the mark.
          if ((name === 'HeaderMark' || name === 'QuoteMark') && doc.sliceString(to, to + 1) === ' ') end++;
          if (end > from && end <= line.to) out.push(hide.range(from, end));
        }
      },
    });
  }

  const seen = (from: number, to = from) => view.visibleRanges.some((visible) => visible.from <= to && visible.to >= from);
  for (const { align, name, open, close } of markdownAligned(doc)) {
    if (!seen(open.from, close.to)) continue;
    const [first, last] = [doc.lineAt(open.from).number, doc.lineAt(close.from).number];
    for (let n = first === last ? first : first + 1; n <= (first === last ? last : last - 1); n++) {
      const { from, to } = doc.line(n);
      if (seen(from, to)) out.push(ALIGNED[align].range(from));
    }
    const heading = first === last && /^h(\d)$/.exec(name);
    if (heading) out.push(HEAD[Number(heading[1]) - 1].range(doc.line(first).from));
    for (const tag of [open, close]) if (seen(tag.from)) out.push((conceal && !active.has(doc.lineAt(tag.from).number) ? hide : TAG).range(tag.from, tag.to));
  }
  return RangeSet.of(out, true);
}

function emptyLink(link: SyntaxNode, state: EditorState): boolean {
  const marks = link.getChildren('LinkMark');
  return marks.length >= 2 && state.sliceDoc(marks[0].to, marks[1].from).trim() === '';
}

const drawing = (conceal: boolean): Extension =>
  ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = build(view, conceal);
      }
      update(update: ViewUpdate) {
        if (
          update.docChanged || update.viewportChanged || update.selectionSet ||
          syntaxTree(update.startState) !== syntaxTree(update.state) || update.transactions.some((tr) => tr.effects.some((effect) => effect.is(picturesCame)))
        )
          this.decorations = build(update.view, conceal);
      }
    },
    { decorations: (plugin) => plugin.decorations },
  );

const concealing = new Compartment();
export const setConceal = (view: EditorView, on: boolean): void => {
  if (concealing.get(view.state)) view.dispatch({ effects: concealing.reconfigure(drawing(on)) });
};

export function markdownMode(conceal: boolean): Extension {
  return [
    markdown({ base: markdownLanguage, extensions: [frontmatter, footnotes], addKeymap: false, completeHTMLTags: false, pasteURLAsLink: true }),
    syntaxHighlighting(looks),
    concealing.of(drawing(conceal)),
  ];
}

export { insertNewlineContinueMarkup };

// ---------------------------------------------------------------- formatting

const WRAP: Record<InlineStyle, { open: string; close: string; node?: string }> = {
  bold: { open: '**', close: '**', node: 'StrongEmphasis' },
  italic: { open: '*', close: '*', node: 'Emphasis' },
  strike: { open: '~~', close: '~~', node: 'Strikethrough' },
  code: { open: '`', close: '`', node: 'InlineCode' },
  underline: { open: '<u>', close: '</u>' },
  highlight: { open: '<mark>', close: '</mark>' },
};
const PREFIX = /^\s*(?:(?:#{1,6}|>|[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)*/;

function around(state: EditorState, from: number, to: number, name: string): SyntaxNode | undefined {
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(from, 1); node; node = node.parent)
    if (node.name === name && node.from <= from && node.to >= to) return node;
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(to, -1); node; node = node.parent)
    if (node.name === name && node.from <= from && node.to >= to) return node;
  return undefined;
}

function inline(view: EditorView, ranges: readonly TextRange[], style: InlineStyle): void {
  const { state } = view;
  const { open, close, node: nodeName } = WRAP[style];
  const changes: { from: number; to?: number; insert?: string }[] = [];

  if (ranges.every((r) => r.from === r.to)) {
    // Nothing selected: put the marks there and the cursor between them, or step out of them.
    const pos = state.selection.main.head;
    if (state.sliceDoc(pos, pos + close.length) === close && state.sliceDoc(pos - open.length, pos) !== open) {
      view.dispatch({ selection: { anchor: pos + close.length }, userEvent: 'format.mark' });
      return;
    }
    if (state.sliceDoc(pos - open.length, pos) === open && state.sliceDoc(pos, pos + close.length) === close) {
      view.dispatch({ changes: { from: pos - open.length, to: pos + close.length }, userEvent: 'format.mark' });
      return;
    }
    view.dispatch({ changes: { from: pos, insert: open + close }, selection: { anchor: pos + open.length }, userEvent: 'format.mark' });
    return;
  }

  // Marks cannot cross line ends, so every line gets its own.
  const pieces: TextRange[] = [];
  for (const range of ranges) {
    for (let pos = range.from; pos <= range.to; ) {
      const line = state.doc.lineAt(pos);
      const start = Math.max(range.from, line.from + PREFIX.exec(line.text)![0].length);
      const text = state.sliceDoc(start, Math.min(range.to, line.to));
      const lead = text.length - text.trimStart().length;
      if (text.trim()) pieces.push({ from: start + lead, to: start + lead + text.trim().length });
      pos = line.to + 1;
    }
  }
  const wrapped = pieces.map(({ from, to }) => {
    const node = nodeName ? around(state, from, to, nodeName) : undefined;
    if (node) return { from: node.from, to: node.to };
    const text = state.sliceDoc(from, to);
    if (text.startsWith(open) && text.endsWith(close) && text.length >= open.length + close.length && !(style === 'italic' && text.startsWith('**') && !text.startsWith('***')))
      return { from, to };
    if (state.sliceDoc(from - open.length, from) === open && state.sliceDoc(to, to + close.length) === close && nodeName === undefined)
      return { from: from - open.length, to: to + close.length };
    return undefined;
  });
  const remove = pieces.length > 0 && wrapped.every(Boolean);
  pieces.forEach(({ from, to }, i) => {
    const outer = wrapped[i];
    if (remove && outer) {
      const width = style === 'italic' && state.sliceDoc(outer.from, outer.from + 1) === '_' ? 1 : open.length;
      changes.push({ from: outer.from, to: outer.from + width }, { from: outer.to - (width === 1 ? 1 : close.length), to: outer.to });
    } else if (!outer) {
      changes.push({ from, insert: open }, { from: to, insert: close });
    }
  });
  const unique = changes.filter((c, i) => changes.findIndex((d) => d.from === c.from && d.to === c.to && d.insert === c.insert) === i);
  if (unique.length) view.dispatch({ changes: unique, userEvent: 'format.mark' });
}

function block(view: EditorView, ranges: readonly TextRange[], style: BlockStyle): void {
  const { state } = view;
  const changes: { from: number; to: number; insert: string }[] = [];
  const lines = ranges.flatMap(({ from, to }) => {
    const first = state.doc.lineAt(from).number;
    return Array.from({ length: state.doc.lineAt(to).number - first + 1 }, (_, i) => state.doc.line(first + i));
  });
  const wanted = lines.filter((line) => line.text.trim() || lines.length === 1);
  const same = wanted.every((line) => blockOf(line.text) === style);
  const target = same && style !== 'body' ? 'body' : style;
  let count = 0;
  for (const line of wanted) {
    const [prefix, indent] = /^(\s*)(?:(?:#{1,6}|>|[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)?/.exec(line.text)!;
    const list = target === 'bullet' || target === 'number';
    const mark = { body: '', h1: '# ', h2: '## ', h3: '### ', quote: '> ', bullet: '- ', number: `${++count}. ` }[target];
    changes.push({ from: line.from, to: line.from + prefix.length, insert: (list ? indent : '') + mark });
  }
  if (changes.length) view.dispatch({ changes, userEvent: 'format.paragraph' });
}

function blockOf(text: string): BlockStyle {
  const [, heading] = /^(#{1,3})\s/.exec(text) ?? [];
  if (heading) return `h${heading.length}` as BlockStyle;
  if (/^\s*>/.test(text)) return 'quote';
  if (/^\s*[-*+]\s/.test(text)) return 'bullet';
  if (/^\s*\d+[.)]\s/.test(text)) return 'number';
  return 'body';
}

export const markdownFormatter: Formatter = {
  inline,
  block,
  indent(view, ranges, by) {
    const { state } = view;
    const changes = ranges.flatMap(({ from, to }) => {
      const out: { from: number; to?: number; insert?: string }[] = [];
      for (let pos = from; pos <= to; ) {
        const line = state.doc.lineAt(pos);
        if (by > 0 && line.text) out.push({ from: line.from, insert: '  ' });
        if (by < 0) out.push({ from: line.from, to: line.from + /^( {0,2}|\t)/.exec(line.text)![0].length });
        pos = line.to + 1;
      }
      return out;
    });
    view.dispatch({ changes, userEvent: 'format.indent' });
  },
  activeInline(state) {
    const { from, to } = state.selection.main;
    const active = new Set<InlineStyle>();
    for (const [style, { node }] of Object.entries(WRAP) as [InlineStyle, { node?: string }][])
      if (node && around(state, from, to, node)) active.add(style);
    return active;
  },
  activeBlock: (state) => blockOf(state.doc.lineAt(state.selection.main.head).text),
};
