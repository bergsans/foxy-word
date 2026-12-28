import { readFileSync } from 'node:fs';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { describe, expect, it } from 'vitest';
import { newMeta } from '../src/shared/document';
import { originIn, originOf } from '../src/renderer/beside';
import { suggestName } from '../src/renderer/document';
import { closing, isTex, latexFormatter, latexMode } from '../src/renderer/editor/latex';
import { readDocx } from '../src/renderer/formats/docx-read';
import { cutFormulas, formulaAt } from '../src/renderer/formats/formula';
import { beginningOf, columnsOf, escapeLatex, headOf, isBlank, isWhole, newLatex, spansToLatex, tongueOf } from '../src/renderer/formats/latex';
import { latexToMarkdown, latexWords } from '../src/renderer/formats/latex-read';
import { documentToLatex } from '../src/renderer/formats/latex-write';
import { fromMarkdown } from '../src/renderer/formats/markdown';
import { bare, nearest } from '../src/renderer/formats/words';

const meta = newMeta('ET Book', 'indent');
const write = (markdown: string) => documentToLatex(fromMarkdown(markdown, meta)).latex;
const body = (markdown: string) => {
  const latex = write(markdown);
  return latex.slice(latex.indexOf('\\begin{document}') + 16, latex.lastIndexOf('\\end{document}')).trim();
};

describe('a new document in LaTeX', () => {
  const inside = (text: string) => `\\documentclass{article}\n\\begin{document}\n${text}\\end{document}\n`;
  it('has everything but the text, and an empty line for it', () => {
    const latex = newLatex();
    expect(isWhole(latex)).toBe(true);
    expect(isBlank(latex)).toBe(true);
    const { above, at } = beginningOf(latex)!;
    expect(latex.slice(above)).toBe('\\begin{document}\n\n\n\n\\end{document}\n');
    expect(latex.slice(at - 2, at + 2)).toBe('\n\n\n\n');
    expect(isBlank(`${latex.slice(0, at)}Räv${latex.slice(at)}`)).toBe(false);
  });
  it('begins where there is something to read', () => {
    const begins = (text: string) => inside(text).slice(beginningOf(inside(text))!.at);
    expect(begins('\n% Page 1\n\nThe fox.\n')).toMatch(/^The fox/);
    // Nothing should be written in a comment.
    expect(begins('\n% Page 1\n\n')).toBe('\n\\end{document}\n');
    expect(begins('')).toBe('\\end{document}\n');
    expect(beginningOf('\\section{A chapter}')).toBeUndefined();
  });
  it('knows a chapter from a whole document, and an empty one from one with text', () => {
    expect(isWhole('% \\documentclass{article}\n\\section{One}')).toBe(false);
    expect(isWhole('% Original: a.pdf\n  \\documentclass[a4paper]{book}')).toBe(true);
    expect(isBlank(inside('% nothing yet\n\n'))).toBe(true);
    expect(isBlank(inside('\\maketitle\n'))).toBe(false);
    // A row of these is common, and should not take the rest of the day.
    expect(isBlank(inside(`${'%'.repeat(200)} ${'% '.repeat(200)}`))).toBe(false);
  });
  it('gets its name from what it is about', () => {
    const named = (latex: string) => suggestName(EditorState.create({ doc: latex, extensions: latexMode() }));
    expect(named(inside('\n\\section{The fox and the key}\n\nSomeone had stolen Esc.\n'))).toBe('The fox and the key');
    expect(named(`\\documentclass{article}\n\\title{A hat}\n${inside('Text.\n')}`)).toBe('A hat');
    expect(named(newLatex())).toBe('Utan namn');
  });
  it('says what to do on the empty line until something is written there', () => {
    const view = new EditorView({ state: EditorState.create({ doc: newLatex(), extensions: latexMode('Write here.') }) });
    expect(view.dom.querySelector('.cm-placeholder')?.textContent).toBe('Write here.');
    view.dispatch({ changes: { from: beginningOf(view.state.doc.toString())!.at, insert: 'Räv' } });
    expect(view.dom.querySelector('.cm-placeholder')).toBeNull();
    view.destroy();
  });
  it('can be told that the PDF it was taken from has another name now', () => {
    const latex = `% Original: räven.pdf\n${inside('Text.\n')}`;
    const { from, to } = originIn(latex)!;
    expect(originOf(`${latex.slice(0, from)}räven-original.pdf${latex.slice(to)}`)).toBe('räven-original.pdf');
    expect(originIn(inside('Text.\n'))).toBeUndefined();
  });
});

describe('text in LaTeX', () => {
  it('means what it says, whatever is in it', () => {
    expect(escapeLatex('100 % & #1 {_^~\\} $5')).toBe('100 \\% \\& \\#1 \\{\\_\\textasciicircum{}\\textasciitilde{}\\textbackslash{}\\} \\$5');
    expect(escapeLatex('“Räv” – 5 € … 10\u00a0kr')).toBe('“Räv” – 5 € … 10~kr');
    expect(escapeLatex('a → b ≤ α')).toBe('a $\\rightarrow$ b $\\leq$ $\\alpha$');
    expect(escapeLatex('--flag and ---')).toBe('-{}-flag and -{}-{}-');
  });
  it('lets LaTeX draw the rows of dots and the lines to write on', () => {
    expect(escapeLatex(`A hat ${'.'.repeat(80)} 150`)).toBe('A hat \\dotfill 150');
    expect(escapeLatex(`Name: ${'_'.repeat(20)}`)).toBe('Name: \\rule{10em}{0.4pt}');
    expect(escapeLatex('And so on...')).toBe('And so on...');
  });
  it('does not take a bracket after a new line for a measure', () => {
    expect(spansToLatex([{ text: 'one' }, { text: '', break: true }, { text: '[3] two' }])).toBe('one \\\\\n{}[3] two');
  });
  it('knows which language it is in', () => {
    expect(tongueOf('Det var en gång en räv som inte hade någon hatt och det var en skam för hela skogen.')).toBe('swedish');
    expect(tongueOf('Once upon a time there was a fox and the hat was in the shop with the others.')).toBe('english');
    expect(headOf({ text: 'Привет, лиса' })).toMatch(/^% !TEX program = xelatex/);
    expect(headOf({ text: 'Hello, räv' })).not.toContain('!TEX');
  });
  it('makes room for long texts in tables', () => {
    expect(columnsOf([['a', 'b'], ['1', '2']], ['l', 'r'])).toBe('lr');
    expect(columnsOf([['1', 'x'.repeat(300), '50']], ['r', 'l', 'r'])).toMatch(/^rp\{0\.\d+\\linewidth\}r$/);
  });
});

describe('a document as LaTeX', () => {
  it('has a title, headings and emphasis', () => {
    expect(write('# The fox\n\nHe was *not* **there**.\n\n## Later\n\nMore.')).toContain('\\title{The fox}');
    expect(body('# The fox\n\nHe was *not* **there**.\n\n## Later\n\nMore.')).toBe('\\maketitle\n\n\\noindent He was \\emph{not} \\textbf{there}.\n\n\\section*{Later}\n\nMore.');
  });
  it('has lists inside lists', () => {
    expect(body('- a\n  - b\n- c\n\n1. d\n2. e')).toBe('\\begin{itemize}\n  \\item a\n  \\begin{itemize}\n    \\item b\n  \\end{itemize}\n  \\item c\n\\end{itemize}\n\\begin{enumerate}\n  \\item d\n  \\item e\n\\end{enumerate}');
  });
  it('has quotes, code, links and tables', () => {
    expect(body('> Slowly.')).toBe('\\begin{quote}\nSlowly.\n\\end{quote}');
    expect(body('```\nif (a) { b = 100 % c }\n```')).toBe('\\begin{verbatim}\nif (a) { b = 100 % c }\n\\end{verbatim}');
    expect(body('See [Vim](https://www.vim.org/a_b?c=1%20d#e).')).toContain('\\href{https://www.vim.org/a_b?c=1\\%20d\\#e}{Vim}');
    expect(body('| Key | Now |\n| --- | --- |\n| Esc | 0 |')).toBe('\\begin{center}\n\\begin{tabular}{ll}\n  \\hline\n  Key & Now \\\\\n  \\hline\n  Esc & 0 \\\\\n  \\hline\n\\end{tabular}\n\\end{center}');
  });
  it('lets formulas through, and leaves prices alone', () => {
    expect(body('Then $x^2 + y_1 = \\alpha$ and $n$.')).toContain('Then $x^2 + y_1 = \\alpha$ and $n$.');
    expect(body('$$\\frac{a}{b}$$')).toBe('\\[\\frac{a}{b}\\]');
    expect(body('It costs $5 or $6, `$x$`.')).toContain('It costs \\$5 or \\$6, \\texttt{\\$x\\$}.');
  });
  it('asks for the typefaces that lie beside it, or the ones that are there', () => {
    const document = fromMarkdown('Text.', meta);
    expect(documentToLatex(document).latex).toContain('\\IfFontExistsTF{ET Book}{\\setmainfont{ET Book}}{}');
    expect(documentToLatex(document, { fonts: { 'ET Book': { name: 'ET Book', files: { regular: 'ETBook-regular', italic: 'ETBook-italic' } } } }).latex).toContain('\\setmainfont{ETBook-regular}[Path=./fonts/,Extension=.ttf,UprightFont=ETBook-regular,ItalicFont=ETBook-italic]');
  });
  it('brings the pictures of a Word file', () => {
    const { latex, pictures } = documentToLatex(readDocx(new Uint8Array(readFileSync('test/fixtures/libre.docx'))), { folder: 'pictures' });
    expect(latex).toMatch(/\\end\{document\}\n$/);
    for (const { name, bytes } of pictures) {
      expect(latex).toContain(`{pictures/${name}}`);
      expect(bytes.length).toBeGreaterThan(50);
    }
  });
});

describe('LaTeX as Markdown', () => {
  const read = (text: string) => latexToMarkdown(`\\begin{document}\n${text}\n\\end{document}`).trim();
  it('is what it was before', () => {
    const markdown = '# The fox\n\nHe was *not* **there**, but `u` is. See [Vim](https://www.vim.org).\n\n## Later\n\n- a\n  - b\n- c\n\n1. d\n2. e\n\n> Slowly.\n\n| Key | Now |\n| --- | --- |\n| Esc | 0 |\n\n```\nb = 100 % c\n```\n\nThen $x^2 = \\alpha$.';
    expect(latexToMarkdown(write(markdown)).trim()).toBe(markdown);
  });
  it('keeps the notes, there and back', () => {
    const markdown = 'He had a hat.[^1] It was small.\n\n[^1]: Bought *at an auction*, for 5 %.\n\n    From a squirrel.\n';
    const latex = write(markdown);
    expect(latex).toContain('He had a hat.\\footnote{Bought \\emph{at an auction}, for 5 \\%.\n\nFrom a squirrel.} It was small.');
    expect(latexToMarkdown(latex)).toBe(markdown);
  });
  it('knows the signs, and what is left out', () => {
    expect(read("``Hello,'' it said --- and 5\\,\\% \\& more \\ldots{} % a remark\nof caf\\'e and r\\\"av")).toBe('“Hello,” it said — and 5\u202f% & more … of café and räv');
    expect(read('A\\label{a} note.\\footnote{Below.} See~\\ref{a}.')).toBe('A note.[^1] See\u00a0[a].\n\n[^1]: Below.');
    expect(read('One.\\footnote{\\emph{First}.\n\nMore.} Two.\\footnote{Second.}')).toBe('One.[^1] Two.[^2]\n\n[^1]: *First*.\n\n    More.\n\n[^2]: Second.');
  });
  it('understands what others have written', () => {
    expect(read('\\section{One}\n\\begin{description}\n\\item[Fox] red\n\\item[Badger] grey\n\\end{description}')).toBe('# One\n\n- **Fox** red\n- **Badger** grey');
    expect(read('\\begin{equation}\\label{e} a = \\frac{b}{c} \\end{equation}')).toBe('$$a = \\frac{b}{c}$$');
    expect(read('\\newcommand{\\fox}[1]{F#1}\\vspace{2cm}Text.')).toBe('Text.');
  });
  it('does not fall over what is broken', () => {
    for (const text of ['\\begin{itemize} \\item a', '{{{', '}}}', '\\', '$a', '\\textbf{', '\\begin{', '\\end{x}', '\\[ a', '\\verb|a', '\\item', '\\begin{tabular}{l} a & b']) expect(typeof read(text)).toBe('string');
  });
  it('counts the words that will be read', () => {
    expect(latexWords('\\usepackage{x}\n\\begin{document}\\section{One two} three \\textbf{four} % five\n').match(/[a-z]+/gi)).toEqual(['One', 'two', 'three', 'four']);
  });
});

describe('formulas in a line', () => {
  it('are told from money', () => {
    expect(cutFormulas('a $x$ b $y^2$').map((part) => part.formula)).toEqual([false, true, false, true]);
    expect(cutFormulas('US$100 and AU$ too, $5 to $10')).toHaveLength(1);
    expect(formulaAt('$x$ and', 0)).toBe('$x$');
    expect(formulaAt('$100 and that$ is', 0)).toBeUndefined();
    expect(formulaAt('$a}$', 0)).toBeUndefined();
  });
});

describe('the way between a text and a page', () => {
  it('goes by the letters', () => {
    const page = bare('sympa- thetic badger, “the” ﬁrst badger');
    expect(page.text).toBe('sympatheticbadgerthefirstbadger');
    expect(nearest(page, bare('\\emph{Badger}').text.slice(4), 0)).toBe(11);
    expect(nearest(page, 'badger', 30)).toBe(25);
    expect(nearest(page, 'squirrel', 0)).toBeUndefined();
  });
});

describe('writing LaTeX', () => {
  const view = (doc: string, from = 0, to = from) => new EditorView({ state: EditorState.create({ doc, selection: { anchor: from, head: to }, extensions: latexMode() }) });
  it('finds the brace that closes', () => {
    expect(closing('\\a{b{c}\\}d}e', 2)).toBe(10);
    expect(closing('{a', 0)).toBe(-1);
  });
  it('puts commands around what is marked, and takes them away', () => {
    const it = view('one two three', 4, 7);
    expect(isTex(it.state)).toBe(true);
    latexFormatter.inline(it, [{ from: 4, to: 7 }], 'bold');
    expect(it.state.doc.toString()).toBe('one \\textbf{two} three');
    latexFormatter.inline(it, [{ from: 12, to: 15 }], 'bold');
    expect(it.state.doc.toString()).toBe('one two three');
    expect(latexFormatter.missing('highlight')).toBeTruthy();
    expect(latexFormatter.missing('italic')).toBeUndefined();
  });
  it('makes headings, quotes and lists', () => {
    const it = view('A line');
    latexFormatter.block(it, [{ from: 0, to: 6 }], 'h1');
    expect(it.state.doc.toString()).toBe('\\section{A line}');
    latexFormatter.block(it, [{ from: 0, to: 16 }], 'bullet');
    expect(it.state.doc.toString()).toBe('\\begin{itemize}\n  \\item A line\n\\end{itemize}');
    latexFormatter.block(it, [{ from: 0, to: it.state.doc.length }], 'body');
    expect(it.state.doc.toString()).toBe('A line');
  });
});
