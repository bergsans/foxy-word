import { readFileSync } from 'node:fs';
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { beforeAll, describe, expect, it } from 'vitest';
import { layoutToLatex, pageAt } from '../src/renderer/formats/latex';
import { analyse, type Layout, type Page, type Piece } from '../src/renderer/formats/layout';
import { readPdf } from '../src/renderer/formats/pdf-read';
import { setLanguage } from '../src/shared/i18n';

const body = (latex: string) => latex.slice(latex.indexOf('\\begin{document}'));

describe('an article, in two columns', () => {
  let latex = '';
  let layout: Layout;
  beforeAll(async () => {
    setLanguage('en');
    const task = getDocument({ data: new Uint8Array(readFileSync('test/fixtures/article.pdf')), fontExtraProperties: true, verbosity: 0 });
    const read = await readPdf(await task.promise, OPS as unknown as Record<string, number>);
    layout = analyse(read.pages);
    latex = layoutToLatex(layout, { title: read.title, author: read.author, paper: [read.pages[0].width, read.pages[0].height], folder: 'article-pictures' });
    await task.destroy();
  });

  it('has its title, its names and its sections', () => {
    expect(latex).toContain('\\title{The fox and the key}\n\\author{Robin Fox}\n\\date{December 2026}');
    expect(latex).toContain('\\begin{abstract}\nSomeone had stolen the Esc key.');
    expect(latex.match(/\\(sub)*section\*?\{.*\}/g)).toEqual(['\\section{Introduction}', '\\subsection{What the fox knew}', '\\section{Method}', '\\section{Results}', '\\section{Discussion}']);
  });
  it('keeps emphasis, links and notes where they were', () => {
    expect(latex).toContain('pipe tobacco.\\footnote{The smell has been examined by a badger.} It was \\emph{not} the first time, and \\textbf{nobody} was surprised.');
    expect(latex).toContain('\\url{https://neovim.io/}, and in what is written about \\href{https://www.vim.org/}{the older one}.');
    expect(latex).toContain('take it back with \\texttt{u}');
  });
  it('understands lists, tables, formulas and quotes', () => {
    expect(latex).toContain('\\begin{enumerate}\n  \\item We asked the fox.\n  \\item We asked the squirrel, who blamed the fox.\n  \\item We waited until it stopped raining.\n\\end{enumerate}');
    expect(latex).toContain('\\begin{tabular}{lrr}\n  Key & Before & After \\\\\n  Esc & 1 & 0 \\\\');
    expect(latex).toContain('$x_{t+1} = x_{t} - n$ for all $t \\geq 0$');
    expect(latex).toContain('\\begin{quote}\nWrite slowly');
  });
  it('reads one column after the other, and joins words that were divided', () => {
    expect(body(latex)).toContain('The investigation went on for three rainy days. Everybody who had been near the desk was questioned, even the lamp.');
    expect(latex.indexOf('Introduction')).toBeLessThan(latex.indexOf('Method'));
  });
  it('leaves out what is only there because of the paper', () => {
    expect(body(latex)).not.toContain('Notes on hats');
  });
  it('knows which page everything came from, and where the picture was', () => {
    expect(latex).toMatch(/\\includegraphics\[width=0\.\d+\\linewidth\]\{article-pictures\/2-1\.png\}/);
    expect(latex).toContain('\\usepackage[a5paper,left=16mm,top=25mm,right=16mm,bottom=16mm]{geometry}');
    expect(pageAt(latex.slice(0, latex.indexOf('Introduction')).split('\n'))).toBe(1);
    expect(pageAt(latex.slice(0, latex.indexOf('Discussion')).split('\n'))).toBe(2);
    expect(layout.empty).toEqual([]);
  });
});

/** Lines of text on a page, for what is hard to find in a real file. */
const face = { name: 'Serif', bold: false, italic: false, mono: false, math: false };
let run = 0;
const line = (text: string, y: number, about: Partial<Piece> & { bold?: boolean } = {}): Piece => ({ text, x: 72, y, width: text.length * 5, size: 10, face: { ...face, bold: !!about.bold }, run: run++, ...about });
const page = (pieces: Piece[]): Page => ({ width: 595, height: 842, pieces, pictures: [] });
const words = (from: number, count: number) => Array.from({ length: count }, (_, i) => `word${from + i}`).join(' ');
const paragraph = (from: number, y: number, rows = 6): Piece[] => Array.from({ length: rows }, (_, i) => line(words(from + i * 12, 12).padEnd(88, 'x').slice(0, 88), y + i * 12));
const text = (pages: Page[]) => body(layoutToLatex(analyse(pages), { paper: [595, 842] }));

describe('what stands at the edge of a page', () => {
  it('is left out when it follows the pages', () => {
    const said = text([1, 2, 3].map((n) => page([line(n % 2 ? `The hat ${n + 6}` : `${n + 6} The fox`, 50), ...paragraph(n * 100, 90), ...paragraph(n * 100 + 50, 180)])));
    expect(said).not.toMatch(/The hat|The fox/);
    expect(said).toContain('word100');
  });
  it('stays when it is a heading with a number', () => {
    const said = text(['Hats', 'Keys', 'Rain'].map((name, i) => page([line(`${i + 1} ${name}`, 50, { bold: true, size: 12 }), ...paragraph(i * 100, 90), ...paragraph(i * 100 + 50, 180)])));
    for (const name of ['Hats', 'Keys', 'Rain']) expect(said).toContain(`\\section{${name}}`);
  });
  it('stays when it is the last row of a table', () => {
    const table = (first: number) => Array.from({ length: 20 }, (_, i) => [line(`${first + i}`, 100 + i * 16), line(`Fee number ${first + i}`, 100 + i * 16, { x: 160 }), line(`${50 + i}`, 100 + i * 16, { x: 480 })]).flat();
    const said = text([page(table(100)), page(table(200)), page(table(300))]);
    for (const row of [119, 219, 319]) expect(said).toContain(`Fee number ${row}`);
  });
});

describe('rows of dots', () => {
  const dots = '.'.repeat(60);
  it('make a list of contents when the headings are in the text', () => {
    const chapters = ['The auction', 'The squirrel', 'The badger', 'The lamp'];
    const said = text([page(chapters.map((name, i) => line(`${name} ${dots} ${i + 2}`, 100 + i * 14))), ...chapters.map((name, i) => page([line(name, 80, { size: 16, bold: true }), ...paragraph(i * 100, 120), ...paragraph(i * 100 + 50, 210)]))]);
    expect(said.match(/\\tableofcontents/g)).toHaveLength(1);
    expect(said).not.toContain('dotfill');
    for (const name of chapters) expect(said).toContain(`{${name}}`);
  });
  it('are kept when there is a price at the end of them', () => {
    const said = text([page([...paragraph(0, 80), ...['A hat', 'A pipe', 'A key', 'A lamp'].map((name, i) => line(`${name} ${dots} ${(i + 1) * 150}`, 200 + i * 14))])]);
    expect(said).not.toContain('tableofcontents');
    for (const [name, price] of [['A hat', 150], ['A pipe', 300], ['A key', 450], ['A lamp', 600]]) expect(said).toMatch(new RegExp(`${name} ?\\\\dotfill ?(& )?${price}`));
  });
});

describe('text from a typewriter', () => {
  const mono = { face: { ...face, name: 'Courier', mono: true } };
  const typed = (from: number, y: number, rows = 6) => paragraph(from, y, rows).map((piece) => ({ ...piece, ...mono }));
  it('is a text, when everything is written on it', () => {
    const said = text([page([...typed(0, 80), ...typed(100, 170)]), page([...typed(200, 80), ...typed(300, 170)])]);
    expect(said).not.toMatch(/verbatim|texttt/);
    expect(said).toContain('word200');
  });
  it('is code, when the rest is not', () => {
    const said = text([page([...paragraph(0, 80), ...paragraph(100, 170), ...paragraph(200, 260), line('if (hat) {', 350, mono), line('wear(hat);', 362, { ...mono, x: 82 }), line('}', 374, mono)])]);
    expect(said).toContain('\\begin{verbatim}\nif (hat) {\n  wear(hat);\n}\n\\end{verbatim}');
  });
});

describe('text in two sizes', () => {
  it('does not turn the larger one into headings', () => {
    const large = (from: number, y: number) => Array.from({ length: 5 }, (_, i) => line(words(from + i * 10, 10).padEnd(75, 'x').slice(0, 75), y + i * 14, { size: 11.5, width: 440 }));
    const said = text([page([line('A heading', 60, { size: 16, bold: true }), ...large(0, 90), ...large(50, 180)]), page([...paragraph(100, 60, 18), ...paragraph(400, 300, 18)])]);
    expect(said).toContain('\\maketitle\n\nword0 word1');
    expect(said).not.toMatch(/\\(sub)*(section|paragraph)/);
  });
});
