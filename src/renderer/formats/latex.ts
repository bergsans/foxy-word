// Writes LaTeX: the text of a PDF, as layout.ts has understood it, and what else is to be set.
// Whatever goes in, what comes out can be run through LaTeX.
import { t } from '../../shared/i18n';
import type { Layout, Span } from './layout';

const PLAIN: Record<string, string> = { '\\': '\\textbackslash{}', '{': '\\{', '}': '\\}', $: '\\$', '&': '\\&', '#': '\\#', '%': '\\%', _: '\\_', '^': '\\textasciicircum{}', '~': '\\textasciitilde{}', '\u00a0': '~', '\u00ad': '\\-', '\u2011': '-', '\u202f': '\\,', '\u2009': '\\,', '\u2003': ' ', '\u2002': ' ' };

const GREEK = 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho varsigma sigma tau upsilon phi chi psi omega'.split(' ');
/** Signs that only exist in formulas, and what they are called there. */
export const SIGNS: Record<string, string> = {
  ...Object.fromEntries(GREEK.map((name, i) => [String.fromCharCode(0x3b1 + i), name === 'omicron' ? 'o' : `\\${name}`])),
  Γ: '\\Gamma', Δ: '\\Delta', Θ: '\\Theta', Λ: '\\Lambda', Ξ: '\\Xi', Π: '\\Pi', Σ: '\\Sigma', Υ: '\\Upsilon', Φ: '\\Phi', Ψ: '\\Psi', Ω: '\\Omega', ϕ: '\\phi', φ: '\\varphi', ϵ: '\\epsilon', ε: '\\varepsilon', ϑ: '\\vartheta', ϱ: '\\varrho', ϖ: '\\varpi', '\u2126': '\\Omega', '\u2206': '\\Delta', '\u00b5': '\\mu',
  '−': '-', '∓': '\\mp', '∗': '*', '∘': '\\circ', '∙': '\\cdot', '⋅': '\\cdot', '≤': '\\leq', '≥': '\\geq', '⩽': '\\leq', '⩾': '\\geq', '≠': '\\neq', '≈': '\\approx', '≡': '\\equiv', '∼': '\\sim', '≃': '\\simeq', '≅': '\\cong', '∝': '\\propto', '≪': '\\ll', '≫': '\\gg', '≺': '\\prec', '≻': '\\succ',
  '∞': '\\infty', '∂': '\\partial', '∇': '\\nabla', '∑': '\\sum', '∏': '\\prod', '∫': '\\int', '∮': '\\oint', '√': '\\surd ', '∈': '\\in', '∉': '\\notin', '∋': '\\ni', '⊂': '\\subset', '⊃': '\\supset', '⊆': '\\subseteq', '⊇': '\\supseteq', '∪': '\\cup', '∩': '\\cap', '∅': '\\emptyset', '∀': '\\forall', '∃': '\\exists', '∧': '\\wedge', '∨': '\\vee', '¬': '\\neg',
  '→': '\\rightarrow', '←': '\\leftarrow', '↔': '\\leftrightarrow', '⇒': '\\Rightarrow', '⇐': '\\Leftarrow', '⇔': '\\Leftrightarrow', '↦': '\\mapsto', '↑': '\\uparrow', '↓': '\\downarrow', '⟨': '\\langle', '⟩': '\\rangle', '〈': '\\langle', '〉': '\\rangle', '⌊': '\\lfloor', '⌋': '\\rfloor', '⌈': '\\lceil', '⌉': '\\rceil', '‖': '\\|', '∥': '\\parallel', '⊥': '\\perp', '∠': '\\angle',
  '⊕': '\\oplus', '⊗': '\\otimes', '⊙': '\\odot', '±': '\\pm', '×': '\\times', '÷': '\\div', '·': '\\cdot', 'ℓ': '\\ell', 'ℏ': '\\hbar', 'ℜ': '\\Re', 'ℑ': '\\Im', 'ℵ': '\\aleph', '′': "'", '″': "''", '…': '\\ldots', '⋯': '\\cdots', '⋮': '\\vdots', '⋱': '\\ddots', '△': '\\triangle', '◦': '\\circ', '★': '\\star', '⋆': '\\star', '♯': '\\sharp', '♭': '\\flat',
};
/** What every LaTeX can print as it stands: Western letters, and the signs that writers use. */
// eslint-disable-next-line no-irregular-whitespace
const EASY = /(?![ĦħĸĿŀŉŦŧſ])[\x20-\x7e¡-¬®-ſƒȘ-țˆ˜‐–—―‘’‚“”„†‡•…‰‹›€™ẞ]/;

/** Rows of dots and lines to write on. LaTeX draws them as long as there is room. */
const LEADERS = /(?:\.[ \u00a0]?){6,}|(?:…[ \u00a0]?){3,}|_{5,}|[-–—]{6,}/g;
const leader = (row: string): string => (/^[.…]/.test(row) ? '\\dotfill ' : `\\rule${row[0] === '_' ? '' : '[0.5ex]'}{${Math.min(30, Math.round(row.length * 0.5))}em}{0.4pt}`);

/** Text as text, whatever is in it. */
export function escapeLatex(text: string): string {
  const rows = text.match(LEADERS);
  if (rows) return text.split(LEADERS).map((part, i) => escapeLatex(part) + (rows[i] ? leader(rows[i]) : '')).join('');
  let out = '';
  for (const char of text) {
    if (char < ' ' && !/\s/.test(char)) continue;
    if (PLAIN[char] !== undefined) out += PLAIN[char];
    else if (EASY.test(char)) out += char;
    else if (SIGNS[char] !== undefined && char !== '\u00b5') out += `$${SIGNS[char]}$`;
    else if (/[\ue000-\uf8ff\ufffe\uffff]/.test(char)) continue; // Signs that only one typeface knows.
    else out += char;
  }
  // Signs next to each other are one formula. Quotation marks may not become others.
  return out.replace(/\$\$/g, ' ').replace(/''/g, "'{}'").replace(/``/g, '`{}`').replace(/-(?=-)/g, '-{}');
}
/** The columns of a table. Long texts have to be allowed to go on below. */
export function columnsOf(rows: string[][], align: string[] = []): string {
  const count = Math.max(1, ...rows.map((row) => row.length));
  const said = (cell = '') => cell.replace(/\\[a-zA-Z]+\*?(\{[\d.]+(em|pt)\})*|[{}$\\]/g, '').length;
  const widths = Array.from({ length: count }, (_, c) => Math.max(...rows.map((row) => said(row[c]))));
  const room = 88;
  if (widths.reduce((a, b) => a + b, 0) + count * 2 <= room) return widths.map((_, c) => align[c] ?? 'l').join('');
  const wide = widths.filter((width) => width > 16);
  if (!wide.length) return widths.map((_, c) => align[c] ?? 'l').join('');
  const rest = Math.max(room * 0.3, room - count * 2 - widths.filter((width) => width <= 16).reduce((a, b) => a + b, 0));
  const all = wide.reduce((a, b) => a + Math.sqrt(b), 0);
  return widths.map((width, c) => (width > 16 ? `p{${((Math.sqrt(width) / all) * (rest / room)).toFixed(2)}\\linewidth}` : (align[c] ?? 'l'))).join('');
}
/** Whether an ordinary LaTeX from before Unicode can do it. */
export const isEasy = (latex: string): boolean => [...latex].every((char) => EASY.test(char) || /\s/.test(char));

function mathOf(spans: Span[]): string {
  let out = '';
  let open: Span['shift'];
  for (const span of spans) {
    if (span.shift !== open) {
      if (open) out += '}';
      if (span.shift) out += `${out && !/^\s*$/.test(out) ? '' : '{}'}${span.shift === 'up' ? '^' : '_'}{`;
      open = span.shift;
    }
    for (const char of span.text) {
      const sign = SIGNS[char];
      if (sign) out += /[a-zA-Z]$/.test(sign) ? `${sign} ` : sign;
      else if (/[{}$&#%_]/.test(char)) out += `\\${char}`;
      else if (char === '\\') out += '\\backslash ';
      else if (char === '^' || char === '~') out += `\\text{${PLAIN[char]}}`;
      else if (char === '\u00a0') out += ' ';
      else if (/[\ue000-\uf8ff]/.test(char)) continue;
      else out += char.charCodeAt(0) < 0x7f ? char : /\p{L}/u.test(char) ? `\\text{${char}}` : EASY.test(char) ? `\\text{${char}}` : '';
    }
  }
  if (open) out += '}';
  // Two raised things after each other would be an error.
  return out.replace(/\}(\s*)\^\{/g, '}$1{}^{').replace(/\}(\s*)_\{/g, (_, space: string) => `}${space}_{`).replace(/(_\{[^{}]*\})(\s*)_\{/g, '$1$2{}_{').replace(/ {2,}/g, ' ').trim();
}

/** The formulas in a line of text begin and end with something that only formulas have. */
function withMath(spans: Span[]): (Span | { formula: Span[] })[] {
  const out: (Span | { formula: Span[] })[] = [];
  const glue = (s: Span) => !s.note && !s.break && !s.bold && !s.link && (s.math || (!!s.shift && s.text.trim().length < 9) || /^[\s\d()[\]+\-−=<>/|.,;:*'·×±]*$/.test(s.text));
  for (let i = 0; i < spans.length; i++) {
    if (!spans[i].math) {
      out.push(spans[i]);
      continue;
    }
    let [from, to] = [i, i];
    while (to + 1 < spans.length && glue(spans[to + 1])) to++;
    while (to > i && !spans[to].math && !spans[to].shift && !/[\d)\]]\s*$/.test(spans[to].text)) to--;
    const before = out[out.length - 1];
    // "(1 −" stands before the first letter, and belongs to it.
    if (before && 'text' in before && !before.shift) {
      const tail = /(?:^|\s)([\d()[\]+\-−=<>/|]+\s*)$/.exec(before.text);
      if (tail && glue({ text: tail[1] })) {
        before.text = before.text.slice(0, before.text.length - tail[1].length);
        out.push({ formula: [{ text: tail[1] }, ...spans.slice(from, to + 1)] });
        from = -1;
      }
    }
    if (from >= 0) out.push({ formula: spans.slice(from, to + 1) });
    i = to;
    // "t ≥ 0, which": the number belongs to the formula, and the words do not.
    const said = out[out.length - 1];
    const next = spans[to + 1];
    const number = next && !next.note && !next.break && !next.shift && /^\s*\d+(?:[.,]\d+)?(?=$|[\s.,;:)])/.exec(next.text);
    if (number && 'formula' in said && /[=<>≤≥≠≈+−×·∈]\s*$/.test(said.formula.map((s) => s.text).join(''))) {
      said.formula = [...said.formula, { text: number[0] }];
      spans = [...spans.slice(0, to + 1), { ...next, text: next.text.slice(number[0].length) }, ...spans.slice(to + 2)];
    }
  }
  return out;
}

const COMMANDS = [['caps', 'textsc'], ['mono', 'texttt'], ['italic', 'emph'], ['bold', 'textbf']] as const;
export function spansToLatex(spans: Span[], usual: Partial<Span> = {}, note = 'footnote'): string {
  let out = '';
  for (const part of withMath(spans)) {
    if ('formula' in part) {
      const text = part.formula.map((s) => s.text).join('');
      const math = mathOf(part.formula);
      if (math) out += `${/^\s/.test(text) && !/\s$/.test(out) ? ' ' : ''}$${math}$${/\s$/.test(text) ? ' ' : ''}`;
      continue;
    }
    if (part.break) {
      out = `${out.trimEnd()} \\\\\n`;
      continue;
    }
    if (part.note) {
      out = `${out.trimEnd()}\\${note}{${spansToLatex(part.note)}}`;
      continue;
    }
    // Spaces stay outside, where they can still be the end of a line.
    const [, before, inside, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(part.text)!;
    if (!inside) {
      out += part.text ? ' ' : '';
      continue;
    }
    let latex = escapeLatex(inside);
    const bare = part.link && part.link.replace(/^mailto:|\/$/g, '') === inside.replace(/\/$/, '');
    if (part.shift) latex = `\\text${part.shift === 'up' ? 'superscript' : 'subscript'}{${latex}}`;
    for (const [look, command] of COMMANDS) if (part[look] && !usual[look]) latex = `\\${command}{${latex}}`;
    if (part.link) latex = bare && /^https?:/.test(part.link) ? `\\url{${address(part.link)}}` : `\\href{${address(part.link)}}{${latex}}`;
    out += (before ? ' ' : '') + latex + (after ? ' ' : '');
  }
  return guarded(out.replace(/ {2,}/g, ' ').trim());
}
/** A bracket or a star right after a new line would be about how far down the line is. */
export const guarded = (latex: string): string => latex.replace(/(\\\\\s*)(?=[[*])/g, '$1{}');
export const address = (url: string): string => encodeURI(decodeSafely(url)).replace(/[%#]/g, '\\$&').replace(/[{}\\](?![%#])/g, '');
const decodeSafely = (url: string): string => {
  try {
    return decodeURI(url);
  } catch {
    return url;
  }
};

// ---------------------------------------------------------------- the head of a document

const TONGUES: [babel: string, words: RegExp][] = [
  ['swedish', /\b(och|att|det|som|inte|är|för|på|med|till|av|den|jag|har|ett)\b/gi], ['english', /\b(the|and|of|to|in|is|that|for|with|as|was|are|this|it)\b/gi],
  ['danish', /\b(og|at|det|som|ikke|er|til|på|med|af|den|jeg|har|et|blev)\b/gi], ['norsk', /\b(og|å|det|som|ikke|er|til|på|med|av|den|jeg|har|et|ble)\b/gi],
  ['ngerman', /\b(und|der|die|das|nicht|ist|zu|mit|von|den|ein|eine|auf|für|sich)\b/gi], ['french', /\b(et|le|la|les|des|est|dans|pour|que|une|un|sur|pas|avec|du)\b/gi],
  ['spanish', /\b(y|el|la|los|las|que|en|es|para|una|un|con|del|por|no)\b/gi], ['finnish', /\b(ja|on|ei|se|että|oli|hän|mutta|kun|ovat|joka|tai|myös)\b/gi],
];
/** The language decides where words may be divided. */
export function tongueOf(text: string): string {
  const some = text.slice(0, 30000);
  const [best] = TONGUES.map(([name, words]) => [name, some.match(words)?.length ?? 0] as const).sort((a, b) => b[1] - a[1]);
  return best[1] > 3 ? best[0] : 'english';
}

/** A small LaTeX does not have everything, and most of it can be done without. */
const ifThere = (file: string, then: string): string => `\\IfFileExists{${file}}{${then}}{}`;

export interface Head {
  /** The kind of document. */
  kind?: 'article' | 'report';
  /** What is in it decides which kind of LaTeX is needed, and the language if nobody has said which it is. */
  text: string;
  tongue?: string;
  /** Points: the size of the text and of the paper, and the white around it (left, top, right, bottom). */
  size?: number;
  paper?: [width: number, height: number];
  margins?: [number, number, number, number];
  columns?: boolean;
  spaced?: boolean;
  packages?: string[];
  /** Lines that go in as they are, such as the choice of typeface. */
  more?: string[];
}
const PAPERS: [name: string, width: number, height: number][] = [['a4paper', 595, 842], ['letterpaper', 612, 792], ['a5paper', 420, 595], ['b5paper', 499, 709], ['legalpaper', 612, 1008]];
export function headOf({ kind = 'article', text, tongue = tongueOf(text), size = 11, paper = [595, 842], margins, spaced, packages = [], more = [] }: Head): string {
  const easy = isEasy(text);
  const [width, height] = paper;
  const known = PAPERS.find(([, w, h]) => Math.abs(w - width) < 4 && Math.abs(h - height) < 4)?.[0];
  const mm = (points: number) => `${Math.max(12, Math.round(points / 2.835))}mm`;
  const geometry = [known ?? `paperwidth=${mm(width)},paperheight=${mm(height)}`, ...(margins ? ['left', 'top', 'right', 'bottom'].map((side, i) => `${side}=${mm(Math.min(margins[i], (i % 2 ? height : width) * 0.3))}`) : ['margin=25mm'])].join(',');
  const standard = [10, 11, 12].reduce((a, b) => (Math.abs(b - size) < Math.abs(a - size) ? b : a));
  return [
    ...(easy ? [] : ['% !TEX program = xelatex']),
    `\\documentclass[${standard}pt${kind === 'report' ? ',openany' : ''}]{${kind}}`,
    `\\usepackage[${geometry}]{geometry}`,
    `\\usepackage{${['amsmath', ...packages, 'iftex'].join(',')}}`,
    '\\ifPDFTeX',
    '  \\usepackage[T1]{fontenc}',
    `  ${ifThere('lmodern.sty', '\\usepackage{lmodern}')}`,
    '\\else',
    '  \\usepackage{fontspec}',
    // The usual typeface has only Western letters.
    ...(easy ? [] : ['  \\newcommand\\foxyfont[1]{\\ifdefined\\foxyfound\\else\\IfFontExistsTF{#1}{\\setmainfont{#1}\\def\\foxyfound{}}{}\\fi}', ...worldFonts(text).map((name) => `  \\foxyfont{${name}}`)]),
    '\\fi',
    // Quotation marks are quotation marks, and nothing that the language has made up.
    ifThere(`${tongue}.ldf`, `\\usepackage[${tongue},shorthands=off]{babel}`),
    ...(spaced ? ['\\setlength{\\parindent}{0pt}', '\\setlength{\\parskip}{0.6\\baselineskip}'] : []),
    '\\usepackage[hidelinks]{hyperref}',
    ...more,
    '',
  ].join('\n');
}
function worldFonts(text: string): string[] {
  if (/[\u3040-\u30ff]/.test(text)) return ['Hiragino Mincho ProN', 'Yu Mincho', 'Noto Serif CJK JP', 'IPAMincho'];
  if (/[\uac00-\ud7af]/.test(text)) return ['AppleMyungjo', 'Batang', 'Noto Serif CJK KR'];
  if (/[\u4e00-\u9fff]/.test(text)) return ['Songti SC', 'SimSun', 'Noto Serif CJK SC'];
  return ['Times New Roman', 'CMU Serif', 'Liberation Serif', 'DejaVu Serif', 'FreeSerif'];
}

/** Everything but the text, and an empty line for it. */
export const newLatex = (): string => `${headOf({ text: '', tongue: t('pdf.babel') })}\n\\begin{document}\n\n\n\n\\end{document}\n`;
/** Where the text begins, and the line above it that is still for LaTeX. */
export function beginningOf(latex: string): { above: number; at: number } | undefined {
  const start = /\\begin\{document\}[ \t]*\n(?:\s*\n|%.*\n)*/.exec(latex);
  if (!start) return undefined;
  const at = start.index + start[0].length;
  // Without any text it is one of the empty lines, with room on both sides if there is any.
  const empty = latex.startsWith('\\end{document}', at) && at - start.index > 17;
  return { above: start.index, at: !empty ? at : latex[at - 3] === '\n' ? at - 2 : at - 1 };
}
/** A chapter that belongs to something larger cannot be set on its own. */
export const isWhole = (latex: string): boolean => /^[^%\n]*\\document(?:class|style)\b/m.test(latex);
/** There is no text in it yet. */
export const isBlank = (latex: string): boolean => /\\begin\{document\}(?:\s|%[^\n]*\n)*\\end\{document\}/.test(latex) || !latex.trim();

// ---------------------------------------------------------------- the text of a PDF

const SECTIONS = ['section', 'subsection', 'subsubsection', 'paragraph'];
const CHAPTERS = ['chapter', 'section', 'subsection', 'subsubsection'];
export const pageMark = (page: number): string => `% ${t('pdf.page', { number: page })}`;
/** Which page of the PDF a line of the text came from. */
export function pageAt(lines: Iterable<string>): number | undefined {
  let found: number | undefined;
  for (const line of lines) {
    const mark = /^% \p{L}+ (\d+)$/u.exec(line);
    if (mark) found = Number(mark[1]);
  }
  return found;
}

export function layoutToLatex(layout: Layout, about: { title?: string; author?: string; paper: [number, number]; folder?: string }): string {
  const { blocks } = layout;
  const body: string[] = [];
  const packages = new Set<string>();
  const head: { title?: string; author?: string; date?: string } = {};
  const lists: { kind: 'bullet' | 'number'; count: number }[] = [];
  const closeLists = (to = 0) => {
    while (lists.length > to) body.push(`${'  '.repeat(lists.length - 1)}\\end{${lists.pop()!.kind === 'bullet' ? 'itemize' : 'enumerate'}}`);
  };
  /** Whether there are numbers further out. */
  const inside = (depth: number) => lists.slice(0, depth).some((list) => list.kind === 'number');
  const paragraph = (text: string) => body.push(text, '');
  const sections = layout.chapters ? CHAPTERS : SECTIONS;
  const counters = [0, 0, 0];
  let page = 0;
  let abstract = false;
  const endAbstract = () => {
    if (abstract) {
      if (body[body.length - 1] === '') body.pop();
      body.push('\\end{abstract}', '');
    }
    abstract = false;
  };

  blocks.forEach((block, i) => {
    if (block.kind !== 'item' && lists.length) {
      closeLists();
      body.push('');
    }
    if (block.page > page) {
      page = block.page;
      if (body.length && body[body.length - 1] !== '' && !lists.length) body.push('');
      body.push(pageMark(page));
    }
    switch (block.kind) {
      case 'title': {
        head.title = spansToLatex(block.spans, { bold: true }, 'thanks');
        // Under the title, the names and the date.
        for (let n = i + 1; n < blocks.length && n < i + 5; n++) {
          const next = blocks[n];
          if (next.kind !== 'text' || next.align !== 'center' || next.page !== block.page) break;
          const text = spansToLatex(next.spans, {}, 'thanks');
          if (/\b(19|20)\d\d\b/.test(text) && text.length < 40) head.date = text;
          else head.author = head.author ? `${head.author} \\\\ ${text}` : text;
          (next as { taken?: boolean }).taken = true;
        }
        body.push('\\maketitle', '');
        break;
      }
      case 'heading': {
        endAbstract();
        const text = spansToLatex(block.spans);
        if (/^(abstract|sammanfattning|zusammenfassung|résumé)$/i.test(text) && ['quote', 'text'].includes(blocks[i + 1]?.kind)) {
          body.push('\\begin{abstract}');
          abstract = true;
          break;
        }
        const level = Math.max(1, Math.min(sections.length, block.level));
        // Numbers are left to LaTeX when it would come to the same ones.
        let star = '*';
        let shown = text;
        if (block.number) {
          const next = counters.slice(0, 3);
          if (level <= 3) {
            next[level - 1]++;
            next.fill(0, level);
          }
          if (level <= 3 && next.slice(0, level).join('.') === block.number) {
            star = '';
            next.forEach((n, at) => (counters[at] = n));
          } else shown = `${block.label ?? block.number} ${text}`;
        }
        paragraph(`\\${sections[level - 1]}${star}{${shown}}`);
        break;
      }
      case 'contents':
        if (!body.includes('\\tableofcontents')) paragraph('\\tableofcontents');
        break;
      case 'item': {
        endAbstract();
        // One step at a time: a list inside a list has to hang on something.
        const depth = Math.min(3, Math.max(0, block.level), lists.length);
        while (lists.length > depth + 1) closeLists(lists.length - 1);
        if (lists.length === depth + 1 && lists[depth].kind !== block.list) closeLists(depth);
        const number = Number(/\d+/.exec(block.label)?.[0] ?? NaN);
        while (lists.length < depth + 1) {
          body.push(`${'  '.repeat(lists.length)}\\begin{${block.list === 'bullet' ? 'itemize' : 'enumerate'}}`);
          lists.push({ kind: block.list, count: 0 });
          if (block.list === 'number' && lists.length === depth + 1 && !inside(depth) && number > 1) {
            body.push(`${'  '.repeat(lists.length)}\\setcounter{enumi}{${number - 1}}`);
            lists[depth].count = number - 1;
          }
        }
        const list = lists[depth];
        list.count++;
        // LaTeX writes 1. by itself, but inside another list it would write (a).
        const own = block.list === 'number' && !(number === list.count && /^\d+\.$/.test(block.label) && !inside(depth)) ? `[${escapeLatex(block.label)}]` : '';
        const text = spansToLatex(block.spans);
        body.push(`${'  '.repeat(lists.length)}\\item${own} ${/^\[/.test(text) && !own ? '{}' : ''}${text}`);
        break;
      }
      case 'quote':
        if (abstract) paragraph(spansToLatex(block.spans));
        else body.push('\\begin{quote}', spansToLatex(block.spans), '\\end{quote}', '');
        break;
      case 'code': body.push('\\begin{verbatim}', ...block.lines.map((line) => line.replace(/\\end\{verbatim\}/g, '\\end {verbatim}')), '\\end{verbatim}', ''); break;
      case 'formula': {
        const math = mathOf(block.spans.map((span) => (span.math || span.shift ? span : { ...span, text: span.text.replace(/\p{L}{2,}/gu, (word) => word) })));
        body.push(block.number ? '\\begin{equation*}' : '\\[', `  ${math}${block.number ? ` \\tag{${block.number}}` : ''}`, block.number ? '\\end{equation*}' : '\\]', '');
        break;
      }
      case 'table': {
        const cells = block.rows.map((row) => row.map((cell) => spansToLatex(cell)));
        const rows = cells.map((row) => row.join(' & '));
        body.push('\\begin{center}', `\\begin{tabular}{${columnsOf(cells, block.align)}}`, ...rows.map((row) => `  ${/^\s*[[*]/.test(row) ? '{}' : ''}${row} \\\\`), '\\end{tabular}', '\\end{center}', '');
        break;
      }
      case 'picture':
        packages.add('graphicx');
        body.push('\\begin{center}', `\\includegraphics[width=${block.width.toFixed(2)}\\linewidth]{${about.folder ? `${about.folder}/` : ''}${block.name}.png}`, '\\end{center}', '');
        break;
      case 'text': {
        if ((block as { taken?: boolean }).taken) break;
        const text = spansToLatex(block.spans);
        if (!text) break;
        if (block.align) body.push(`\\begin{${block.align === 'center' ? 'center' : 'flushright'}}`, text, `\\end{${block.align === 'center' ? 'center' : 'flushright'}}`, '');
        else paragraph(text);
      }
    }
  });
  closeLists();
  endAbstract();
  const text = body.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const kind = layout.chapters ? 'report' : 'article';
  if (head.title) {
    const lines = [`\\title{${head.title}}`, `\\author{${head.author ?? (about.author ? escapeLatex(about.author) : '')}}`, `\\date{${head.date ?? ''}}`];
    return `${headOf({ kind, text: lines.join('') + text, size: layout.size, paper: about.paper, margins: layout.margins, spaced: layout.spaced, packages: [...packages], more: ['', ...lines] })}\n\\begin{document}\n\n${text}\n\n\\end{document}\n`;
  }
  return `${headOf({ kind, text, size: layout.size, paper: about.paper, margins: layout.margins, spaced: layout.spaced, packages: [...packages] })}\n\\begin{document}\n\n${text}\n\n\\end{document}\n`;
}
