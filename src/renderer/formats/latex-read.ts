// Reads LaTeX far enough to save it as something else. Text, headings, emphasis, lists, quotes,
// links, notes and tables come along. Formulas and whatever is made up by packages stay as they
// are written, or are left out.
import type { Align } from '../../shared/rich';
import { SIGNS } from './latex';
import { alignTag } from './aligned';
import { escapeMarkdown } from './markdown';

const LEVELS: Record<string, number> = { part: 1, chapter: 1, section: 2, subsection: 3, subsubsection: 4, paragraph: 5, subparagraph: 6 };
const AROUND: Record<string, [string, string]> = {
  textbf: ['**', '**'], emph: ['*', '*'], textit: ['*', '*'], textsl: ['*', '*'], texttt: ['`', '`'], underline: ['<u>', '</u>'], uline: ['<u>', '</u>'], sout: ['~~', '~~'], textsuperscript: ['<sup>', '</sup>'], textsubscript: ['<sub>', '</sub>'],
};
const SAID: Record<string, string> = {
  ldots: '…', dots: '…', textellipsis: '…', textbackslash: '\\\\', textasciitilde: '\\~', textasciicircum: '\\^', LaTeX: 'LaTeX', TeX: 'TeX', quad: ' ', qquad: ' ', ss: 'ß', aa: 'å', AA: 'Å', ae: 'æ', AE: 'Æ', o: 'ø', O: 'Ø', oe: 'œ', l: 'ł', i: 'ı',
  textendash: '–', textemdash: '—', textquoteright: '’', textquoteleft: '‘', textquotedblright: '”', textquotedblleft: '“', euro: '€', texteuro: '€', S: '§', P: '¶', copyright: '©', textbullet: '•', today: '', dotfill: ' … ', hrulefill: '\\_\\_\\_\\_\\_\\_',
};
/** Commands that say something about the paper, and take this many arguments with them. */
const SILENT: Record<string, number> = {
  label: 1, vspace: 1, hspace: 1, setlength: 2, addtolength: 2, setcounter: 2, usepackage: 1, documentclass: 1, pagestyle: 1, thispagestyle: 1, bibliographystyle: 1, input: 1, include: 1, addcontentsline: 3, markboth: 2, markright: 1, geometry: 1, hypersetup: 1, fontsize: 2, author: 1, date: 1, title: 1, newcommand: 2, renewcommand: 2, caption: 0,
};
const ACCENTS: Record<string, string> = { "'": '\u0301', '`': '\u0300', '^': '\u0302', '"': '\u0308', '~': '\u0303', '=': '\u0304', '.': '\u0307', u: '\u0306', v: '\u030c', H: '\u030b', c: '\u0327', r: '\u030a' };

const NAMED = new Map(Object.entries(SIGNS).map(([sign, name]) => [name.trim(), sign]));
/** A formula, or what it says if that can be written without one. */
function formula(math: string, line = false): string {
  const parts = math.trim().split(/\s+/);
  const signs = parts.map((part) => NAMED.get(part) ?? (/^[\d.,]+$/.test(part) ? part : undefined));
  if (!line && signs.every((sign) => sign !== undefined)) return signs.join(' ');
  return line ? `$$${parts.join(' ')}$$` : /^[a-zA-Z]$/.test(math) ? `*${math}*` : `$${math}$`;
}

/** What stands between the brace here and the one that belongs to it. */
function group(text: string, at: number): { inside: string; end: number } | undefined {
  let start = at;
  while (/\s/.test(text[start] ?? '')) start++;
  if (text[start] !== '{') return undefined;
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === '\\') i++;
    else if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return { inside: text.slice(start + 1, i), end: i + 1 };
  }
  return undefined;
}
const optional = (text: string, at: number): number => {
  const found = /^\s*\[[^\]]*\]/.exec(text.slice(at));
  return found ? at + found[0].length : at;
};
/** Where the environment ends, minding others of the same name inside it. */
function ending(text: string, name: string, from: number): number {
  const both = new RegExp(`\\\\(begin|end)\\{${name.replace(/\*/g, '\\*')}\\}`, 'g');
  both.lastIndex = from;
  let depth = 1;
  for (let match = both.exec(text); match; match = both.exec(text)) if ((depth += match[1] === 'begin' ? 1 : -1) === 0) return match.index;
  return text.length;
}
/** Cuts at a sign that is not inside braces or another environment. */
function cutAt(text: string, sign: RegExp): string[] {
  const out: string[] = [];
  let [depth, start] = [0, 0];
  for (let i = 0; i < text.length; i++) {
    const rest = text.slice(i, i + 24);
    if (depth === 0) {
      const found = sign.exec(rest);
      if (found?.index === 0) {
        out.push(text.slice(start, i));
        i += found[0].length - 1;
        start = i + 1;
        continue;
      }
    }
    if (/^\\begin\{/.test(rest)) depth++;
    else if (/^\\end\{/.test(rest)) depth--;
    if (text[i] === '\\') i++;
    else if (text[i] === '{') depth++;
    else if (text[i] === '}') depth--;
  }
  out.push(text.slice(start));
  return out;
}

/** `named`: what the file of a picture is called, when the text leaves out the end of the name. */
export function latexToMarkdown(source: string, named: (address: string) => string = (address) => address): string {
  const open = source.indexOf('\\begin{document}');
  const close = source.lastIndexOf('\\end{document}');
  const uncommented = (text: string) => text.replace(/(?<!\\)%.*(\n[ \t]*)?/g, '');
  const head = uncommented(open < 0 ? '' : source.slice(0, open));
  const about = (name: string) => {
    const at = head.search(new RegExp(`\\\\${name}(?![a-zA-Z])`));
    return at < 0 ? '' : (group(head, optional(head, at + name.length + 1))?.inside ?? '');
  };
  const title = about('title');
  // Text that is to stand as it is written waits outside, so that nothing is done to it.
  const kept: string[] = [];
  const keep = (text: string) => `\u0001${kept.push(text) - 1}\u0002`;
  /** What the notes say. In Markdown they are at the end. */
  const notes: string[] = [];
  const said = () => notes.map((note, i) => `\n\n${keep(`[^${i + 1}]:`)} ${note.replace(/\n(?=[^\n])/g, '\n    ')}`).join('');

  const body = (open < 0 ? source : source.slice(open + 16, close < 0 ? undefined : close))
    .replace(/\\begin\{(verbatim|lstlisting|minted)\*?\}(?:\[[^\]]*\])?(?:\{[^}]*\})?\n?([\s\S]*?)\n?[ \t]*\\end\{\1\*?\}/g, (_, _name: string, code: string) => `\n\n${keep(`\`\`\`\n${code}\n\`\`\``)}\n\n`)
    .replace(/\\verb\*?([^a-zA-Z\s])(.*?)\1/g, (_, _sign: string, code: string) => keep(`\`${code}\``));

  const convert = (text: string): string => {
    let out = '';
    for (let i = 0; i < text.length; ) {
      const char = text[i];
      if (char === '\u0001') {
        const end = text.indexOf('\u0002', i) + 1;
        out += text.slice(i, end);
        i = end;
        continue;
      }
      if (char === '$') {
        const double = text[i + 1] === '$';
        const end = text.indexOf(double ? '$$' : '$', i + (double ? 2 : 1));
        if (end < 0) {
          i++;
          continue;
        }
        const math = text.slice(i + (double ? 2 : 1), end).trim();
        out += double ? `\n\n${keep(formula(math, true))}\n\n` : keep(formula(math));
        i = end + (double ? 2 : 1);
        continue;
      }
      if (char === '{' || char === '}') {
        i++;
        continue;
      }
      if (char === '~') {
        out += '\u00a0';
        i++;
        continue;
      }
      if (char !== '\\') {
        const plain = /^[^\\{}$~\u0001]+/.exec(text.slice(i))![0];
        out += escapeMarkdown(plain.replace(/``/g, '“').replace(/''/g, '”').replace(/(?<=\w)'(?=\w)/g, '’').replace(/---/g, '—').replace(/--/g, '–'), !out || out.endsWith('\n'));
        i += plain.length;
        continue;
      }
      const name = /^\\([a-zA-Z]+)\*?/.exec(text.slice(i));
      if (!name) {
        const sign = text[i + 1] ?? '';
        i += 2;
        if (sign === '\\') {
          i = optional(text, i);
          out += '  \n';
        } else if (ACCENTS[sign]) {
          const own = group(text, i);
          const letter = own ? own.inside : (text[i] ?? '');
          out += (letter.replace(/^\\([ij])$/, '$1') + ACCENTS[sign]).normalize('NFC');
          i = own ? own.end : i + 1;
        } else if (sign === '[' || sign === '(') {
          const end = text.indexOf(sign === '[' ? '\\]' : '\\)', i);
          const math = text.slice(i, end < 0 ? undefined : end).trim();
          out += sign === '[' ? `\n\n${keep(formula(math, true))}\n\n` : keep(formula(math));
          i = end < 0 ? text.length : end + 2;
        } else out += /[%&$#_{}]/.test(sign) ? escapeMarkdown(sign, false).replace(/^_$/, '\\_') : sign === ',' ? '\u202f' : sign === ' ' ? ' ' : '';
        continue;
      }
      const [whole, word] = name;
      let at = i + whole.length;
      if (word === 'begin') {
        const env = group(text, at);
        if (!env) {
          i = at;
          continue;
        }
        const end = ending(text, env.inside, env.end);
        out += environment(env.inside.replace(/\*$/, ''), text.slice(env.end, end));
        i = Math.min(text.length, end + `\\end{${env.inside}}`.length);
        continue;
      }
      if (word === 'end') {
        i = group(text, at)?.end ?? at;
        continue;
      }
      if (/^[uvHcr]$/.test(word) && group(text, at)) {
        const own = group(text, at)!;
        out += (own.inside + ACCENTS[word]).normalize('NFC');
        i = own.end;
        continue;
      }
      at = optional(text, at);
      const first = group(text, at);
      if (LEVELS[word] && first) {
        const stands = { centering: 'center', raggedleft: 'right' }[/^\s*\\(centering|raggedleft)\b/.exec(first.inside)?.[1] ?? ''] as Align | undefined;
        out += standing(`${'#'.repeat(Math.min(6, LEVELS[word] - (title ? 0 : 1) || 1))} ${convert(first.inside).replace(/\s*\n\s*/g, ' ').trim()}`, stands);
        i = first.end;
      } else if (AROUND[word] && first) {
        const inside = convert(first.inside);
        const [, before, said, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(inside)!;
        out += said ? `${before}${word === 'texttt' ? keep(`\`${said.replace(/\\(?=[!-/:-@[-`{-~])/g, '')}\``) : AROUND[word][0] + said + AROUND[word][1]}${after}` : inside;
        i = first.end;
      } else if (word === 'href' && first) {
        const label = group(text, first.end);
        out += keep(`[`) + convert(label?.inside ?? first.inside) + keep(`](${first.inside.replace(/\\([%#&_])/g, '$1')})`);
        i = label?.end ?? first.end;
      } else if (word === 'url' && first) {
        out += keep(`<${first.inside.replace(/\\([%#&_])/g, '$1')}>`);
        i = first.end;
      } else if (/^(footnote|thanks)$/.test(word) && first) {
        const note = convert(first.inside).trim();
        if (note) out = out.trimEnd() + keep(`[^${notes.push(note)}]`);
        i = first.end;
      } else if (word === 'includegraphics' && first) {
        const [, amount, unit] = /\bwidth\s*=\s*([\d.]*)\s*(\\(?:line|text|column)width|cm|mm|pt|in)/.exec(text.slice(i, at)) ?? [];
        const dots = { cm: 37.8, mm: 3.78, pt: 4 / 3, in: 96 }[unit];
        const width = dots ? String(Math.round(Number(amount) * dots)) : unit && Number(amount || 1) < 0.97 ? `${Math.round(Number(amount) * 100)}%` : '';
        const place = named(first.inside.trim());
        out += keep(width ? `<img src="${place.replace(/ /g, '%20')}" alt="" width="${width}">` : `![](${/\s/.test(place) ? `<${place}>` : place})`);
        i = first.end;
      } else if (word === 'rule' && first) {
        out += '\\_\\_\\_\\_\\_\\_';
        i = group(text, first.end)?.end ?? first.end;
      } else if (word === 'maketitle') {
        out += title ? `\n\n# ${convert(title).replace(/\s*\n\s*/g, ' ').trim()}\n\n${[about('author'), about('date')].map((said) => convert(said).trim()).filter(Boolean).map((said) => `${said}\n\n`).join('')}` : '';
        i = i + whole.length;
      } else if (/^(textcolor|colorbox)$/.test(word) && first) i = first.end; // What it is about comes after the colour.
      else if (/^(cite|citep|citet|ref|eqref|pageref|autoref)$/.test(word) && first) {
        out += `[${first.inside}]`;
        i = first.end;
      } else if (/^(par|newpage|clearpage|cleardoublepage|bigskip|medskip|smallskip)$/.test(word)) {
        out += '\n\n';
        i = i + whole.length;
      } else if (/^(newline|linebreak)$/.test(word)) {
        out += '  \n';
        i = i + whole.length;
      } else if (SAID[word] !== undefined) {
        out += SAID[word];
        i = i + whole.length;
        if (text.startsWith('{}', i)) i += 2;
        else if (text[i] === ' ') i++;
      } else if (SILENT[word] !== undefined) {
        i = at;
        for (let n = 0; n < SILENT[word]; n++) i = group(text, optional(text, i))?.end ?? i;
      } else {
        // Something unknown: what it is about is kept, and the command is not.
        i = first ? at : i + whole.length;
        if (!first && text[i] === ' ') i++;
      }
    }
    return out;
  };

  const standing = (said: string, align?: Align): string => `\n\n${align ? `${keep(alignTag(align))}\n\n${said}\n\n${keep('</div>')}` : said}\n\n`;
  const environment = (name: string, inside: string): string => {
    const text = inside.replace(/^\s*(\[[^\]]*\])?/, '');
    const align = /^(?:center|flushright)$/.test(name) ? (name === 'center' ? 'center' : 'right') : /^(?:figure|table|wrapfigure)$/.test(name) && /\\centering\b/.test(text) ? 'center' : undefined;
    if (align) {
      const said = convert(text).trim();
      // A table stands in the middle because that is where tables stand.
      return said && standing(said, /^\|[^\n]*(?:\n\|[^\n]*)*$/.test(said) ? undefined : align);
    }
    if (/^(itemize|enumerate|description)$/.test(name)) {
      let count = Number(/\\setcounter\{enum\w+\}\{(\d+)\}/.exec(text)?.[1] ?? 0);
      const items = cutAt(text, /^\\item(?![a-zA-Z])/).slice(1);
      return `\n\n${items.map((item) => {
        const label = /^\s*\[([^\]]*)\]/.exec(item);
        const said = `${name === 'description' && label ? `**${convert(label[1])}** ` : ''}${convert(label ? item.slice(label[0].length) : item).trim()}`
          .replace(/\n[ \t]+(?=\n)/g, '\n').replace(/\n{2,}(?=(?:- |\d+\. ))/g, '\n');
        const sign = name === 'enumerate' ? `${++count}. ` : '- ';
        return sign + said.replace(/\n(?=[^\n])/g, `\n${' '.repeat(sign.length)}`);
      }).join('\n')}\n\n`;
    }
    if (/^(quote|quotation|verse|abstract)$/.test(name)) return `\n\n${convert(text).trim().split('\n').map((line) => (line.trim() ? `> ${line}` : '>')).join('\n')}\n\n`;
    if (/^(equation|align|gather|multline|eqnarray|displaymath|math)$/.test(name)) return `\n\n${keep(formula(inside.replace(/\\label\{[^}]*\}/g, ''), true))}\n\n`;
    if (/^tabular[xy*]?$/.test(name)) {
      const spec = group(inside, optional(inside, 0));
      const second = /^tabular[xy*]$/.test(name) && spec ? group(inside, spec.end) : undefined;
      const rows = cutAt(inside.slice((second ?? spec)?.end ?? 0).replace(/\\(hline|toprule|midrule|bottomrule|cline\{[^}]*\}|cmidrule(\([^)]*\))?\{[^}]*\})/g, ''), /^\\\\(\[[^\]]*\])?/)
        .map((row) => cutAt(row, /^&/).map((cell) => convert(cell).replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim())).filter((row) => row.some(Boolean));
      if (!rows.length) return '';
      const wide = Math.max(...rows.map((row) => row.length));
      const line = (row: string[]) => `| ${Array.from({ length: wide }, (_, i) => row[i] ?? '').join(' | ')} |`;
      return `\n\n${[line(rows[0]), `|${' --- |'.repeat(wide)}`, ...rows.slice(1).map(line)].join('\n')}\n\n`;
    }
    // A list that is only there to move something in.
    if (name === 'list') return `\n\n${convert(text.replace(/^\s*(\{[^}]*\}){0,2}/, '').replace(/\\item(?![a-zA-Z])/g, '\n\n'))}\n\n`;
    return `\n\n${convert(text.replace(/^(\s*\{[^}]*\})?/, /^(minipage|multicols)$/.test(name) ? '' : '$1')).trim()}\n\n`;
  };

  const text = convert(uncommented(body));
  return `${(text + said()).split('\n').map((line) => (/^\s*[>|-]/.test(line) ? line : line.replace(/^[ \t]+(?=\S)(?!\d+\. )/, (space) => (space.length > 1 && /^ {2,3}/.test(space) ? space : '')))).join('\n')
    .replace(/\n{3,}/g, '\n\n').replace(/\u0001(\d+)\u0002/g, (_, n: string) => kept[Number(n)]).trim()}\n`;
}

/** The words of the text itself, for counting them. */
export const latexWords = (source: string): string => {
  const open = source.indexOf('\\begin{document}');
  return (open < 0 ? source : source.slice(open + 16)).replace(/(?<!\\)%.*$/gm, '').replace(/\\(?:begin|end|label|ref|cite|includegraphics|setcounter|usepackage)\*?(?:\[[^\]]*\])?(?:\{[^{}]*\})*/g, ' ').replace(/\\href\{[^{}]*\}/g, ' ').replace(/\\-/g, '').replace(/\\[a-zA-Z@]+\*?/g, ' ').replace(/[{}~&]/g, ' ');
};
