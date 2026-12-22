// Reads the Word files of 1997–2003 (.doc) by writing them anew as the kind that came after,
// which docx-read.ts understands. Microsoft has published how they are built, in [MS-DOC].
//
// The text lies in pieces. What it looks like is written elsewhere, as small programs of
// "sprms" that say "bold on" or "indent by this much", for stretches of the file.
import { unzlibSync } from 'fflate';
import { t } from '../../shared/i18n';
import { readCompound } from './cfb';
import { ordered, PARA_ORDER, RUN_ORDER } from './docx-common';
import { field, lineXml, linkIn, pictureKind, run, table as tableOf, WordPackage, written, type Cell, type Line, type Lost, type Side } from './wordml';
import { encode } from './xml';

const COLOURS = ['auto', '000000', '0000ff', '00ffff', '00ff00', 'ff00ff', 'ff0000', 'ffff00', 'ffffff', '000080', '008080', '008000', '800080', '800000', '808000', '808080', 'c0c0c0'];
const PENS = ['none', 'black', 'blue', 'cyan', 'green', 'magenta', 'red', 'yellow', 'white', 'darkBlue', 'darkCyan', 'darkGreen', 'darkMagenta', 'darkRed', 'darkYellow', 'darkGray', 'lightGray'];
const LINES: Record<number, string> = { 0: 'none', 1: 'single', 2: 'words', 3: 'double', 4: 'dotted', 6: 'thick', 7: 'dash', 9: 'dotDash', 10: 'dotDotDash', 11: 'wave' };
const RULES: Record<number, string> = { 1: 'single', 2: 'thick', 3: 'double', 5: 'single', 6: 'dotted', 7: 'dashed', 8: 'dotDash', 9: 'dotDotDash', 10: 'triple', 20: 'wave', 21: 'doubleWave', 22: 'dashSmallGap' };
const SIDES: Side[] = ['top', 'left', 'bottom', 'right'];
const NUMBERS: Record<number, string> = { 0: 'decimal', 1: 'upperRoman', 2: 'lowerRoman', 3: 'upperLetter', 4: 'lowerLetter', 5: 'ordinal', 22: 'decimalZero', 23: 'bullet', 255: 'none' };
/** Word's own styles have numbers, so that they are the same in every language. */
const STYLES: Record<number, string> = {
  0: 'Normal', ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [i + 1, `heading ${i + 1}`])), ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [i + 19, `toc ${i + 1}`])),
  28: 'Normal Indent', 29: 'footnote text', 31: 'header', 32: 'footer', 34: 'caption', 43: 'endnote text', 62: 'Title', 65: 'Default Paragraph Font', 66: 'Body Text', 67: 'Body Text Indent', 74: 'Subtitle',
  77: 'Body Text First Indent', 84: 'Block Text', 85: 'Hyperlink', 87: 'Strong', 88: 'Emphasis', 90: 'Plain Text', 98: 'HTML Code', 101: 'HTML Preformatted', 179: 'List Paragraph', 180: 'Quote', 181: 'Intense Quote',
};

interface Reader {
  u16(at: number): number;
  i16(at: number): number;
  u32(at: number): number;
}
/** Outside the file there is nothing but zeros. */
function reader(data: Uint8Array): Reader {
  const byte = (at: number) => data[at] ?? 0;
  const u16 = (at: number) => byte(at) | (byte(at + 1) << 8);
  return { u16, i16: (at) => (u16(at) << 16) >> 16, u32: (at) => (u16(at) | (u16(at + 2) << 16)) >>> 0 };
}

type Sprms = Map<number, Uint8Array>;
/** Later ones win over earlier ones, except those that are asked for in order. */
function sprms(source: Uint8Array): Sprms {
  const out: Sprms = new Map();
  const { u16 } = reader(source);
  for (let at = 0; at + 2 < source.length; ) {
    const code = u16(at);
    at += 2;
    let size = [1, 1, 2, 4, 2, 2, 0, 3][code >> 13];
    let from = at;
    if (code === 0xd608) {
      size = u16(at) - 1; // The definition of a table can be long.
      from += 2;
    } else if (code === 0xc615 && source[at] === 255) {
      const gone = source[at + 1];
      size = 2 + gone * 4 + (source[at + 2 + gone * 4] ?? 0) * 3;
      from += 1;
    } else if (code >> 13 === 6) {
      size = source[at];
      from += 1;
    }
    out.set(code, source.subarray(from, from + size));
    at = from + Math.max(0, size);
  }
  return out;
}
const number = (operand: Uint8Array | undefined, signed = true): number | undefined => {
  if (!operand) return undefined;
  const { u16, i16, u32 } = reader(operand);
  return operand.length === 1 ? operand[0] : operand.length === 2 ? (signed ? i16(0) : u16(0)) : u32(0);
};

interface Style {
  name: string;
  kind: number;
  base: number;
  para: Sprms;
  text: Sprms;
}
interface Stretch {
  from: number;
  to: number;
  sprms: Sprms;
  style: number;
}

export function docToParts(file: Uint8Array, lost: Set<Lost> = new Set()): Record<string, Uint8Array> {
  // Some programs write the names of the streams in small letters, and others in large ones.
  const streams = new Map([...readCompound(file)].map(([name, data]) => [name.toLowerCase(), data]));
  if (streams.has('encryptedpackage')) throw new Error(t('error.locked'));
  const main = streams.get('worddocument');
  if (!main) throw new Error(t('error.noDocument'));
  const m = reader(main);
  const flags = m.u16(10);
  if (m.u16(0) !== 0xa5ec || m.u16(2) < 0xbe) throw new Error(t('error.oldWord'));
  if (flags & 0x100) throw new Error(t('error.locked'));
  const table = streams.get(flags & 0x200 ? '1table' : '0table') ?? new Uint8Array();
  const tb = reader(table);

  // ---- where everything is
  const longs = 34 + m.u16(32) * 2 + 2;
  const places = longs + m.u16(longs - 2) * 4 + 2;
  /** A damaged file may say anything, so no more is believed than there is room for. */
  const place = (n: number): [at: number, length: number] => {
    const [at, length] = n < m.u16(places - 2) ? [m.u32(places + n * 8), m.u32(places + n * 8 + 4)] : [0, 0];
    return at < table.length ? [at, Math.min(length, table.length - at)] : [0, 0];
  };
  const count = (n: number) => m.u32(longs + 12 + n * 4);
  const [textLength, footLength, headLength, macroLength, commentLength, endLength, boxLength] = [0, 1, 2, 3, 4, 5, 6].map(count);
  if (commentLength) lost.add('comments');
  if ([...streams.keys()].some((name) => /^(macros|_vba_project)/.test(name))) lost.add('macros');

  // ---- the text, piece by piece
  let [at, size] = place(33);
  const end = at + size;
  const changes: Sprms[] = [];
  while (at < end && table[at] === 1) {
    changes.push(sprms(table.subarray(at + 3, at + 3 + tb.u16(at + 1))));
    at += 3 + tb.u16(at + 1);
  }
  if (table[at] !== 2) throw new Error(t('error.noDocument'));
  const pieces = Math.max(0, Math.floor((Math.min(table.length, tb.u32(at + 1)) - 4) / 12));
  const list = at + 5;
  const chunks: string[] = [];
  const total = tb.u32(list + pieces * 4);
  if (total > main.length) throw new Error(t('error.noDocument'));
  const where = new Uint32Array(total);
  const changed = new Map<number, Sprms>();
  for (let i = 0; i < pieces; i++) {
    const [first, last] = [tb.u32(list + i * 4), tb.u32(list + i * 4 + 4)];
    const about = list + (pieces + 1) * 4 + i * 8;
    const packed = tb.u32(about + 2);
    const narrow = (packed & 0x40000000) !== 0;
    const from = narrow ? (packed & 0x3fffffff) / 2 : packed & 0x3fffffff;
    const width = narrow ? 1 : 2;
    const chars = last - first;
    chunks.push(new TextDecoder(narrow ? 'windows-1252' : 'utf-16le', { ignoreBOM: true }).decode(main.subarray(from, from + chars * width)).padEnd(chars, ' ').slice(0, chars));
    for (let c = 0; c < chars; c++) where[first + c] = from + c * width;
    const more = tb.u16(about + 6);
    if (more & 1 && changes[more >> 1]) for (let c = first; c < last; c++) changed.set(c, changes[more >> 1]);
  }
  const text = chunks.join('');

  // ---- what it looks like
  const stretches = (n: number, paragraphs: boolean): Stretch[] => {
    const [start, length] = place(n);
    const pages = Math.max(0, Math.floor((length - 4) / 8));
    const out: Stretch[] = [];
    for (let i = 0; i < pages; i++) {
      const page = (tb.u32(start + (pages + 1) * 4 + i * 4) & 0x3fffff) * 512;
      const runs = main[page + 511] ?? 0;
      for (let r = 0; r < runs; r++) {
        const near = main[page + (runs + 1) * 4 + r * (paragraphs ? 13 : 1)] * 2;
        let style = 0;
        let program = new Uint8Array();
        if (near && !paragraphs) program = main.slice(page + near + 1, page + near + 1 + main[page + near]);
        else if (near) {
          const long = main[page + near] !== 0;
          const from = page + near + (long ? 1 : 2);
          style = m.u16(from);
          program = main.slice(from + 2, from + (long ? main[page + near] * 2 - 1 : main[page + near + 1] * 2));
        }
        out.push({ from: m.u32(page + r * 4), to: m.u32(page + r * 4 + 4), sprms: sprms(program), style });
      }
    }
    return out.sort((a, b) => a.from - b.from);
  };
  const finder = (all: Stretch[]) => {
    let last = all[0];
    return (cp: number): Stretch => {
      const spot = where[cp];
      if (last && spot >= last.from && spot < last.to) return last;
      let [low, high] = [0, all.length - 1];
      while (low < high) {
        const middle = (low + high + 1) >> 1;
        if (all[middle].from <= spot) low = middle;
        else high = middle - 1;
      }
      const found = all[low];
      return (last = found && spot >= found.from && spot < found.to ? found : { from: spot, to: spot + 1, sprms: new Map(), style: 0 });
    };
  };
  const textAt = finder(stretches(12, false));
  const paraAt = finder(stretches(13, true));

  const fonts: string[] = [];
  {
    const [start] = place(15);
    let from = start + 4;
    for (let i = 0; i < (place(15)[1] ? tb.u16(start) : 0); i++) {
      const length = table[from] + 1;
      fonts.push(new TextDecoder('utf-16le').decode(table.subarray(from + 40, from + length)).split('\0')[0]);
      from += length;
    }
  }
  const styles: (Style | undefined)[] = [];
  const usualFonts: number[] = [];
  {
    const [start] = place(1);
    const header = tb.u16(start);
    const [amount, base] = [tb.u16(start + 2), tb.u16(start + 4)];
    usualFonts.push(tb.u16(start + 14));
    let from = start + 2 + header;
    for (let i = 0; i < amount && from < table.length; i++) {
      const length = tb.u16(from);
      const at = from + 2;
      from = at + length + (length & 1);
      if (!length) {
        styles.push(undefined);
        continue;
      }
      const own = tb.u16(at) & 0xfff;
      const letters = tb.u16(at + base);
      const name = new TextDecoder('utf-16le').decode(table.subarray(at + base + 2, at + base + 2 + letters * 2));
      const style: Style = { name: STYLES[own] ?? name.split(',')[0], kind: tb.u16(at + 2) & 15, base: tb.u16(at + 2) >> 4, para: new Map(), text: new Map() };
      let next = at + base + 2 + letters * 2 + 2;
      const programs = tb.u16(at + 4) & 15;
      for (let p = 0; p < programs && p < 2; p++) {
        next += (next - at) & 1;
        const size = tb.u16(next);
        const paragraph = style.kind === 1 && p === 0;
        const program = sprms(table.subarray(next + (paragraph ? 4 : 2), next + 2 + size));
        if (paragraph) style.para = program;
        else style.text = program;
        next += 2 + size;
      }
      styles.push(style);
    }
  }
  const idOf = (n: number) => `S${n}`;
  /** What the style says, followed up through those it is based on. */
  const inherited = (n: number, code: number, block: 'text' | 'para' = 'text'): number | undefined => {
    for (let style = styles[n], left = 12; style && left--; style = styles[style.base]) {
      const found = number(style[block].get(code));
      if (found !== undefined) return found;
    }
    return undefined;
  };

  // ---- sprms as XML
  const textXml = (own: Sprms, style = 0): string => {
    let xml = '';
    const link = number(own.get(0x4a30));
    if (link !== undefined && styles[link]?.kind === 2) xml += `<w:rStyle w:val="${idOf(link)}"/>`;
    const [latin, other] = [number(own.get(0x4a4f)), number(own.get(0x4a51))].map((n) => (n === undefined ? undefined : fonts[n]));
    if (latin || other) xml += `<w:rFonts w:ascii="${encode(latin ?? other!)}" w:hAnsi="${encode(other ?? latin!)}" w:cs="${encode(latin ?? other!)}"/>`;
    for (const [code, tag] of [[0x0835, 'b'], [0x0836, 'i'], [0x083b, 'caps'], [0x083a, 'smallCaps'], [0x0837, 'strike'], [0x2a53, 'dstrike'], [0x0838, 'outline'], [0x083c, 'vanish']] as const) {
      const value = number(own.get(code));
      if (value === undefined || value === 0x80) continue;
      const on = value === 0x81 ? !(inherited(link ?? -1, code) ?? inherited(style, code)) : value === 1;
      xml += `<w:${tag}${on ? '' : ' w:val="0"'}/>`;
    }
    const mixed = own.get(0x6870);
    const colour = mixed ? (mixed[3] === 0xff ? 'auto' : [...mixed.subarray(0, 3)].map((n) => n.toString(16).padStart(2, '0')).join('')) : COLOURS[number(own.get(0x2a42)) ?? -1];
    if (colour) xml += `<w:color w:val="${colour}"/>`;
    const half = number(own.get(0x4a43), false);
    if (half) xml += `<w:sz w:val="${half}"/><w:szCs w:val="${half}"/>`;
    const pen = PENS[number(own.get(0x2a0c)) ?? 0];
    if (pen && pen !== 'none') xml += `<w:highlight w:val="${pen}"/>`;
    const under = number(own.get(0x2a3e));
    if (under !== undefined) xml += `<w:u w:val="${LINES[under] ?? 'single'}"/>`;
    const raised = number(own.get(0x2a48));
    if (raised) xml += `<w:vertAlign w:val="${raised === 1 ? 'superscript' : 'subscript'}"/>`;
    return xml;
  };
  const hex = (colour: Uint8Array): string | undefined => (colour[3] === 0xff ? undefined : [...colour.subarray(0, 3)].map((n) => n.toString(16).padStart(2, '0')).join(''));
  /** A line around something, as it was written in 1997 (four bytes) and in 2000 (eight). */
  const ruled = (source: Uint8Array | undefined, at = 0, old = true): Line | undefined => {
    if (!source || source.length < at + (old ? 4 : 8)) return undefined;
    const [size, kind] = old ? [source[at], source[at + 1]] : [source[at + 4], source[at + 5]];
    if (!kind || kind === 255) return undefined;
    const colour = old ? COLOURS[source[at + 2]] : hex(source.subarray(at, at + 4));
    return { kind: RULES[kind] ?? 'single', size, colour: colour === 'auto' ? undefined : colour };
  };
  const either = (own: Sprms, ...codes: number[]) => codes.map((code) => number(own.get(code))).find((value) => value !== undefined);
  const paraXml = (own: Sprms): string => {
    let xml = '';
    if (number(own.get(0x2406))) xml += '<w:keepNext/>';
    if (number(own.get(0x2405))) xml += '<w:keepLines/>';
    if (number(own.get(0x2407))) xml += '<w:pageBreakBefore/>';
    const list = number(own.get(0x460b));
    if (list !== undefined && list !== 2047) xml += `<w:numPr><w:ilvl w:val="${Math.min(8, number(own.get(0x260a)) ?? 0)}"/><w:numId w:val="${Math.max(0, list)}"/></w:numPr>`;
    const borders = ([['top', 0xc64e, 0x6424], ['left', 0xc64f, 0x6425], ['bottom', 0xc650, 0x6426], ['right', 0xc651, 0x6427]] as const).flatMap(([side, now, then]) => {
      const line = ruled(own.get(now), 0, false) ?? ruled(own.get(then));
      return line ? [lineXml(side, line, (own.get(now)?.[6] ?? own.get(then)?.[3] ?? 0) & 31)] : [];
    });
    if (borders.length) xml += `<w:pBdr>${borders.join('')}</w:pBdr>`;
    const [before, after] = [number(own.get(0xa413), false), number(own.get(0xa414), false)];
    const line = own.get(0x6412);
    if (before !== undefined || after !== undefined || line) {
      const { i16, u16 } = reader(line ?? new Uint8Array());
      xml += `<w:spacing${before === undefined ? '' : ` w:before="${before}"`}${after === undefined ? '' : ` w:after="${after}"`}${line ? ` w:line="${Math.abs(i16(0)) || 240}" w:lineRule="${u16(2) ? 'auto' : i16(0) < 0 ? 'exact' : 'atLeast'}"` : ''}/>`;
    }
    const [left, right, first] = [either(own, 0x845e, 0x840f), either(own, 0x845d, 0x840e), either(own, 0x8460, 0x8411)];
    if (left !== undefined || right !== undefined || first !== undefined)
      xml += `<w:ind${left === undefined ? '' : ` w:left="${left}"`}${right === undefined ? '' : ` w:right="${right}"`}${first === undefined ? '' : first < 0 ? ` w:hanging="${-first}"` : ` w:firstLine="${first}"`}/>`;
    const align = ['left', 'center', 'right', 'both'][either(own, 0x2461, 0x2403) ?? -1];
    if (align) xml += `<w:jc w:val="${align}"/>`;
    return xml;
  };

  // ---- pictures, in a stream of their own
  const pack = new WordPackage();
  const data = streams.get('data') ?? new Uint8Array();
  const d = reader(data);
  const pictureAt = (from: number): string => {
    if (from + 68 > data.length) return '';
    const [goalX, goalY, scaleX, scaleY] = [28, 30, 32, 34].map((n) => d.u16(from + n));
    const until = Math.min(data.length, from + d.u32(from));
    const [wide, high] = [(goalX / 20) * ((scaleX || 1000) / 1000), (goalY / 20) * ((scaleY || 1000) / 1000)];
    // The records of Office's drawings: a kind and a length, and boxes inside boxes.
    const search = (start: number, stop: number): string => {
      for (let at = start; at + 8 <= stop; ) {
        const [version, kind, length] = [d.u16(at), d.u16(at + 2), d.u32(at + 4)];
        const [inside, after] = [at + 8, Math.min(stop, at + 8 + length)];
        if (kind === 0xf01d || kind === 0xf01e || kind === 0xf02a) {
          for (let skip = 16; skip < 40; skip++) {
            const found = pictureKind(data, inside + skip);
            if (found) return pack.picture(data.slice(inside + skip, after), found, wide, high);
          }
        } else if (kind === 0xf01a) {
          const header = inside + ((version >> 4) & 1 ? 32 : 16);
          const packed = data.subarray(header + 34, after);
          try {
            return pack.picture(data[header + 32] === 0 ? unzlibSync(packed) : packed.slice(), 'emf', wide, high);
          } catch {
            return '';
          }
        } else if ((version & 15) === 15 || kind === 0xf007) {
          const found = search(inside + (kind === 0xf007 ? 36 + (data[inside + 33] ?? 0) : 0), after);
          if (found) return found;
        }
        at = inside + Math.max(0, length);
      }
      return '';
    };
    const named = d.u16(from + 6) === 102 ? 1 + (data[from + d.u16(from + 4)] ?? 0) : 0;
    return search(from + d.u16(from + 4) + named, until);
  };

  // ---- notes at the foot of the page and at the end
  const notes = new Map<number, () => string>();
  const listNotes = (kind: 'footnote' | 'endnote', refs: number, texts: number, start: number) => {
    const [from, length] = place(refs);
    const amount = Math.max(0, Math.floor((length - 4) / 6));
    const [own] = place(texts);
    for (let i = 0; i < amount; i++) {
      const [first, last] = [tb.u32(own + i * 4), tb.u32(own + i * 4 + 4)];
      notes.set(tb.u32(from + i * 4), () => pack.note(kind, body(start + first, start + last) || '<w:p/>'));
    }
  };
  listNotes('footnote', 2, 3, textLength);
  listNotes('endnote', 46, 47, textLength + footLength + headLength + macroLength + commentLength);

  // ---- text boxes: which shape each belongs to, and where that shape hangs
  const boxes = new Map<number, [from: number, to: number][]>();
  if (boxLength) {
    const [shapes, shapesSize] = place(40);
    const hangs = Math.max(0, Math.floor((shapesSize - 4) / 30));
    const anchors = new Map(Array.from({ length: hangs }, (_, i) => [tb.u32(shapes + (hangs + 1) * 4 + i * 26), tb.u32(shapes + i * 4)]));
    const [texts, textsSize] = place(56);
    const amount = Math.max(0, Math.floor((textsSize - 4) / 26));
    const start = textLength + footLength + headLength + macroLength + commentLength + endLength;
    for (let i = 0; i < amount; i++) {
      const [first, last] = [tb.u32(texts + i * 4), tb.u32(texts + i * 4 + 4)];
      const at = anchors.get(tb.u32(texts + (amount + 1) * 4 + i * 22 + 14)) ?? textLength; // Boxes inside a group come last.
      if (last > first + 1 && last <= boxLength) boxes.set(at, [...(boxes.get(at) ?? []), [start + first, start + last]]);
    }
  }
  const boxed = (at: number): string => (boxes.get(at) ?? []).map(([from, to]) => body(from, to)).join('');

  // ---- sections: the size of the paper, and what stands at the top and the bottom
  const [sections, sectionSize] = place(6);
  const amount = Math.max(0, Math.floor((sectionSize - 4) / 16));
  const sectionEnds = new Map<number, number>();
  for (let i = 0; i < amount; i++) sectionEnds.set(tb.u32(sections + (i + 1) * 4) - 1, i);
  const sectionXml = (i: number): string => {
    const from = tb.u32(sections + (amount + 1) * 4 + i * 12 + 2);
    const own = from && from !== 0xffffffff ? sprms(main.subarray(from + 2, from + 2 + m.u16(from))) : new Map<number, Uint8Array>();
    const value = (code: number, usual: number) => number(own.get(code), false) ?? usual;
    let xml = '';
    const [heads, headSize] = place(11);
    const start = textLength + footLength;
    for (const [n, kind, where] of [[0, 'header', 'even'], [1, 'header', 'default'], [2, 'footer', 'even'], [3, 'footer', 'default'], [4, 'header', 'first'], [5, 'footer', 'first']] as const) {
      const at = heads + (6 + i * 6 + n) * 4;
      if (at + 8 > heads + headSize) break;
      const [first, last] = [tb.u32(at), tb.u32(at + 4)];
      if (last > first + 1) xml += pack.margin(kind, where, body(start + first, start + last - 1));
    }
    const kind = number(own.get(0x3009));
    if (kind !== undefined && kind !== 2) xml += `<w:type w:val="${['continuous', 'nextColumn', '', 'evenPage', 'oddPage'][kind] || 'nextPage'}"/>`;
    xml += `<w:pgSz w:w="${value(0xb01f, 12240)}" w:h="${value(0xb020, 15840)}"${number(own.get(0x301d)) === 2 ? ' w:orient="landscape"' : ''}/>`;
    xml += `<w:pgMar w:top="${Math.abs(value(0x9023, 1440))}" w:right="${value(0xb022, 1800)}" w:bottom="${Math.abs(value(0x9024, 1440))}" w:left="${value(0xb021, 1800)}" w:header="${value(0xb017, 720)}" w:footer="${value(0xb018, 720)}" w:gutter="0"/>`;
    return xml + (number(own.get(0x300a)) ? '<w:titlePg/>' : '');
  };

  /** Everything between two places in the text, as paragraphs and tables. */
  function body(from: number, until: number): string {
    const to = Math.min(until, text.length); // A damaged file may point anywhere.
    if (from >= to) return '';
    const out: string[] = [];
    let rows: Cell[][] = [];
    let row: Cell[] = [];
    let cell = '';
    const endTable = () => {
      if (cell) row.push({ content: cell });
      if (row.length) rows.push(row);
      if (rows.length) out.push(tableOf(rows));
      [rows, row, cell] = [[], [], ''];
    };

    // Fields have a beginning, an instruction, a result and an end, and can stand in each other.
    type Open = { instruction: string; result: boolean; inside: string };
    let fields: Open[] = [];
    let content = '';
    let piece = '';
    let look = '';
    const put = (xml: string) => {
      const field = fields[fields.length - 1];
      if (field) field.inside += xml;
      else content += xml;
    };
    const flush = () => {
      if (piece) put(run(written(piece), look));
      piece = '';
    };
    const close = () => {
      const field = fields.pop();
      if (!field) return;
      const target = linkIn(field.instruction);
      if (/^\s*EMBED/i.test(field.instruction)) lost.add('objects');
      if (target) put(field.inside && pack.link(target, field.inside));
      else if (/^\s*(EMBED|SHAPE|FORMTEXT|MACROBUTTON)/i.test(field.instruction) || !field.instruction.trim()) put(field.inside);
      else put(wrap(field));
    };
    const wrap = ({ instruction, inside }: Open) => field(instruction, inside);

    let cached: Stretch | undefined;
    let cachedStyle = -1;
    let paragraphEnd = -1;
    let style = 0;
    for (let cp = from; cp < to; cp++) {
      if (cp > paragraphEnd) {
        // The look of a paragraph is written at its end, and its style is needed at the start.
        for (paragraphEnd = cp; paragraphEnd < to - 1 && text[paragraphEnd] !== '\r' && text[paragraphEnd] !== '\u0007' && !(text[paragraphEnd] === '\f' && sectionEnds.has(paragraphEnd)); paragraphEnd++);
        style = paraAt(paragraphEnd).style;
      }
      const char = text[cp];
      const stretch = textAt(cp);
      const more = changed.get(cp);
      const own = more ? new Map([...stretch.sprms, ...more]) : stretch.sprms;
      const inInstruction = fields.length > 0 && !fields[fields.length - 1].result;
      if (cp === paragraphEnd && (char === '\r' || char === '\u0007' || char === '\f' || cp === to - 1)) {
        if (!/[\r\u0007\f]/.test(char)) piece += char;
        flush();
        while (fields.length) close();
        endParagraph(cp);
        cached = undefined;
        continue;
      }
      if (number(own.get(0x0800)) === 1) {
        lost.add('changes'); // Struck out by somebody, and not yet agreed to.
        continue;
      }
      if (stretch !== cached || more || style !== cachedStyle) {
        flush();
        look = textXml(own, style);
        cached = more ? undefined : stretch;
        cachedStyle = style;
      }
      if (char === '\u0013') {
        flush();
        fields.push({ instruction: '', result: false, inside: '' });
      } else if (char === '\u0014') {
        flush();
        if (fields.length) fields[fields.length - 1] = { ...fields[fields.length - 1], result: true };
      } else if (char === '\u0015') {
        flush();
        close();
      } else if (inInstruction) {
        fields[fields.length - 1].instruction += char;
      } else if (number(own.get(0x0855)) === 1 && char < ' ') {
        flush();
        if (char === '\u0001') {
          const spot = number(own.get(0x6a03), false);
          if (spot !== undefined && number(own.get(0x080a)) !== 1) put(run(pictureAt(spot), ''));
        } else if (char === '\u0008') {
          lost.add('shapes');
          if (from < textLength) cell ? (cell += boxed(cp)) : out.push(boxed(cp));
        } else if (char === '\u0002') put(notes.get(cp)?.() ?? (from >= textLength ? '<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteRef/></w:r>' : ''));
      } else if (own.has(0x6a09) && number(own.get(0x0855)) === 1) {
        flush();
        const { u16 } = reader(own.get(0x6a09)!);
        put(run(`<w:sym w:font="${encode(fonts[u16(0)] ?? 'Symbol')}" w:char="${u16(2).toString(16).toUpperCase().padStart(4, '0')}"/>`, look));
      } else if (char >= ' ' || /[\t\u000b\u000c\u000e\u001e\u001f]/.test(char)) piece += char;
    }
    endTable();
    return out.join('');

    function endParagraph(cp: number): void {
      const { sprms: own, style: named } = paraAt(cp);
      const chosen = number(own.get(0x4600), false) ?? named;
      const inTable = number(own.get(0x2416)) === 1 || (number(own.get(0x6649)) ?? 0) > 0;
      if (number(own.get(0x2417)) === 1) {
        // The end of a row, where the widths of the cells are.
        const about = own.get(0xd608);
        if (about) {
          const { i16, u16 } = reader(about);
          const cells = about[0];
          const [now, then, fills] = [own.get(0xd613), own.get(0xd605), own.get(0xd612)];
          /** The table as a whole can have lines too: outside, and between the rows and the columns. */
          const common = (n: number) => ruled(now, n * 8, false) ?? ruled(then, n * 4);
          row.forEach((each, i) => {
            if (i >= cells) return;
            const at = 1 + (cells + 1) * 2 + i * 20;
            const signs = u16(at);
            each.width = Math.max(1, i16(1 + (i + 1) * 2) - i16(1 + i * 2));
            each.tall = ({ 1: 'continue', 3: 'restart' } as const)[(signs >> 5) & 3];
            each.align = ({ 1: 'center', 2: 'bottom' } as const)[(signs >> 7) & 3];
            const outside = [rows.length ? 4 : 0, i ? 5 : 1, 4, i === cells - 1 ? 3 : 5];
            each.lines = Object.fromEntries(SIDES.flatMap((side, n) => {
              // Nothing at all means no line. All ones mean that the table decides.
              const line = at + 4 + n * 4 + 4 <= about.length && about[at + 5 + n * 4] !== 255 ? ruled(about, at + 4 + n * 4) : common(outside[n]);
              return line ? [[side, line]] : [];
            }));
            each.fill = fills && fills.length >= i * 10 + 10 ? hex(fills.subarray(i * 10 + 4, i * 10 + 8)) : undefined;
          });
        }
        if (row.length) rows.push(row);
        [row, cell, content] = [[], '', ''];
        return;
      }
      if (number(own.get(0x244c)) === 1) {
        content = '';
        return;
      }
      const section = text[cp] === '\f' ? sectionEnds.get(cp) : undefined;
      const known = styles[chosen]?.kind === 1 && styles[chosen]!.name !== 'Normal';
      const properties = `${known ? `<w:pStyle w:val="${idOf(chosen)}"/>` : ''}${paraXml(own)}${section !== undefined && section < amount - 1 ? `<w:sectPr>${sectionXml(section)}</w:sectPr>` : ''}`;
      const xml = `<w:p>${properties && `<w:pPr>${properties}</w:pPr>`}${content}</w:p>`;
      content = '';
      if (!inTable) {
        endTable();
        out.push(xml);
        return;
      }
      cell += xml;
      if (text[cp] === '\u0007') {
        row.push({ content: cell });
        cell = '';
      }
    }
  }

  // ---- styles and lists
  const standard = styles[0];
  const base = usualFonts[0] !== undefined && fonts[usualFonts[0]] ? fonts[usualFonts[0]] : 'Times New Roman';
  const usual = `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${encode(base)}" w:hAnsi="${encode(base)}" w:cs="${encode(base)}"/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr></w:rPrDefault></w:docDefaults>`;
  const stylesXml = usual + styles.map((style, i) => {
    if (!style || (style.kind !== 1 && style.kind !== 2)) return '';
    const kind = style.kind === 1 ? 'paragraph' : 'character';
    const [para, look] = [paraXml(style.para), textXml(style.text)];
    return `<w:style w:type="${kind}"${style === standard ? ' w:default="1"' : ''} w:styleId="${idOf(i)}"><w:name w:val="${encode(style.name)}"/>${style.base !== 0xfff && styles[style.base] ? `<w:basedOn w:val="${idOf(style.base)}"/>` : ''}${ordered(para, PARA_ORDER, 'w:pPr')}${ordered(look, RUN_ORDER, 'w:rPr')}</w:style>`;
  }).join('');

  const abstract: string[] = [];
  const numbers: string[] = [];
  {
    const [start, length] = place(73);
    const amount = length ? tb.u16(start) : 0;
    let level = start + length;
    const ids = new Map<number, number>();
    for (let i = 0; i < amount && level < table.length; i++) {
      const about = start + 2 + i * 28;
      ids.set(tb.u32(about), i);
      const levels = table[about + 26] & 1 ? 1 : 9;
      let xml = '';
      for (let l = 0; l < levels; l++) {
        const [first, kind] = [tb.u32(level), table[level + 4]];
        const [textSize, paraSize] = [table[level + 24], table[level + 25]];
        const para = sprms(table.subarray(level + 28, level + 28 + paraSize));
        const look = sprms(table.subarray(level + 28 + paraSize, level + 28 + paraSize + textSize));
        const label = level + 28 + paraSize + textSize;
        const letters = tb.u16(label);
        const shown = new TextDecoder('utf-16le').decode(table.subarray(label + 2, label + 2 + letters * 2)).replace(/[\u0000-\u0008]/g, (c) => `%${c.charCodeAt(0) + 1}`);
        xml += `<w:lvl w:ilvl="${l}"><w:start w:val="${first}"/><w:numFmt w:val="${NUMBERS[kind] ?? 'decimal'}"/><w:lvlText w:val="${encode(shown)}"/><w:lvlJc w:val="left"/>${ordered(paraXml(para), PARA_ORDER, 'w:pPr')}${ordered(textXml(look), RUN_ORDER, 'w:rPr')}</w:lvl>`;
        level = label + 2 + letters * 2;
      }
      abstract.push(`<w:abstractNum w:abstractNumId="${i}">${xml}</w:abstractNum>`);
    }
    const [uses, usesSize] = place(74);
    for (let i = 0; i < (usesSize ? tb.u32(uses) : 0) && i < 4000; i++) numbers.push(`<w:num w:numId="${i + 1}"><w:abstractNumId w:val="${ids.get(tb.u32(uses + 4 + i * 16)) ?? 0}"/></w:num>`);
  }

  const content = body(0, textLength) + boxed(textLength);
  return pack.finish(content || '<w:p/>', sectionXml(Math.max(0, amount - 1)), stylesXml, abstract.length ? abstract.join('') + numbers.join('') : '');
}
