// A document as LaTeX: to be saved, and to be set in type when a PDF is wanted.
import type { DocObject, RichDocument } from '../../shared/document';
import { t } from '../../shared/i18n';
import { BODY, isHeading, OBJECT, PAGE_BREAK, SOFT_BREAK, startsWithIndent, type Para } from '../../shared/rich';
import { plainText } from './docx-read';
import { cutFormulas } from './formula';
import { runs } from './html';
import { address, columnsOf, escapeLatex, guarded, headOf } from './latex';
import { descend, parseXml } from './xml';

export interface Typeface {
  name: string;
  /** Files that lie beside the text, without their ending. Otherwise the typeface has to be installed. */
  files?: Partial<Record<'regular' | 'bold' | 'italic' | 'boldItalic', string>>;
}
export interface LatexOptions {
  fonts?: Record<string, Typeface>;
  /** Where the pictures will be. */
  folder?: string;
}
export interface LatexText {
  latex: string;
  /** Pictures in the document: the part they come from, and what they are called here. */
  pictures: { part: string; name: string }[];
}

const CUTS = { regular: 'UprightFont', bold: 'BoldFont', italic: 'ItalicFont', boldItalic: 'BoldItalicFont' } as const;
const fontCommand = (command: string, { name, files }: Typeface): string => {
  if (!files) return `\\IfFontExistsTF{${name}}{${command}{${name}}}{}`;
  const cuts = (Object.keys(CUTS) as (keyof typeof CUTS)[]).filter((cut) => files[cut]);
  return `${command}{${files.regular}}[Path=./fonts/,Extension=.ttf,${cuts.map((cut) => `${CUTS[cut]}=${files[cut]}`).join(',')}]`;
};
/** The width of the lines on A4 with the usual margins, in points. */
const LINE = 453;
const HEADINGS = ['section', 'subsection', 'subsubsection', 'paragraph', 'subparagraph'];

export function documentToLatex(document: RichDocument, { fonts = {}, folder = '' }: LatexOptions = {}): LatexText {
  const { meta } = document;
  const lines = document.text.split('\n');
  const paras = lines.map((_, i) => document.lines[i] ?? BODY);
  const needs = new Set<string>();
  const families = new Map<string, string>();
  const pictures: LatexText['pictures'] = [];
  const notes = new Map<string, string>();
  for (const [part, data] of Object.entries(meta.parts ?? {})) {
    const kind = /(foot|end)notes\.xml$/.exec(part)?.[1];
    if (!kind) continue;
    for (const note of descend(parseXml(new TextDecoder().decode(data)))) if (/^w:(foot|end)note$/.test(note.name) && !note.attrs['w:type']) notes.set(`${kind}${note.attrs['w:id']}`, plainText(note).trim());
  }

  const objectLatex = (object: DocObject): string => {
    if (object.kind === 'note') {
      const [, kind] = /<w:(foot|end)noteReference/.exec(object.xml) ?? [];
      const said = notes.get(`${kind}${/w:id="([^"]+)"/.exec(object.xml)?.[1]}`);
      return said ? `\\footnote{${escapeLatex(said)}}` : '';
    }
    if (object.kind === 'image') {
      const relation = /r:(?:embed|link|id)="([^"]+)"/.exec(object.xml)?.[1];
      const part = relation && partOf(meta.parts ?? {}, relation);
      if (!part) return '';
      needs.add('graphicx');
      const known = pictures.find((picture) => picture.part === part);
      const name = known?.name ?? `${pictures.length + 1}.${/\.jpe?g$/i.test(part) ? 'jpg' : 'png'}`;
      if (!known) pictures.push({ part, name });
      return `\\includegraphics[width=${Math.min(1, (object.width ?? LINE / 2) / LINE).toFixed(2)}\\linewidth]{${folder ? `${folder}/` : ''}${name}}`;
    }
    if (object.rows) return tableLatex(object.rows);
    // What it is called here is not something to print.
    return object.kind === 'break' || object.label === t('word.object') ? '' : escapeLatex(object.label ?? '');
  };

  const inline = (from: number, to: number, plain = false): string => {
    let out = '';
    for (const { text, marks } of runs({ ...document, text: document.text }, from, to)) {
      const object = marks.find((m) => m.mark === 'object');
      if (object) {
        out += meta.objects[object.value] ? objectLatex(meta.objects[object.value]) : '';
        continue;
      }
      const [, before, inside, after] = /^([ \t]*)([\s\S]*?)([ \t]*)$/.exec(text.replaceAll(OBJECT, ''))!;
      if (!inside) {
        out += text.replace(/\t/g, '\\quad ');
        continue;
      }
      const code = marks.some((m) => m.mark === 'code');
      let latex = (code ? escapeLatex(inside) : textLatex(inside)).replaceAll(SOFT_BREAK, ' \\\\\n').replaceAll(PAGE_BREAK, '\\newpage ').replace(/\t/g, '\\quad ');
      // A new line has to have something before it.
      if (inside.startsWith(SOFT_BREAK) && !out.trim()) latex = `\\mbox{}${latex}`;
      const value = (mark: string) => marks.find((m) => m.mark === mark)?.value;
      if (code) latex = `\\texttt{${latex}}`;
      if (value('sup') !== undefined) latex = `\\textsuperscript{${latex}}`;
      if (value('sub') !== undefined) latex = `\\textsubscript{${latex}}`;
      if (value('strike') !== undefined) latex = `\\sout{${latex}}`;
      if (value('underline') !== undefined) latex = `\\uline{${latex}}`;
      if (/\\(sout|uline)\{/.test(latex)) needs.add('ulem');
      if (value('italic') !== undefined) latex = `\\emph{${latex}}`;
      if (value('bold') !== undefined && !plain) latex = `\\textbf{${latex}}`;
      const colour = value('color');
      if (colour) latex = `\\textcolor[HTML]{${colour.toUpperCase()}}{${latex}}`;
      if (value('highlight') !== undefined && inside.length < 60) latex = `\\colorbox{yellow!50}{${latex}}`;
      if (/\\(textcolor|colorbox)/.test(latex)) needs.add('xcolor');
      const size = Number(value('size'));
      if (size) latex = `{\\fontsize{${size}}{${(size * 1.2).toFixed(1)}}\\selectfont ${latex}}`;
      const font = value('font');
      if (font) {
        if (!families.has(font)) families.set(font, `\\foxyface${String.fromCharCode(65 + families.size)}`);
        latex = `{${families.get(font)} ${latex}}`;
      }
      const link = value('link');
      if (link && !link.startsWith('#')) latex = link.replace(/\/$/, '') === inside.replace(/\/$/, '') ? `\\url{${address(link)}}` : `\\href{${address(link)}}{${latex}}`;
      out += before.replace(/\t/g, '\\quad ') + latex + after;
    }
    return guarded(out);
  };

  // ---- a first heading that stands alone is the title of it all
  const starts: number[] = [];
  lines.reduce((pos, line) => (starts.push(pos), pos + line.length + 1), 0);
  const words = (i: number) => lines[i].replaceAll(OBJECT, '').trim();
  const first = lines.findIndex((line) => line.trim());
  const heads = paras.map((para, i) => (/^h\d$/.test(para.style) && words(i) ? Number(para.style[1]) : 0)).filter(Boolean);
  const titled = first >= 0 && (paras[first].style === 'title' || (paras[first].style === 'h1' && heads.length > 1 && heads.filter((n) => n === 1).length === 1));
  const top = titled && heads.length ? Math.min(...heads.slice(paras[first].style === 'title' ? 0 : 1)) : heads.length ? Math.min(...heads) : 1;

  const body: string[] = [];
  const kindOf = (para: Para): string => (para.list ? 'list' : para.style === 'quote' ? 'quote' : para.style === 'code' ? 'code' : para.align === 'center' || para.align === 'right' ? para.align : para.level ? `in${para.level}` : 'text');
  const lineLatex = (i: number, plain = false) => inline(starts[i], starts[i] + lines[i].length, plain).trim().replace(/(\s*\\\\)+$/, '');
  let title = '';
  let headed = false;
  for (let i = 0; i < lines.length; i++) {
    const para = paras[i];
    if (titled && i === first) {
      title = lineLatex(i, true);
      if (paras[i + 1]?.style === 'subtitle') title += ` \\\\ \\large ${lineLatex(++i, true)}`;
      body.push('\\maketitle', '');
      continue;
    }
    if (isHeading(para) && words(i)) {
      const level = para.style === 'title' ? 0 : para.style === 'subtitle' ? 1 : Number(para.style[1]) - top;
      body.push(`\\${HEADINGS[Math.max(0, Math.min(HEADINGS.length - 1, level))]}*{${lineLatex(i, true)}}`, '');
      headed = true;
      continue;
    }
    const kind = kindOf(para);
    // Everything of the same kind goes together.
    let end = i;
    while (end + 1 < lines.length && !isHeading(paras[end + 1]) && kindOf(paras[end + 1]) === kind && kind !== 'text') end++;
    const each = Array.from({ length: end - i + 1 }, (_, n) => i + n);
    if (kind === 'list') body.push(...listLatex(each.map((n) => ({ para: paras[n], text: lineLatex(n) }))), '');
    else if (kind === 'code') body.push('\\begin{verbatim}', ...each.map((n) => lines[n].replace(/\\end\{verbatim\}/g, '\\end {verbatim}')), '\\end{verbatim}', '');
    else if (kind === 'quote') body.push('\\begin{quote}', each.map(lineLatexOf).filter(Boolean).join('\n\n'), '\\end{quote}', '');
    else if (kind === 'center' || kind === 'right') body.push(`\\begin{${kind === 'center' ? 'center' : 'flushright'}}`, each.map(lineLatexOf).filter(Boolean).join('\n\n'), `\\end{${kind === 'center' ? 'center' : 'flushright'}}`, '');
    else if (kind.startsWith('in')) body.push(`\\begin{list}{}{\\leftmargin=${(Number(kind.slice(2)) * 3).toFixed(1)}em}`, ...each.map((n) => `  \\item ${lineLatex(n)}`), '\\end{list}', '');
    else {
      const text = lineLatex(i);
      const block = lines[i].trim() === OBJECT;
      if (!text) {
        // An empty line in a document is there to be seen.
        if (body.length && i < lines.length - 1 && body[body.length - 1] !== '\\bigskip') body.push('\\bigskip');
      } else if (text.startsWith('\\begin{longtable}')) {
        needs.add('longtable');
        body.push(text, '');
      } else if (block) body.push('\\begin{center}', text, '\\end{center}', '');
      else {
        // LaTeX starts all paragraphs further in, except the ones that come after a heading.
        const flush = meta.paragraphs === 'indent' && !headed && !startsWithIndent(paras, (n) => lines[n].length, i, 'indent');
        body.push(`${flush && !text.startsWith('\\[') ? '\\noindent ' : ''}${text}`, '');
      }
    }
    headed = false;
    i = end;
  }
  function lineLatexOf(n: number): string {
    return lineLatex(n);
  }

  const text = body.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const main = fonts[meta.font] ?? { name: meta.font };
  const more = [
    ...(needs.has('ulem') ? ['\\IfFileExists{ulem.sty}{\\usepackage[normalem]{ulem}}{\\let\\uline\\underline\\let\\sout\\relax}'] : []),
    '\\ifPDFTeX',
    ...[...families.values()].map((command) => `  \\newcommand${command}{}`),
    '\\else',
    `  ${fontCommand('\\setmainfont', main)}`,
    ...[...families].map(([name, command]) => `  \\newcommand${command}{}\n  ${fontCommand(`\\renewfontfamily${command}`, fonts[name] ?? { name })}`),
    '\\fi',
    ...(title ? ['', `\\title{${title}}`, '\\author{}', '\\date{}'] : []),
  ];
  const head = headOf({ text: title + text, size: meta.size, spaced: meta.paragraphs === 'space', packages: ['graphicx', 'longtable', 'xcolor'].filter((name) => needs.has(name)), more });
  return { latex: `${/^% !TEX/.test(head) ? '' : '% !TEX program = xelatex\n'}${head}\n\\begin{document}\n\n${text}\n\n\\end{document}\n`, pictures };
}

/** Text with formulas in it. */
const textLatex = (text: string): string => cutFormulas(text).map((part) => (part.formula ? part.text.replace(/^\$\$([\s\S]*)\$\$$/, '\\[$1\\]') : escapeLatex(part.text))).join('');

function listLatex(items: { para: Para; text: string }[]): string[] {
  const out: string[] = [];
  const open: string[] = [];
  const pad = () => '  '.repeat(open.length);
  const close = (to: number) => {
    while (open.length > to) {
      const kind = open.pop()!;
      out.push(`${pad()}\\end{${kind}}`);
    }
  };
  for (const { para, text } of items) {
    const kind = para.list === 'bullet' ? 'itemize' : 'enumerate';
    const depth = Math.min(3, Math.round(para.level ?? 0), open.length) + 1;
    close(depth);
    if (open.length === depth && open[depth - 1] !== kind) close(depth - 1);
    while (open.length < depth) {
      out.push(`${pad()}\\begin{${kind}}`);
      open.push(kind);
    }
    out.push(`${pad()}\\item ${/^\[/.test(text) ? '{}' : ''}${text}`);
  }
  close(0);
  return out;
}

function tableLatex(rows: string[][]): string {
  const columns = Math.max(1, ...rows.map((row) => row.length));
  const cells = rows.map((row) => Array.from({ length: columns }, (_, c) => textLatex((row[c] ?? '').replace(/[\u2028\s]+/g, ' ').replace(/\$\$/g, '$').trim())));
  const shape = columnsOf(cells);
  const line = (row: string[]) => `  ${/^[[*]/.test(row[0]) ? '{}' : ''}${row.join(' & ')} \\\\`;
  // One that does not fit on a page has to be another kind.
  const shares = [...shape.matchAll(/p\{([\d.]+)|l/g)].map((column) => Number(column[1] ?? 1) * 88);
  const kind = cells.reduce((sum, row) => sum + Math.max(...row.map((cell, c) => Math.ceil(Math.max(1, cell.length) / shares[c]))), 0) > 30 ? 'longtable' : 'tabular';
  return [`\\begin{${kind}}{${shape}}`, '  \\hline', ...cells.flatMap((row, i) => (i === 0 && rows.length > 1 ? [line(row), '  \\hline'] : [line(row)])), '  \\hline', `\\end{${kind}}`].join('\n');
}

function partOf(parts: Readonly<Record<string, Uint8Array>>, relation: string): string | undefined {
  for (const [path, data] of Object.entries(parts)) {
    if (!/^word\/_rels\/document[^/]*\.rels$/.test(path)) continue;
    const target = new RegExp(`<Relationship\\b[^>]*\\bId="${relation}"[^>]*>`).exec(new TextDecoder().decode(data))?.[0].match(/\bTarget="([^"]+)"/)?.[1];
    const part = target && (target.startsWith('/') ? target.slice(1) : `word/${target}`);
    if (part && parts[part]) return part;
  }
  return undefined;
}
