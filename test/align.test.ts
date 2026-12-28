import { history, undo } from '@codemirror/commands';
import { EditorSelection, EditorState, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { describe, expect, it } from 'vitest';
import { newMeta, type RichDocument } from '../src/shared/document';
import { BODY, type Align, type Para } from '../src/shared/rich';
import { align, alignmentAt } from '../src/renderer/editor/align';
import { latexMode } from '../src/renderer/editor/latex';
import { markdownMode } from '../src/renderer/editor/markdown';
import { movePast } from '../src/renderer/editor/move';
import { richField, richText } from '../src/renderer/editor/richtext';
import { alignedIn, alignedInLatex } from '../src/renderer/formats/aligned';
import { asForm, asMarkdown, clipFrom, forOthers } from '../src/renderer/formats/clip';
import { fromHtml, toHtml } from '../src/renderer/formats/html';
import { latexToMarkdown } from '../src/renderer/formats/latex-read';
import { documentToLatex } from '../src/renderer/formats/latex-write';
import { fromMarkdown, toMarkdown } from '../src/renderer/formats/markdown';

const meta = newMeta('ET Book', 'indent');
const div = (inside: string, how = 'center') => `<div align="${how}">\n\n${inside}\n\n</div>`;

/** `|` is where somebody is, or both ends of what is marked. */
function open(source: string, extensions: Extension): EditorView {
  const [before, middle, after] = source.split('|');
  return new EditorView({ state: EditorState.create({ doc: before + middle + (after ?? ''), selection: { anchor: before.length, head: after === undefined ? before.length : before.length + middle.length }, extensions: [history(), extensions] }) });
}
function stood(source: string, how: Align, extensions: Extension = markdownMode(true)): string {
  const view = open(source, extensions);
  const before = view.state.doc.toString();
  align(view, view.state.selection.ranges, how);
  const { main } = view.state.selection;
  const text = view.state.doc.toString();
  if (text !== before) undo(view);
  expect(view.state.doc.toString()).toBe(before);
  view.destroy();
  return main.empty ? `${text.slice(0, main.head)}|${text.slice(main.head)}` : text;
}

describe('what is aligned in Markdown', () => {
  const found = (text: string) => alignedIn(text).map(({ align: how, open: { to }, close: { from } }) => [how, text.slice(to, from).trim()]);
  it('is what stands between tags', () => {
    expect(found(`${div('A fox.')}\n\n${div('A badger.', 'right')}\n`)).toEqual([['center', 'A fox.'], ['right', 'A badger.']]);
    expect(found('<p align="center">A fox.</p>\n<h1 align=center>Hats</h1>\n<center>A hat</center>\n<p style="color: red; text-align: right">A coat</p>')).toEqual([['center', 'A fox.'], ['center', 'Hats'], ['center', 'A hat'], ['right', 'A coat']]);
    expect(found('<p align="center">\n  <img src="hat.png">\n</p>')).toEqual([['center', '<img src="hat.png">']]);
  });
  it('is not everything that looks like it', () => {
    expect(found('<div>\n\nA fox.\n\n</div>\n')).toEqual([]);
    expect(found(`<div align="center">\n\nThere is no end to it.\n`)).toEqual([]);
    expect(found(`\`\`\`html\n${div('A fox.')}\n\`\`\`\n`)).toEqual([]);
    expect(found(`~~~~\n~~~\n${div('A fox.')}\n~~~~\n${div('A badger.')}`)).toEqual([['center', 'A badger.']]);
    // One without an alignment is still one, and ends with its own tag.
    expect(found('<div align="right">\n\n<div>\n\nA fox.\n\n</div>\n\nA badger.\n\n</div>')).toEqual([['right', '<div>\n\nA fox.\n\n</div>\n\nA badger.']]);
  });
});

describe('aligning Markdown', () => {
  it('puts tags around a paragraph, and takes them away again', () => {
    const [plain, middle] = ['One.\n\nTw|o.\n\nThree.\n', `One.\n\n${div('Tw|o.')}\n\nThree.\n`];
    expect(stood(plain, 'center')).toBe(middle);
    expect(stood(middle, 'center')).toBe(plain);
    expect(stood(middle, 'left')).toBe(plain);
    expect(stood(middle, 'right')).toBe(`One.\n\n${div('Tw|o.', 'right')}\n\nThree.\n`);
    expect(stood(plain, 'left')).toBe(plain);
  });
  it('at the beginning and at the end of a text', () => {
    expect(stood('# Ha|ts', 'center')).toBe(`${div('# Ha|ts')}\n`);
    expect(stood('On|e.\n\n\n\nTwo.\n', 'right')).toBe(`${div('On|e.', 'right')}\n\nTwo.\n`);
    expect(stood(`${div('On|e.')}\n`, 'center')).toBe('On|e.\n');
    expect(stood(`---\ntitle: Hats\n---\nOn|e\nis here.`, 'center')).toBe(`---\ntitle: Hats\n---\n\n${div('On|e\nis here.')}\n`);
  });
  it('those that stand the same way share their tags', () => {
    expect(stood(`${div('One.')}\n\nTw|o.\n`, 'center')).toBe(`${div('One.\n\nTw|o.')}\n`);
    expect(stood(`On|e.\n\n${div('Two.')}\n\nThree.\n`, 'center')).toBe(`${div('On|e.\n\nTwo.')}\n\nThree.\n`);
    expect(stood(`${div('One.')}\n\nTw|o.\n\n${div('Three.')}\n`, 'center')).toBe(`${div('One.\n\nTw|o.\n\nThree.')}\n`);
    expect(stood('|One.\n\n- Two\n- Three\n\nFour|.\n\nFive.\n', 'right')).toBe(`${div('One.\n\n- Two\n- Three\n\nFour.', 'right')}\n\nFive.\n`);
  });
  it('one of several can stand another way', () => {
    const three = div('One.\n\nTw|o.\n\nThree.');
    expect(stood(three, 'right')).toBe(`${div('One.')}\n\n${div('Tw|o.', 'right')}\n\n${div('Three.')}\n`);
    expect(stood(three, 'left')).toBe(`${div('One.')}\n\nTw|o.\n\n${div('Three.')}\n`);
    expect(stood(`One.\n\n${div('Two.\n\nThree|.')}\n\n${div('Four.', 'right')}\n`, 'right')).toBe(`One.\n\n${div('Two.')}\n\n${div('Three|.\n\nFour.', 'right')}\n`);
  });
  it('works from the tags as well, and between them', () => {
    expect(stood(`<div ali|gn="center">\n\nOne.\n\nTwo.\n\n</div>\n`, 'center')).toMatch(/^\|?One\.\n\nTwo\.\n$/);
    expect(stood(`${div('One.\n|\nTwo.')}\n`, 'right')).toBe(`${div('One.\n|\nTwo.', 'right')}\n`);
    expect(stood('One.\n\n|\n\nTwo.\n', 'center')).toBe(`One.\n\n${div('|')}\n\nTwo.\n`);
    expect(stood('One.\n|\nTwo.\n', 'center')).toBe(`One.\n\n${div('|')}\n\nTwo.\n`);
    expect(stood(`One.\n\n${div('|')}\n\nTwo.\n`, 'center')).toBe('One.\n\n|\n\nTwo.\n');
  });
  it('HTML that has everything in it keeps its form', () => {
    expect(stood('<p align="center">A f|ox.</p>\n', 'right')).toBe('<p align="right">A f|ox.</p>\n');
    expect(stood('<p align="center">A f|ox.</p>\n', 'center')).toBe('A f|ox.\n');
    expect(stood('<h2 align="center">Ha|ts</h2>\n', 'left')).toBe('## Ha|ts\n');
    expect(stood('<center>A f|ox.</center>\n', 'right')).toBe('<div align="right">A f|ox.</div>\n');
    expect(stood('<p align="center">\n  <img src="h|at.png">\n</p>\n', 'center')).toBe('<p>\n  <img src="h|at.png">\n</p>\n');
  });
  it('other tags stay where they are', () => {
    const text = `<details>\n\nOn|e.\n\n</details>\n\n${div('Two.', 'right')}\n`;
    expect(stood(text, 'center')).toBe(`<details>\n\n${div('On|e.')}\n\n</details>\n\n${div('Two.', 'right')}\n`);
  });
  it('says how something stands', () => {
    const at = (source: string) => {
      const view = open(source, markdownMode(true));
      const how = alignmentAt(view.state);
      view.destroy();
      return how;
    };
    expect([at(div('A f|ox.')), at(`${div('A fox.')}\n\nA b|adger.`), at('<h1 align="right">Ha|ts</h1>')]).toEqual(['center', undefined, 'right']);
  });
  it('is not torn apart when something moves', () => {
    const moved = (source: string, times: number) => {
      const view = open(source, markdownMode(true));
      const went = movePast(view, times);
      const text = view.state.doc.toString();
      view.destroy();
      return went ? text : 'nowhere';
    };
    expect(moved(`On|e.\n\n${div('Two.')}\n\nThree.\n`, 1)).toBe(`${div('Two.')}\n\nOne.\n\nThree.\n`);
    expect(moved(`One.\n\n${div('Tw|o.')}\n\nThree.\n`, 1)).toBe(`One.\n\nThree.\n\n${div('Two.')}\n`);
    expect(moved(`One.\n\n${div('Tw|o.\n\nThree.')}\n\nFour.\n`, 1)).toBe(`One.\n\n${div('Three.\n\nTwo.')}\n\nFour.\n`);
    expect(moved(`${div('# Ha|ts')}\n\nOne.\n\n# Pipes\n\nTwo.\n`, 1)).toBe(`# Pipes\n\nTwo.\n\n${div('# Hats')}\n\nOne.\n`);
    expect(moved(`${div('# Ha|ts\n\nOne.\n\n# Pipes\n\nTwo.')}\n\n# Coats\n`, 1)).toBe('nowhere');
  });
});

describe('aligning LaTeX', () => {
  const tex = (source: string, how: Align) => stood(`\\begin{document}\n${source}\n\\end{document}\n`, how, latexMode()).slice(17, -16);
  it('puts an environment around a paragraph', () => {
    expect(tex('\nA fox\nw|ore one.\n\nA badger.', 'center')).toBe('\n\\begin{center}\nA fox\nw|ore one.\n\\end{center}\n\nA badger.');
    expect(tex('\n\\begin{center}\nA f|ox.\n\\end{center}\n', 'right')).toBe('\n\\begin{flushright}\nA f|ox.\n\\end{flushright}\n');
    expect(tex('\n\\begin{center}\nA f|ox.\n\\end{center}\n', 'center')).toBe('\nA f|ox.\n');
    // Both edges are straight unless something else is said.
    expect(tex('\nA f|ox.\n', 'left')).toBe('\n\\begin{flushleft}\nA f|ox.\n\\end{flushleft}\n');
    expect(tex('\n\\begin{flushleft}\nA f|ox.\n\\end{flushleft}\n', 'justify')).toBe('\nA f|ox.\n');
    expect(tex('\n|\n', 'center')).toBe('\n\\begin{center}\n|\n\\end{center}\n');
  });
  it('a heading is told by itself', () => {
    expect(tex('\\section*{Ha|ts}', 'center')).toBe('\\section*{\\centering Ha|ts}');
    expect(tex('\\section*{\\centering Ha|ts}', 'right')).toBe('\\section*{\\raggedleft Ha|ts}');
    expect(tex('\\section*{\\centering Ha|ts}', 'center')).toBe('\\section*{Ha|ts}');
  });
  it('nothing is done before the text begins', () => {
    expect(stood('\\docum|entclass{article}\n\\begin{document}\nA fox.\n\\end{document}\n', 'center', latexMode())).toBe('\\docum|entclass{article}\n\\begin{document}\nA fox.\n\\end{document}\n');
    expect(alignedInLatex('% \\begin{center}\n\\begin{flushright}\nA fox.\n\\end{flushright}').map(({ align: how }) => how)).toEqual(['right']);
  });
});

describe('aligning a text with form', () => {
  it('goes by paragraphs, and the same once more takes it away', () => {
    const view = open('Hats\nA f|ox.\nA bad|ger.', richText({ lines: [{ style: 'h1' }, { style: 'body', rest: '<w:keepNext/><w:jc w:val="distribute"/>' }, BODY], spans: [] }, meta));
    const how = () => view.state.field(richField).lines.map((para) => para.align);
    align(view, view.state.selection.ranges, 'center');
    expect(how()).toEqual([undefined, 'center', 'center']);
    expect(view.state.field(richField).lines[1].rest).toBe('<w:keepNext/>');
    align(view, view.state.selection.ranges, 'right');
    expect([how(), alignmentAt(view.state)]).toEqual([[undefined, 'right', 'right'], 'right']);
    view.dispatch({ selection: EditorSelection.single(0, 10) });
    align(view, view.state.selection.ranges, 'right');
    expect(how()).toEqual(['right', 'right', 'right']);
    align(view, view.state.selection.ranges, 'right');
    expect(how()).toEqual([undefined, undefined, 'right']);
    undo(view);
    expect(how()).toEqual(['right', 'right', 'right']);
    view.destroy();
  });
});

describe('alignment in other formats', () => {
  const center = (style: Para['style'] = 'body'): Para => ({ style, align: 'center' });
  const doc: RichDocument = {
    text: 'Hats\nBy a fox\nA fox wore one.\nYours, the fox\nOne\nTwo', spans: [{ from: 8, to: 11, mark: 'bold', value: '' }], meta,
    lines: [center('h1'), center(), BODY, { style: 'body', align: 'right' }, { style: 'body', list: 'bullet', align: 'right' }, { style: 'body', list: 'bullet', align: 'right' }],
  };
  const markdown = `${div('# Hats\n\nBy **a f**ox')}\n\nA fox wore one.\n\n${div('Yours, the fox\n\n- One\n- Two', 'right')}\n`;
  it('from and to Markdown', () => {
    expect(toMarkdown(doc)).toEqual({ text: markdown, lost: [] });
    const again = fromMarkdown(markdown, meta);
    expect([again.text, again.lines]).toEqual([doc.text, doc.lines.map((para) => (para.list ? { ...para, level: 0 } : para)).map(({ level, ...para }) => (level ? { ...para, level } : para))]);
    expect(toMarkdown(again).text).toBe(markdown);
    // A break between two scenes stands in the middle anyway.
    expect(toMarkdown({ ...doc, text: 'One\n* * *', lines: [BODY, center()], spans: [] }).text).toBe('One\n\n---\n');
  });
  it('from HTML in Markdown', () => {
    const read = (text: string) => {
      const { text: said, lines } = fromMarkdown(text, meta);
      return said.split('\n').map((line, i) => [line, lines[i].style, lines[i].align]);
    };
    expect(read('<h1 align="center">Hats</h1>\n\n<p align="right">\n  A <b>fox</b>\n  wore one.\n</p>\n\nThe end.')).toEqual([['Hats', 'h1', 'center'], ['A fox wore one.', 'body', 'right'], ['The end.', 'body', undefined]]);
    // The others stand as they are written.
    expect(read('<details>\n\nA fox.\n\n</details>')).toEqual([['<details>', 'body', undefined], ['A fox.', 'body', undefined], ['</details>', 'body', undefined]]);
  });
  it('from and to HTML', () => {
    expect(fromHtml(toHtml(doc)).lines).toEqual(doc.lines.map((para) => (para.list ? { ...para } : para)));
    expect(fromHtml('<center><h2>Hats</h2><p>One</p><p style="text-align:left">Two</p></center><p align="right">Three</p><table align="right"><tr><td>Four</td></tr></table>').lines.map((para) => para.align)).toEqual(['center', 'center', undefined, 'right', undefined]);
    expect(fromHtml('<div style="text-align: -webkit-center">One</div>').lines).toEqual([center()]);
  });
  it('from and to LaTeX', () => {
    const { latex } = documentToLatex({ ...doc, text: `${doc.text}\nPipes`, lines: [...doc.lines, { style: 'h1', align: 'right' }] });
    expect(latex).toContain('\\section*{\\centering Hats}');
    expect(latex).toContain('\\begin{center}\nBy \\textbf{a f}ox\n\\end{center}');
    expect(latex).toContain('\\begin{flushright}\nYours, the fox\n\\end{flushright}');
    expect(latex).toContain('\\section*{\\raggedleft Pipes}');
    const said = latexToMarkdown(latex);
    expect(said).toContain(div('# Hats'));
    expect(said).toContain(div('By **a f**ox'));
    expect(said).toContain(div('Yours, the fox', 'right'));
    expect(said).toContain(div('# Pipes', 'right'));
    // That is where tables stand.
    expect(latexToMarkdown('\\begin{center}\\begin{tabular}{ll}a & b \\\\ c & d\\end{tabular}\\end{center}')).toBe('| a | b |\n| --- | --- |\n| c | d |\n');
  });
  it('comes along when something is copied', () => {
    const clip = clipFrom({ text: 'Hats\nA fox', html: '<h1 style="text-align:center">Hats</h1><p>A fox</p>' });
    expect(asForm(clip)?.lines).toEqual([center('h1'), BODY]);
    expect(asMarkdown(clip, { before: '', after: '' })).toBe(`${div('# Hats')}\n\nA fox`);
    expect(forOthers({ text: `${div('A fox')}\n`, markdown: { midway: false } }).html).toContain('<p style="text-align:center">A fox</p>');
  });
});
