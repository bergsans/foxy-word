// The headings of a text, as in a table of contents.
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import { isHeading, OBJECT, PAGE_BREAK, SOFT_BREAK, type ParaStyle } from '../../shared/rich';
import { latexWords } from '../formats/latex-read';
import { closing, isTex } from './latex';
import { isRich, richField } from './richtext';

export interface Heading {
  /** Where its line begins. */
  at: number;
  /** 1 for the largest ones in this text. */
  level: number;
  text: string;
}

const STYLES: ParaStyle[] = ['title', 'subtitle', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'];
const COMMANDS = ['part', 'chapter', 'section', 'subsection', 'subsubsection', 'paragraph', 'subparagraph'];
const COMMAND = new RegExp(`^[ \\t]*\\\\(${COMMANDS.join('|')})\\*?(?:\\[[^\\]]*\\])?\\{`, 'gm');

/** Without the signs of Markdown. */
function asRead(source: string): string {
  let text = source.replace(/^\s*#+\s*|\s*#*\s*$/g, '').replace(/\n\s*[=-]+\s*$/, '').replace(/\[\^[^\]\s]+\]/g, '').replace(/!?\[([^\]]*)\](?:\([^)]*\)|\[[^\]]*\])/g, '$1');
  for (let before = ''; before !== text; ) [before, text] = [text, text.replace(/(?<![\\\p{L}\p{N}])(\*\*|__|\*|_|~~|==|`)(?=\S)(.+?)(?<=[^\s\\])\1(?![\p{L}\p{N}])/gu, '$2')];
  return text.replace(/\\([^\p{L}\p{N}\s])/gu, '$1').replace(/\s+/g, ' ').trim();
}

export function headingsOf(state: EditorState): Heading[] {
  const { doc } = state;
  const found: Heading[] = [];
  if (isRich(state)) {
    for (const [i, para] of state.field(richField).lines.entries()) {
      if (!isHeading(para)) continue;
      const { from, text } = doc.line(i + 1);
      found.push({ at: from, level: STYLES.indexOf(para.style), text: text.replace(new RegExp(`[${OBJECT}${PAGE_BREAK}]`, 'g'), '').replaceAll(SOFT_BREAK, ' ').trim() });
    }
  } else if (isTex(state)) {
    const text = doc.toString();
    for (const { index, 0: command, 1: name } of text.matchAll(COMMAND)) {
      const open = index + command.length - 1;
      found.push({ at: doc.lineAt(open).from, level: COMMANDS.indexOf(name), text: latexWords(text.slice(open + 1, Math.max(open, closing(text, open)))).replace(/\s+/g, ' ').trim() });
    }
  } else {
    (ensureSyntaxTree(state, doc.length, 1000) ?? syntaxTree(state)).iterate({ enter({ name, from, to }) {
      const level = /^(?:ATX|Setext)Heading(\d)$/.exec(name)?.[1];
      if (level) found.push({ at: doc.lineAt(from).from, level: Number(level), text: asRead(doc.sliceString(from, to)) });
      return !level;
    } });
  }
  const said = found.filter(({ text }) => text);
  const top = Math.min(...said.map(({ level }) => level));
  return said.map((heading) => ({ ...heading, level: heading.level - top + 1 }));
}

/** The part of the text that belongs to a heading, with the smaller ones under it. */
export const partOf = (all: Heading[], i: number, end: number): { from: number; to: number } => ({ from: all[i].at, to: all.find(({ at, level }) => at > all[i].at && level <= all[i].level)?.at ?? end });
