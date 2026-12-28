// LaTeX in the editor. What is a command steps back, and what it does to the text can be seen.
import { Facet, RangeSetBuilder, type EditorState, type Extension } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { t } from '../../shared/i18n';
import { inHeading, latexAligned } from '../formats/aligned';
import type { BlockStyle, Formatter, InlineStyle } from './format';
import type { TextRange } from './richtext';

const LOOKS: Record<string, string> = { textbf: 'r-bold', emph: 'r-italic', textit: 'r-italic', textsl: 'r-italic', texttt: 'r-code', url: 'r-link', underline: 'r-underline', sout: 'r-strike', textsuperscript: 'tex-up', footnote: 'tex-note', thanks: 'tex-note' };
/** What the commands for headings look like. */
const HEADS: Record<string, string> = { title: 'p-h1', part: 'p-h1', chapter: 'p-h1', section: 'p-h2', subsection: 'p-h3', subsubsection: 'p-h4', paragraph: 'p-h4' };
const TOKEN = /(?<!\\)%.*$|\\(?:begin|end)\{[^}]*\}|\\([a-zA-Z@]+)\*?|\\.|(?<!\\)\$[^$]*\$|[{}&~]/g;

/** How large a line is, for whoever has to stand beside it. */
export const headOn = (line: string): string | undefined => HEADS[/^\s*\\([a-z]+)\*?\{/.exec(line)?.[1] ?? ''];

/** Where the brace ends that begins here. */
export function closing(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '\\') i++;
    else if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return i;
  }
  return -1;
}

const command = Decoration.mark({ class: 'tex-command' });
const mark = Decoration.mark({ class: 'tex-mark' });
const math = Decoration.mark({ class: 'tex-math' });
const comment = Decoration.mark({ class: 'tex-comment' });

class Hint extends WidgetType {
  constructor(private readonly text: string) {
    super();
  }
  eq(other: Hint): boolean {
    return other.text === this.text;
  }
  toDOM(): HTMLElement {
    const dom = document.createElement('span');
    dom.className = 'cm-placeholder';
    dom.textContent = this.text;
    dom.ariaHidden = 'true';
    return dom;
  }
}
/** The line where the text goes, while there is none. */
function emptyLine(view: EditorView): number | undefined {
  const { doc } = view.state;
  const found = doc.length < 5000 ? /\\begin\{document\}(\n{2,})\\end\{document\}/.exec(doc.toString()) : undefined;
  return found ? found.index + '\\begin{document}'.length + Math.floor(found[1].length / 2) : undefined;
}

function build(view: EditorView, hint: string): DecorationSet {
  const found: { from: number; to: number; look: Decoration; line?: boolean }[] = [];
  const empty = hint ? emptyLine(view) : undefined;
  if (empty !== undefined) found.push({ from: empty, to: empty, look: Decoration.widget({ widget: new Hint(hint), side: 1 }) });
  for (const { from, to } of view.visibleRanges) {
    for (let pos = from; pos <= to; ) {
      const line = view.state.doc.lineAt(pos);
      const { text } = line;
      for (const match of text.matchAll(TOKEN)) {
        const at = line.from + match.index;
        const [whole, name] = match;
        if (whole[0] === '%') {
          found.push({ from: at, to: line.to, look: comment });
          break;
        }
        found.push({ from: at, to: at + whole.length, look: whole[0] === '$' ? math : whole[0] === '\\' ? command : mark });
        if (!name) continue;
        const open = match.index + whole.length;
        if (HEADS[name] && text[open] === '{' && match.index === text.search(/\S/)) {
          const { align } = inHeading(text) ?? {};
          found.push({ from: line.from, to: line.from, look: Decoration.line({ class: `${HEADS[name]}${align ? ` p-${align}` : ''}` }), line: true });
        }
        const end = LOOKS[name] && text[open] === '{' ? closing(text, open) : -1;
        if (end > open + 1) found.push({ from: line.from + open + 1, to: line.from + end, look: Decoration.mark({ class: LOOKS[name] }) });
      }
      pos = line.to + 1;
    }
  }
  for (const { align, open, close } of latexAligned(view.state.doc)) {
    // The rows of a table and the name of a picture are easier to read where they are.
    if (/\\(?:begin|includegraphics)\b/.test(view.state.sliceDoc(open.to, close.from))) continue;
    const [first, last] = [view.state.doc.lineAt(open.to).number, view.state.doc.lineAt(close.from).number];
    for (let n = first + 1; n < last; n++) {
      const { from, to } = view.state.doc.line(n);
      if (view.visibleRanges.some((visible) => visible.from <= to && visible.to >= from)) found.push({ from, to: from, look: Decoration.line({ class: `p-${align}` }), line: true });
    }
  }
  const builder = new RangeSetBuilder<Decoration>();
  for (const { from, to, look } of found.sort((a, b) => a.from - b.from || Number(!!b.line) - Number(!!a.line) || b.to - a.to)) if (from < to || look.spec.widget || look.spec.class?.startsWith('p-')) builder.add(from, to, look);
  return builder.finish();
}

const latex = Facet.define<true>();
export const isTex = (state: EditorState): boolean => state.facet(latex).length > 0;

const looks = (hint: string): Extension => ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) {
    this.decorations = build(view, hint);
  }
  update(update: ViewUpdate): void {
    if (update.docChanged || update.viewportChanged) this.decorations = build(update.view, hint);
  }
}, { decorations: (plugin) => plugin.decorations });
/** `hint` is shown where the text goes, while there is none. */
export const latexMode = (hint = ''): Extension => [latex.of(true), looks(hint)];

/** In a list, Enter gives the next item. On an empty one it ends the list. */
export function nextItem(view: EditorView): boolean {
  const { main } = view.state.selection;
  const line = view.state.doc.lineAt(main.head);
  const [marker, indent] = /^([ \t]*)\\item(?:\[[^\]]*\])?[ \t]*/.exec(line.text) ?? [];
  if (marker === undefined || !main.empty || main.head - line.from < marker.trimEnd().length) return false;
  if (line.length <= marker.length) view.dispatch({ changes: { from: line.from, to: line.to }, userEvent: 'delete' });
  else {
    const insert = `\n${indent}\\item `;
    view.dispatch({ changes: { from: main.head, insert }, selection: { anchor: main.head + insert.length }, scrollIntoView: true, userEvent: 'input.type' });
  }
  return true;
}

const WRAP: Partial<Record<InlineStyle, string[]>> = { bold: ['textbf'], italic: ['emph', 'textit'], underline: ['underline'], code: ['texttt'] };
const BLOCKS: Partial<Record<BlockStyle, string>> = { h1: 'section', h2: 'subsection', h3: 'subsubsection' };

/** The command that goes around exactly this, or that is this. */
function around(text: string, from: number, to: number, names: string[]): { from: number; to: number; inner: [number, number] } | undefined {
  for (const name of names) {
    const open = `\\${name}{`;
    if (text.slice(from - open.length, from) === open && text[to] === '}') return { from: from - open.length, to: to + 1, inner: [from, to] };
    if (text.slice(from, from + open.length) === open && closing(text, from + open.length - 1) === to - 1) return { from, to, inner: [from + open.length, to - 1] };
  }
  return undefined;
}

export const latexFormatter: Formatter & { missing: (style: InlineStyle) => string | undefined } = {
  /** These need packages that the document may not have. */
  missing: (style) => (WRAP[style] ? undefined : t('say.notInLatex')),
  inline(view: EditorView, ranges: readonly TextRange[], style: InlineStyle) {
    const names = WRAP[style];
    if (!names) return;
    const text = view.state.doc.toString();
    const pieces = ranges.map(({ from, to }) => {
      const said = text.slice(from, to);
      return { from: from + (said.length - said.trimStart().length), to: from + said.trimEnd().length };
    }).filter(({ from, to }) => to > from);
    const outer = pieces.map(({ from, to }) => around(text, from, to, names));
    const remove = pieces.length > 0 && outer.every(Boolean);
    const changes = pieces.flatMap(({ from, to }, i) => {
      const it = outer[i];
      if (remove) return [{ from: it!.from, to: it!.inner[0], insert: '' }, { from: it!.inner[1], to: it!.to, insert: '' }];
      return it ? [] : [{ from, insert: `\\${names[0]}{` }, { from: to, insert: '}' }];
    });
    if (changes.length) view.dispatch({ changes, userEvent: 'format.mark' });
  },
  block(view, ranges, style) {
    const { doc } = view.state;
    const [first, last] = [doc.lineAt(ranges[0].from), doc.lineAt(ranges[ranges.length - 1].to)];
    const text = doc.sliceString(first.from, last.to);
    const change = (insert: string) => view.dispatch({ changes: { from: first.from, to: last.to, insert }, userEvent: 'format.paragraph' });
    // What it is now is taken away first.
    const head = /^\s*\\(section|subsection|subsubsection|paragraph)\*?\{([\s\S]*)\}\s*$/.exec(text);
    const wrapped = /^\s*\\begin\{(quote|itemize|enumerate)\}\n([\s\S]*?)\n\s*\\end\{\1\}\s*$/.exec(text);
    const bare = head ? head[2] : wrapped ? wrapped[2].replace(/^\s*\\item\s*/gm, '') : text.replace(/^\s*\\item\s*/gm, '');
    if (style === 'body' || (head && BLOCKS[style] === head[1])) return change(bare);
    if (BLOCKS[style]) return change(`\\${BLOCKS[style]}{${bare.trim()}}`);
    if (style === 'quote') return wrapped?.[1] === 'quote' ? change(bare) : change(`\\begin{quote}\n${bare}\n\\end{quote}`);
    const kind = style === 'bullet' ? 'itemize' : 'enumerate';
    if (wrapped?.[1] === kind) return change(bare);
    change(`\\begin{${kind}}\n${bare.split('\n').filter((line) => line.trim()).map((line) => `  \\item ${line.trim()}`).join('\n')}\n\\end{${kind}}`);
  },
  indent(view, ranges, by) {
    const changes = ranges.flatMap(({ from, to }) => {
      const out: { from: number; to?: number; insert?: string }[] = [];
      for (let pos = from; pos <= to; ) {
        const line = view.state.doc.lineAt(pos);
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
    const text = state.doc.toString();
    return new Set((Object.entries(WRAP) as [InlineStyle, string[]][]).filter(([, names]) => to > from && around(text, from, to, names)).map(([style]) => style));
  },
  activeBlock(state) {
    const name = /^\s*\\(section|subsection|subsubsection)\b/.exec(state.doc.lineAt(state.selection.main.head).text)?.[1];
    return (Object.entries(BLOCKS).find(([, command]) => command === name)?.[0] as BlockStyle | undefined) ?? 'body';
  },
};
