import { history, undo } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { describe, expect, it } from 'vitest';
import { newMeta } from '../src/shared/document';
import type { Para, Rich } from '../src/shared/rich';
import { latexMode } from '../src/renderer/editor/latex';
import { markdownMode } from '../src/renderer/editor/markdown';
import { movePast } from '../src/renderer/editor/move';
import { richField, richText } from '../src/renderer/editor/richtext';

/** `|` is where somebody is, or both ends of what is marked. */
function moved(source: string, times: number, extensions = markdownMode(true)): string {
  const [before, middle, after] = source.split('|');
  const doc = before + middle + (after ?? '');
  const view = new EditorView({ state: EditorState.create({ doc, selection: { anchor: before.length, head: after === undefined ? before.length : before.length + middle.length }, extensions: [history(), extensions] }) });
  const went = movePast(view, times);
  const { main } = view.state.selection;
  const text = view.state.doc.toString();
  const said = main.empty ? `${text.slice(0, main.head)}|${text.slice(main.head)}` : `${text.slice(0, main.from)}|${text.slice(main.from, main.to)}|${text.slice(main.to)}`;
  if (went) undo(view);
  expect(view.state.doc.toString()).toBe(doc);
  view.destroy();
  return went ? said : 'nowhere';
}

describe('moving a paragraph in Markdown', () => {
  it('changes places with the next one, and the empty lines stay between them', () => {
    expect(moved('One\nis| here.\n\n\nTwo.\n\nThree.\n', 1)).toBe('Two.\n\n\nOne\nis| here.\n\nThree.\n');
    expect(moved('One.\n\nTwo.\n\nThr|ee.\n', -1)).toBe('One.\n\nThr|ee.\n\nTwo.\n');
    expect(moved('One.\n\nTwo.\n\nThr|ee.', -2)).toBe('Thr|ee.\n\nOne.\n\nTwo.');
    expect(moved('One|.\n\nTwo.\n\nThree.', 9)).toBe('Two.\n\nThree.\n\nOne|.');
    expect(moved('|One.\n\nTwo.', 1)).toBe('Two.\n\n|One.');
    expect(moved('One.\n\nTwo.|', -1)).toBe('Two.|\n\nOne.');
  });
  it('stops at the ends, and does nothing on an empty line', () => {
    expect(moved('O|ne.\n\nTwo.\n', -1)).toBe('nowhere');
    expect(moved('One.\n\nTwo|.\n', 1)).toBe('nowhere');
    expect(moved('One.\n|\nTwo.\n', 1)).toBe('nowhere');
    expect(moved('---\ntitle: x\n---\n\nO|ne.\n', -1)).toBe('nowhere');
  });
  it('takes several along when they are marked', () => {
    expect(moved('# A\n\n|# B\n\nText.|\n\n# C\n', -1)).toBe('|# B\n\nText.|\n\n# A\n\n# C\n');
    expect(moved('One.\n\n|Two.\n|\nThree.\n', 1)).toBe('One.\n\nThree.\n\n|Two.|\n');
  });
  it('goes past whole lists, quotations and tables', () => {
    expect(moved('Te|xt.\n\n- one\n- two\n\n  more\n\nEnd.\n', 1)).toBe('- one\n- two\n\n  more\n\nTe|xt.\n\nEnd.\n');
    expect(moved('```\na\n\nb\n```\n\nTe|xt.\n', -1)).toBe('Te|xt.\n\n```\na\n\nb\n```\n');
    expect(moved('| a | b |\n|---|---|\n| 1 | 2 |\n\nTe§xt.\n'.replaceAll('|', '¦').replace('§', '|'), -1).replace('|', '§').replaceAll('¦', '|')).toBe('Te§xt.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n');
  });
  it('moves one item within its list, and the numbers stay in order', () => {
    expect(moved('1. o|ne\n2. two\n3. three\n', 1)).toBe('1. two\n2. o|ne\n3. three\n');
    expect(moved('1. one\n|2. two\n', -1)).toBe('|1. two\n2. one\n');
    expect(moved('- one\n  - inner a\n  - inner| b\n- two\n', -1)).toBe('- one\n  - inner| b\n  - inner a\n- two\n');
    expect(moved('- one\n  - inner a\n- tw|o\n', -1)).toBe('- tw|o\n- one\n  - inner a\n');
    expect(moved('- one\n\n- tw|o\n\nText.\n', 1)).toBe('nowhere');
    // The only one there is takes the list along.
    expect(moved('- on|ly\n\nText.\n', 1)).toBe('Text.\n\n- on|ly\n');
    expect(moved('> qu|oted\n\nText.\n', 1)).toBe('Text.\n\n> qu|oted\n');
    expect(moved('> one\n>\n> tw|o\n', -1)).toBe('> tw|o\n>\n> one\n');
  });
  it('keeps apart what would run together', () => {
    expect(moved('Te|xt:\n- one\n- two\n', 1)).toBe('- one\n- two\n\nTe|xt:\n');
    expect(moved('# Head\nTe|xt.\n\nMore.\n', -1)).toBe('Te|xt.\n# Head\n\nMore.\n');
    expect(moved('One.\n# Head\nTw|o.\n', -1)).toBe('One.\n\nTw|o.\n# Head\n');
  });
});

describe('moving a paragraph in LaTeX', () => {
  const tex = (source: string, times: number) => moved(source, times, latexMode());
  const inside = (text: string) => `\\documentclass{article}\n\\begin{document}\n${text}\n\\end{document}\n`;
  it('stays inside the document', () => {
    expect(tex(inside('One|.\n\nTwo.'), 1)).toBe(inside('Two.\n\nOne|.'));
    expect(tex(inside('One|.\n\nTwo.'), -1)).toBe('nowhere');
    expect(tex(inside('One.\n\nTw|o.'), 1)).toBe('nowhere');
    expect(tex(inside('\\section{A}\nOne|.\n\nTwo.'), -1)).toBe(inside('One|.\n\\section{A}\n\nTwo.'));
  });
  it('goes past an environment, and stays in the one that it is in', () => {
    const quote = '\\begin{quote}\nFirst.\n\nSecond.\n\\end{quote}';
    expect(tex(inside(`One|.\n\n${quote}`), 1)).toBe(inside(`${quote}\n\nOne|.`));
    expect(tex(inside(`${quote.replace('Second', 'Sec|ond')}\n\nOne.`), 1)).toBe('nowhere');
    expect(tex(inside(`${quote.replace('Second', 'Sec|ond')}\n\nOne.`), -1)).toBe(inside('\\begin{quote}\nSec|ond.\n\nFirst.\n\\end{quote}\n\nOne.'));
    expect(tex(inside(`${quote.replace('begin', 'beg|in')}\n\nOne.`), 1)).toBe(inside(`One.\n\n${quote.replace('begin', 'beg|in')}`));
    // Alone in it.
    expect(tex(inside('One.\n\n\\begin{figure}\n\\include|graphics{a}\n\\end{figure}'), -1)).toBe(inside('\\begin{figure}\n\\include|graphics{a}\n\\end{figure}\n\nOne.'));
  });
  it('moves an item together with what belongs to it', () => {
    const list = (items: string) => inside(`\\begin{itemize}\n${items}\n\\end{itemize}`);
    expect(tex(list('\\item o|ne\n  \\begin{itemize}\n  \\item inner\n  \\end{itemize}\n\\item two\n  goes on'), 1)).toBe(list('\\item two\n  goes on\n\\item o|ne\n  \\begin{itemize}\n  \\item inner\n  \\end{itemize}'));
    expect(tex(list('\\item one\n\\item two\n\n  mo|re'), -1)).toBe(list('\\item two\n\n  mo|re\n\\item one'));
  });
});

describe('moving a paragraph in DOC', () => {
  const lines: Para[] = [{ style: 'h1' }, { style: 'body' }, { style: 'quote' }, { style: 'body', align: 'center' }];
  const doc = 'Head\n\nA quotation\nThe middle';
  const rich: Rich = {
    lines, spans: [
      { from: 0, to: 4, mark: 'italic', value: '' }, { from: 6, to: 7, mark: 'bold', value: '' }, { from: 6, to: 6, mark: 'anchor', value: 'b1' }, { from: 17, to: 17, mark: 'anchor', value: 'b2' },
      { from: 14, to: 21, mark: 'underline', value: '' }, { from: 28, to: 28, mark: 'anchor', value: 'b3' },
    ],
  };
  const begin = (at: number) => new EditorView({ state: EditorState.create({ doc, selection: { anchor: at }, extensions: [history(), richText(rich, newMeta('ET Book', 'indent'))] }) });
  const seen = (view: EditorView) => ({
    text: view.state.doc.toString(), styles: view.state.field(richField).lines.map((para) => para.align ?? para.style),
    marks: view.state.field(richField).spans.map(({ from, to, mark, value }) => (mark === 'anchor' ? `${value} at ${from}` : `${mark} ${view.state.sliceDoc(from, to)}`)).sort(),
  });
  it('takes its form along, and gives it back', () => {
    const view = begin(8);
    const before = seen(view);
    expect(movePast(view, -1)).toBe(true);
    expect(view.state.selection.main.head).toBe(2);
    expect(seen(view)).toEqual({ text: 'A quotation\n\nHead\nThe middle', styles: ['quote', 'body', 'h1', 'center'], marks: ['b1 at 0', 'b2 at 11', 'b3 at 28', 'bold A', 'italic Head', 'underline \nThe', 'underline ion'] });
    undo(view);
    expect(seen(view)).toEqual(before);
    expect(movePast(view, 1)).toBe(true);
    expect(seen(view)).toEqual({ text: 'Head\n\nThe middle\nA quotation', styles: ['h1', 'body', 'center', 'quote'], marks: ['b1 at 17', 'b2 at 28', 'b3 at 16', 'bold A', 'italic Head', 'underline \n', 'underline The', 'underline ion'] });
    undo(view);
    expect(seen(view)).toEqual(before);
    view.destroy();
  });
});
