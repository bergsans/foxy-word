import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { newMeta } from '../src/shared/document';
import { findPlace, placeIn } from '../src/shared/place';
import { BODY, type Para } from '../src/shared/rich';
import { latexMode } from '../src/renderer/editor/latex';
import { markdownMode } from '../src/renderer/editor/markdown';
import { headingsOf, partOf } from '../src/renderer/editor/outline';
import { richText } from '../src/renderer/editor/richtext';

describe('the headings of a text', () => {
  const said = (state: EditorState) => headingsOf(state).map(({ level, text, at }) => `${'  '.repeat(level - 1)}${text} | ${state.doc.lineAt(at).number}`);
  it('finds them in Markdown, and leaves the signs out', () => {
    const doc = '---\ntitle: # not this\n---\n\n## The *old* tavern\n\nText.\n\n### With [a link](https://x.y/z_a), `code` and snake_case_here ###\n\n```\n# nor this\n```\n\nUnderlined **twice**\n--------------------\n\n> ## In a quote[^1]\n\n# \\*Stars\\*\n';
    const state = EditorState.create({ doc, extensions: markdownMode(true) });
    expect(said(state)).toEqual(['  The old tavern | 5', '    With a link, code and snake_case_here | 9', '  Underlined twice | 15', '  In a quote | 18', '*Stars* | 20']);
  });
  it('finds them in DOC', () => {
    const lines: Para[] = [{ style: 'title' }, BODY, { style: 'h1' }, { style: 'h2' }, { style: 'h1' }, BODY];
    const doc = 'The hat\nA text.\nOne\nOne and a half\n\nThe end.';
    const state = EditorState.create({ doc, extensions: richText({ lines, spans: [] }, newMeta('ET Book', 'indent')) });
    expect(said(state)).toEqual(['The hat | 1', '    One | 3', '      One and a half | 4']);
  });
  it('finds them in LaTeX', () => {
    const doc = String.raw`\documentclass{article}
\begin{document}
\section{On \emph{hats} and
  pipes}\label{sec:hats}
Text.
%\section{Not this}
  \subsection*[Short]{A longer one}
\section{}
\end{document}
`;
    expect(said(EditorState.create({ doc, extensions: latexMode() }))).toEqual(['On hats and pipes | 3', '  A longer one | 7']);
  });
  it('knows what belongs to each of them', () => {
    const state = EditorState.create({ doc: '# A\n\none\n\n## B\n\ntwo\n\n# C\n\nthree\n', extensions: markdownMode(true) });
    const all = headingsOf(state);
    expect(all.map((_, i) => partOf(all, i, state.doc.length)).map(({ from, to }) => state.sliceDoc(from, to))).toEqual(['# A\n\none\n\n## B\n\ntwo\n\n', '## B\n\ntwo\n\n', '# C\n\nthree\n']);
  });
});

describe('where somebody was', () => {
  const text = Array.from({ length: 40 }, (_, i) => `Paragraph ${i + 1} is about the hat.`).join('\n\n');
  const at = text.indexOf('Paragraph 20') + 5;
  const slices = (whole: string) => ({ sliceString: (from: number, to: number) => whole.slice(from, to) });
  const place = placeIn(slices(text), at);
  it('is the same place when nothing has changed', () => {
    expect(findPlace(text, place)).toBe(at);
    expect(findPlace('', placeIn(slices(''), 0))).toBe(0);
  });
  it('is found by its words when the text has changed before it, or right there', () => {
    expect(findPlace(`New words.\n\n${text}`, place)).toBe(at + 12);
    expect(findPlace(text.slice(200), place)).toBe(at - 200);
    expect(findPlace(text.replace('Paragraph 20 is', 'Paragraph 20, so they say, is'), place)).toBe(at);
    // The nearest, when the same words stand in several places.
    expect(findPlace(`x${text}${text}`, place)).toBe(at + 1);
  });
  it('is as far down as before when the words are gone, and never outside', () => {
    expect(findPlace('a'.repeat(5000), place)).toBe(at);
    expect(findPlace('Short.', place)).toBe(6);
  });
});
