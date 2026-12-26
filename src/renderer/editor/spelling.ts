// Spelling, in the text itself: a line under what is wrong, and the way from one to the next.
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { Facet, StateEffect, type EditorState, type Extension, type Line, type Range, type Text } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { tokensIn, type Token } from '../../shared/spelling/text';
import type { Checker, Tongue } from '../spelling';
import { isTex } from './latex';
import { isRich, richField } from './richtext';
import { isInserting } from './typing';

interface Spelling {
  checker: Checker;
  /** The language of the text, if somebody has said which it is. */
  tongue?: Tongue;
  /** The likeliest one, while there is no text to go by. */
  otherwise: Tongue;
}
const spelling = Facet.define<Spelling, Spelling | undefined>({ combine: (all) => all[0] });
/** The lists have come, there is a new word among somebody's own, or the mode has changed. */
export const respell = StateEffect.define<null>();

// ---------------------------------------------------------------- what is spelt, and what is not

type Part = readonly [from: number, to: number];
const NOT_TEXT = new Set(['FencedCode', 'CodeBlock', 'InlineCode', 'URL', 'Autolink', 'LinkLabel', 'HTMLTag', 'HTMLBlock', 'Comment', 'CommentBlock', 'ProcessingInstruction', 'ProcessingInstructionBlock', 'Entity', 'Frontmatter', 'NoteLabel', 'NoteReference']);
const ASIDE = 'label ref eqref pageref cite citep citet nocite includegraphics input include usepackage bibliography bibliographystyle url setlength setcounter addtocounter newcommand renewcommand hypersetup setmainfont fontspec hspace vspace rule color pagestyle thispagestyle verb'.split(' ').join('|');
/** Comments, formulas, code, and commands with what they are given that is not text. */
const LATEX = new RegExp([
  /(?<!\\)%.*/, /\\begin\{(equation|align|gather|multline|eqnarray|displaymath|math|verbatim|lstlisting|minted|tikzpicture)\*?\}[^]*?\\end\{\1\*?\}/,
  /\\\[[^]*?\\\]|\\\([^]*?\\\)|\$\$[^]*?\$\$|(?<!\\)\$[^$]*\$/, /\\(?:begin|end)\{[^{}]*\}(?:\[[^\]]*\]|\{[^{}]*\})*/,
  new RegExp(`\\\\(?:${ASIDE})\\*?(?:\\[[^\\]]*\\])*(?:\\{[^{}]*\\})*`), /\\href\{[^{}]*\}/, /\\[a-zA-Z@]+\*?(?:\[[^\]]*\])?/,
].map(({ source }) => source).join('|'), 'g');

const latex = new WeakMap<Text, Part[]>();
export function outsideLatex(doc: Text): Part[] {
  const known = latex.get(doc);
  if (known) return known;
  const text = doc.toString();
  const start = Math.max(0, text.indexOf('\\begin{document}'));
  // Before the text begins, only the title is meant to be read.
  const [title, , name = ''] = /(\\title\{)([^{}]*)\}/.exec(text.slice(0, start)) ?? [];
  const at = title === undefined ? start : text.indexOf(title) + '\\title{'.length;
  const found: Part[] = [[0, at], [Math.min(start, at + name.length), start]];
  for (const { index, 0: { length } } of text.matchAll(LATEX)) if (index >= start) found.push([index, index + length]);
  latex.set(doc, found);
  return found;
}

/** What there is in a line that is not text. */
function outside(state: EditorState, { from, to, number }: Line): Part[] {
  if (isRich(state)) {
    const { lines, spans } = state.field(richField);
    return lines[number - 1]?.style === 'code' ? [[from, to]] : spans.filter((span) => span.mark === 'code' && span.from < to && span.to > from).map((span) => [span.from, span.to]);
  }
  if (isTex(state)) return outsideLatex(state.doc);
  const found: Part[] = [];
  (ensureSyntaxTree(state, to, 25) ?? syntaxTree(state)).iterate({ from, to, enter(node) {
    if (!NOT_TEXT.has(node.name)) return true;
    found.push([node.from, node.to]);
    return false;
  } });
  return found;
}

/** The words of a line, with their places in the document. A paragraph may be as long as a book, and then it is enough to look at the part that is seen, and a little more. */
function wordsIn(state: EditorState, line: Line, seen: Part = [line.from, line.to]): Token[] {
  const parts = outside(state, line);
  const { from: begins, text, length } = line;
  const [first, last] = [seen[0] - begins - MORE, seen[1] - begins + MORE];
  const start = first > MORE ? text.indexOf(' ', first) + 1 : 0;
  const end = last < length - MORE ? text.lastIndexOf(' ', last) : length;
  return tokensIn(text.slice(start, end)).map((token) => ({ ...token, from: begins + start + token.from, to: begins + start + token.to })).filter(({ from, to }) => !parts.some((part) => from < part[1] && to > part[0]));
}
const MORE = 1000;
function wrongIn(state: EditorState, line: Line, main: Tongue, seen?: Part): Token[] {
  const { checker } = state.facet(spelling)!;
  const words = wordsIn(state, line, seen);
  const wrong = words.filter(({ word, name }) => checker.isWrong(word, name, main));
  // A sentence where most of the words are wrong is in some other language.
  const foreign = new Set(wrong.map(({ sentence }) => sentence).filter((sentence) => {
    const count = wrong.filter((word) => word.sentence === sentence).length;
    return count > 3 && count * 2 >= words.filter((word) => word.sentence === sentence).length;
  }));
  return wrong.filter(({ sentence }) => !foreign.has(sentence));
}

// ---------------------------------------------------------------- the lines under the words

const mark = Decoration.mark({ class: 'fw-wrong', attributes: { 'aria-invalid': 'spelling' } });

const marks = ViewPlugin.fromClass(class {
  decorations: DecorationSet = Decoration.none;
  /** The language of the text, or nothing if it is one that is not checked. */
  main: Tongue | undefined;
  private weighed = -1;
  /** The last thing that happened was a change in the text, and not just a move in it. */
  private writing = false;

  constructor(view: EditorView) {
    this.look(view);
  }
  update(update: ViewUpdate): void {
    const again = update.transactions.some((tr) => tr.effects.some((effect) => effect.is(respell))) || update.startState.facet(spelling) !== update.state.facet(spelling);
    if (again) this.weighed = -1;
    const { startState: before, state: after } = update;
    if (update.docChanged || update.selectionSet) this.writing = update.docChanged;
    if (again || update.docChanged || update.viewportChanged || update.selectionSet || update.focusChanged || syntaxTree(before) !== syntaxTree(after) || before.field(richField, false) !== after.field(richField, false)) this.look(update.view);
  }

  private look(view: EditorView): void {
    const { state } = view;
    const { doc, selection: { main: { head } } } = state;
    const { checker, tongue, otherwise } = state.facet(spelling)!;
    this.decorations = Decoration.none;
    if (!checker.isAwake) return;
    // The language does not change with every letter.
    if (this.weighed < 0 || Math.abs(doc.length - this.weighed) > Math.min(20, this.weighed / 2) + this.weighed / 10) {
      this.weighed = doc.length;
      this.main = tongue ?? checker.tongueOf(isTex(state) ? textOf(state) : doc.sliceString(0, 30000), otherwise);
    }
    if (!this.main) return;
    // Nothing is wrong with a word that is still being written: `isn’` may become `isn’t`.
    const pen = this.writing && view.hasFocus && isInserting(view) ? head : -1;
    const unfinished = ({ from, to }: Token) => from < pen && (pen <= to || (pen === to + 1 && /['’:-]/.test(doc.sliceString(to, pen))));
    const found: Range<Decoration>[] = [];
    let done = 0;
    for (const { from, to } of view.visibleRanges) for (let at = from; at <= to; ) {
      const line = doc.lineAt(at);
      for (const word of wrongIn(state, line, this.main, [at, Math.min(to, line.to)])) if (word.from >= done && !unfinished(word)) {
        found.push(mark.range(word.from, word.to));
        done = word.to;
      }
      at = line.to + 1;
    }
    this.decorations = Decoration.set(found);
  }
}, { decorations: (plugin) => plugin.decorations });

/** What is meant to be read in LaTeX, as far as it takes to tell the language. */
function textOf(state: EditorState): string {
  let text = '';
  for (let n = 1; n <= state.doc.lines && text.length < 30000; n++) text += `${wordsIn(state, state.doc.line(n)).map(({ word }) => word).join(' ')} `;
  return text;
}

export const spellcheck = (config: Spelling | undefined): Extension => (config ? [spelling.of(config), marks] : []);

// ---------------------------------------------------------------- going from one to the next

/** The language of the text, if the spelling is on. */
export const mainTongue = (view: EditorView): Tongue | undefined => view.plugin(marks)?.main;

/** The next word that is wrong, or the one before. It goes on at the other end of the text. */
export function nextWrong(view: EditorView, from: number, forward: boolean): Token | undefined {
  const main = mainTongue(view);
  if (!main) return undefined;
  const { state } = view;
  const { doc } = state;
  const start = doc.lineAt(from).number - 1;
  for (let i = 0; i <= doc.lines; i++) {
    const line = doc.line(((start + (forward ? i : doc.lines - i)) % doc.lines) + 1);
    const ahead = (word: Token) => (forward ? word.from > from : word.from < from);
    const found = wrongIn(state, line, main).filter((word) => (i === 0 ? ahead(word) : i < doc.lines || !ahead(word)));
    if (found.length) return forward ? found[0] : found[found.length - 1];
  }
  return undefined;
}
export function allWrong(view: EditorView): Token[] {
  const main = mainTongue(view);
  const { doc } = view.state;
  return main ? Array.from({ length: doc.lines }, (_, i) => wrongIn(view.state, doc.line(i + 1), main)).flat() : [];
}

/** The word at a place, or the next one in the line. */
export function wordAt(view: EditorView, at: number): (Token & { wrong: boolean }) | undefined {
  const { state } = view;
  const line = state.doc.lineAt(at);
  const word = wordsIn(state, line).find(({ to }) => to > at);
  const main = mainTongue(view);
  return word && { ...word, wrong: !!main && wrongIn(state, line, main).some(({ from }) => from === word.from) };
}

/** The words around another one, which tell what language it is meant to be in. */
export function around(view: EditorView, { from, to }: Token): string {
  const line = view.state.doc.lineAt(from);
  return `${line.text.slice(Math.max(0, from - line.from - 60), from - line.from)} ${line.text.slice(to - line.from, to - line.from + 60)}`;
}

/** Only the letters that differ are changed, so that the word keeps its form. */
export function putRight(view: EditorView, { from, to }: Token, right: string): void {
  const old = view.state.sliceDoc(from, to);
  const shortest = Math.min(old.length, right.length);
  let [start, end] = [0, 0];
  while (start < shortest && old[start] === right[start]) start++;
  while (end < shortest - start && old[old.length - 1 - end] === right[right.length - 1 - end]) end++;
  view.dispatch({
    changes: { from: from + start, to: to - end, insert: right.slice(start, right.length - end) },
    selection: { anchor: isInserting(view) ? from + right.length : from }, userEvent: 'input.spell', scrollIntoView: true,
  });
}
