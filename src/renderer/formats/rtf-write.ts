// Writes RTF. That is what Word itself has put in files called .doc when they were meant for
// other programs, and every Word since 1997 opens them. The document comes as the parts of a
// .docx, so that what was in the file but is not ours comes along as well.
import { text as decodeText } from './docx-common';
import { mainPart, plainText, readTheme, relationships, resolvePath } from './docx-read';
import { pictureKind, type Lost } from './wordml';
import { all, child, descend, isOn, parseXml, type XmlElement } from './xml';

interface Property {
  attrs: Record<string, string>;
  element: XmlElement;
}
type Properties = Record<string, Property>;
/** These say several things at once, and a style may say one of them and the paragraph another. */
const SHARED = new Set(['w:ind', 'w:spacing', 'w:rFonts']);

const LINES: Record<string, string> = { double: '\\uldb', thick: '\\ulth', dotted: '\\uld', dash: '\\uldash', dotDash: '\\uldashd', dotDotDash: '\\uldashdd', wave: '\\ulwave', words: '\\ulw' };
const PENS: Record<string, string> = {
  black: '000000', blue: '0000ff', cyan: '00ffff', green: '00ff00', magenta: 'ff00ff', red: 'ff0000', yellow: 'ffff00', white: 'ffffff', darkBlue: '000080', darkCyan: '008080',
  darkGreen: '008000', darkMagenta: '800080', darkRed: '800000', darkYellow: '808000', darkGray: '808080', lightGray: 'c0c0c0',
};
const NUMBERS: Record<string, number> = { decimal: 0, upperRoman: 1, lowerRoman: 2, upperLetter: 3, lowerLetter: 4, ordinal: 5, decimalZero: 22, bullet: 23, none: 255 };
const SWITCHES: [string, string][] = [
  ['w:b', 'b'], ['w:i', 'i'], ['w:caps', 'caps'], ['w:smallCaps', 'scaps'], ['w:strike', 'strike'], ['w:dstrike', 'striked'], ['w:vanish', 'v'],
  ['w:outline', 'outl'], ['w:shadow', 'shad'], ['w:emboss', 'embo'], ['w:imprint', 'impr'],
];
const SYMBOLS = /^(symbol|wingdings|webdings|zapf dingbats)/i;
const twips = (value: string | undefined): number => Math.round(Number(value) || 0);

/** RTF is ASCII. Everything else is written as numbers. */
export function escape(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 0x5c || code === 0x7b || code === 0x7d) out += `\\${text[i]}`;
    else if (code === 0xa0) out += '\\~';
    else if (code >= 0x20 && code < 0x7f) out += text[i];
    else if (code > 0xa0 && code <= 0xff) out += `\\'${code.toString(16)}`;
    else if (code > 0xff) out += `\\u${code > 0x7fff ? code - 0x10000 : code}?`;
  }
  return out;
}

const roman = (n: number): string => ([[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']] as const).reduce((out, [value, sign]) => {
  while (n >= value) {
    out += sign;
    n -= value;
  }
  return out;
}, '');
const letters = (n: number): string => String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.ceil(n / 26));
/** Beyond these there are no such numbers, and only a damaged file would ask for them. */
const counted = (n: number, format: string): string =>
  n < 1 || n > (/Roman/.test(format) ? 3999 : 780) ? String(n) : format === 'upperRoman' ? roman(n).toUpperCase() : format === 'lowerRoman' ? roman(n) : format === 'upperLetter' ? letters(n).toUpperCase() : format === 'lowerLetter' ? letters(n) : format === 'decimalZero' ? String(n).padStart(2, '0') : String(n);

/** `pictures` are those of a kind that RTF does not have, made over to PNG. */
export function writeRtf(parts: Readonly<Record<string, Uint8Array>>, pictures: Readonly<Record<string, Uint8Array>> = {}): { bytes: Uint8Array; lost: Set<Lost> } {
  const main = mainPart(parts);
  const root = parseXml(decodeText(parts[main])).children[0];
  const body = child(root, 'w:body')!;
  const lost = new Set<Lost>();
  const rels = new Map<string, ReturnType<typeof relationships>>();
  const relsOf = (part: string) => {
    if (!rels.has(part)) rels.set(part, relationships(parts, part));
    return rels.get(part)!;
  };
  const related = (type: string): string | undefined => {
    const target = relsOf(main).find((r) => r.type === type && !r.external)?.target;
    return target === undefined ? undefined : resolvePath(main, target);
  };
  const read = (part: string | undefined): XmlElement | undefined => (part && parts[part] ? parseXml(decodeText(parts[part])).children[0] : undefined);

  // ---- tables of typefaces and colours, filled in as they are needed
  const fonts: string[] = [];
  const fontNumber = (name: string): number => (fonts.includes(name) ? fonts.indexOf(name) : fonts.push(name) - 1);
  const colours: string[] = [];
  const colourNumber = (hex: string | undefined): number => {
    if (!hex || !/^[0-9a-f]{6}$/i.test(hex)) return 0;
    const wanted = hex.toLowerCase();
    return (colours.includes(wanted) ? colours.indexOf(wanted) : colours.push(wanted) - 1) + 1;
  };

  // ---- styles
  const stylesRoot = read(related('styles'));
  const theme = readTheme(decodeText(parts[related('theme') ?? '']));
  const styles = new Map(all(stylesRoot, 'w:style').map((style) => [style.attrs['w:styleId'], style]));
  const paragraphs = [...styles.values()].filter((s) => s.attrs['w:type'] === 'paragraph');
  // Not every program says which one is the ordinary one.
  const standard = paragraphs.find((s) => isOn({ ...s, attrs: { 'w:val': s.attrs['w:default'] ?? '0' } })) ?? paragraphs.find((s) => child(s, 'w:name')?.attrs['w:val']?.toLowerCase() === 'normal');
  const styleNumbers = new Map<string, number>();
  if (standard) styleNumbers.set(standard.attrs['w:styleId'], 0);
  let next = 1;
  for (const [id, style] of styles) if (/^(paragraph|character)$/.test(style.attrs['w:type']) && !styleNumbers.has(id)) styleNumbers.set(id, next++);

  const own = (block: XmlElement | undefined): Properties => Object.fromEntries((block?.children ?? []).map((element) => [element.name, { attrs: element.attrs, element }]));
  const merge = (...layers: Properties[]): Properties => {
    const out: Properties = {};
    for (const layer of layers) for (const [name, property] of Object.entries(layer)) {
      const before = SHARED.has(name) ? { ...out[name]?.attrs } : {};
      // One of the two ways to move the first line takes the place of the other.
      if (property.attrs['w:hanging'] !== undefined) delete before['w:firstLine'];
      if (property.attrs['w:firstLine'] !== undefined) delete before['w:hanging'];
      // And a typeface with a name takes the place of one from the theme.
      for (const which of ['w:ascii', 'w:hAnsi']) if (property.attrs[which] !== undefined) delete before[`${which}Theme`];
      out[name] = { element: property.element, attrs: { ...before, ...property.attrs } };
    }
    return out;
  };
  const defaults = child(stylesRoot, 'w:docDefaults');
  const usual = { 'w:pPr': own(child(child(defaults, 'w:pPrDefault'), 'w:pPr')), 'w:rPr': own(child(child(defaults, 'w:rPrDefault'), 'w:rPr')) };
  const known = new Map<string, Properties>();
  const fromStyle = (id: string | undefined, block: 'w:pPr' | 'w:rPr', left = 12): Properties => {
    const style = id === undefined ? undefined : styles.get(id);
    if (!style || !left) return {};
    const key = `${block}${id}`;
    if (!known.has(key)) known.set(key, merge(fromStyle(child(style, 'w:basedOn')?.attrs['w:val'], block, left - 1), own(child(style, block))));
    return known.get(key)!;
  };

  /** `whole` says all of it. A character style says only what it changes. */
  const look = (properties: Properties, whole = true): string => {
    const value = (name: string) => properties[name]?.attrs['w:val'];
    let out = '';
    const character = value('w:rStyle');
    if (character && styleNumbers.has(character)) out += `\\cs${styleNumbers.get(character)}`;
    const typeface = properties['w:rFonts']?.attrs ?? {};
    const chosen = typeface['w:asciiTheme'] ?? typeface['w:hAnsiTheme'];
    if (whole || properties['w:rFonts']) out += `\\f${fontNumber((chosen && theme[chosen.startsWith('major') ? 'major' : 'minor']) || typeface['w:ascii'] || typeface['w:hAnsi'] || 'Times New Roman')}`;
    if (whole || properties['w:sz']) out += `\\fs${twips(value('w:sz') ?? '20')}`;
    for (const [name, word] of SWITCHES) if (properties[name] && isOn(properties[name].element)) out += `\\${word}${word === 'striked' ? '1' : ''}`;
    const line = value('w:u') ?? (properties['w:u'] ? 'single' : 'none');
    if (line !== 'none') out += LINES[line] ?? '\\ul';
    if (colourNumber(value('w:color'))) out += `\\cf${colourNumber(value('w:color'))}`;
    if (PENS[value('w:highlight') ?? '']) out += `\\highlight${colourNumber(PENS[value('w:highlight')!])}`;
    if (colourNumber(properties['w:shd']?.attrs['w:fill'])) out += `\\chcbpat${colourNumber(properties['w:shd'].attrs['w:fill'])}`;
    if (/^su(per|b)script$/.test(value('w:vertAlign') ?? '')) out += value('w:vertAlign') === 'superscript' ? '\\super' : '\\sub';
    if (twips(value('w:spacing'))) out += `\\expndtw${twips(value('w:spacing'))}`;
    if (twips(value('w:position'))) out += twips(value('w:position')) > 0 ? `\\up${twips(value('w:position'))}` : `\\dn${-twips(value('w:position'))}`;
    return out;
  };

  const border = (element: XmlElement | undefined): string => {
    const kind = element?.attrs['w:val'] ?? 'nil';
    if (kind === 'nil' || kind === 'none') return '';
    const { attrs } = element!;
    const colour = colourNumber(attrs['w:color']);
    return `${{ double: '\\brdrdb', dotted: '\\brdrdot', dashed: '\\brdrdash', thick: '\\brdrth', wave: '\\brdrwavy' }[kind] ?? '\\brdrs'}\\brdrw${Math.min(75, Math.round(Number(attrs['w:sz'] ?? 4) * 2.5))}${attrs['w:space'] ? `\\brsp${twips(attrs['w:space']) * 20}` : ''}${colour ? `\\brdrcf${colour}` : ''}`;
  };
  const shape = (properties: Properties): string => {
    const [ind, spacing] = [properties['w:ind']?.attrs ?? {}, properties['w:spacing']?.attrs ?? {}];
    let out = { center: '\\qc', right: '\\qr', end: '\\qr', both: '\\qj', distribute: '\\qj' }[properties['w:jc']?.attrs['w:val'] ?? ''] ?? '\\ql';
    const first = ind['w:hanging'] !== undefined ? -twips(ind['w:hanging']) : twips(ind['w:firstLine']);
    const [left, right] = [twips(ind['w:left'] ?? ind['w:start']), twips(ind['w:right'] ?? ind['w:end'])];
    if (first) out += `\\fi${first}`;
    if (left) out += `\\li${left}\\lin${left}`;
    if (right) out += `\\ri${right}\\rin${right}`;
    if (twips(spacing['w:before'])) out += `\\sb${twips(spacing['w:before'])}`;
    if (twips(spacing['w:after'])) out += `\\sa${twips(spacing['w:after'])}`;
    const line = twips(spacing['w:line']);
    const rule = spacing['w:lineRule'] ?? 'auto';
    if (line && !(rule === 'auto' && line === 240)) out += rule === 'auto' ? `\\sl${line}\\slmult1` : `\\sl${rule === 'exact' ? -line : line}\\slmult0`;
    const on = (name: string) => properties[name] && isOn(properties[name].element);
    if (on('w:keepNext')) out += '\\keepn';
    if (on('w:keepLines')) out += '\\keep';
    if (on('w:pageBreakBefore')) out += '\\pagebb';
    if (on('w:contextualSpacing')) out += '\\contextualspace';
    if (properties['w:widowControl'] && !on('w:widowControl')) out += '\\nowidctlpar';
    const outline = properties['w:outlineLvl']?.attrs['w:val'];
    if (outline !== undefined && Number(outline) < 9) out += `\\outlinelevel${twips(outline)}`;
    for (const side of properties['w:pBdr']?.element.children ?? []) {
      const word = { 'w:top': 't', 'w:left': 'l', 'w:bottom': 'b', 'w:right': 'r', 'w:between': 'btw' }[side.name];
      if (word && border(side)) out += `\\brdr${word}${border(side)}`;
    }
    if (colourNumber(properties['w:shd']?.attrs['w:fill'])) out += `\\cbpat${colourNumber(properties['w:shd'].attrs['w:fill'])}`;
    for (const { attrs } of all(properties['w:tabs']?.element, 'w:tab')) {
      if (attrs['w:val'] === 'clear') continue;
      out += `${{ center: '\\tqc', right: '\\tqr', end: '\\tqr', decimal: '\\tqdec' }[attrs['w:val']] ?? ''}${{ dot: '\\tldot', hyphen: '\\tlhyph', underscore: '\\tlul', middleDot: '\\tlmdot' }[attrs['w:leader']] ?? ''}\\tx${twips(attrs['w:pos'])}`;
    }
    return out;
  };

  // ---- lists
  const numbering = read(related('numbering'));
  const abstracts = new Map(all(numbering, 'w:abstractNum').map((each) => [each.attrs['w:abstractNumId'], each]));
  const levelsOf = (from: string): XmlElement[] => {
    const levels: XmlElement[] = [];
    for (const level of all(abstracts.get(from), 'w:lvl')) levels[Number(level.attrs['w:ilvl'])] = level;
    return levels;
  };
  const lists = new Map(all(numbering, 'w:num').map((num) => {
    const from = child(num, 'w:abstractNumId')?.attrs['w:val'] ?? '';
    const levels = levelsOf(from);
    const [starts, formats] = [new Map<number, number>(), new Map<number, XmlElement>()];
    for (const override of all(num, 'w:lvlOverride')) {
      const [at, start, format] = [Number(override.attrs['w:ilvl']), child(override, 'w:startOverride')?.attrs['w:val'], child(override, 'w:lvl')];
      if (at > 8) continue;
      if (start !== undefined) starts.set(at, Number(start));
      if (format) formats.set(at, (levels[at] = format));
    }
    return [num.attrs['w:numId'], { from, levels, starts, formats }] as const;
  }));
  const used: string[] = [];
  const begun = new Set<string>();
  const counters = new Map<string, number[]>();
  const labelOf = (id: string, level: number): string => {
    const { from, levels, starts } = lists.get(id)!;
    const start = (n: number) => starts.get(n) ?? Number(child(levels[n], 'w:start')?.attrs['w:val'] ?? 1);
    // Lists made from the same template go on counting where the last one stopped, unless they say otherwise.
    const counts = counters.get(from) ?? [];
    counters.set(from, counts);
    if (starts.size && !begun.has(id)) counts.length = Math.min(counts.length, ...starts.keys());
    begun.add(id);
    counts[level] = (counts[level] ?? start(level) - 1) + 1;
    counts.length = level + 1;
    return (child(levels[level], 'w:lvlText')?.attrs['w:val'] ?? '').replace(/%(\d)/g, (_, n: string) => counted(counts[Number(n) - 1] ?? start(Number(n) - 1), child(levels[Number(n) - 1], 'w:numFmt')?.attrs['w:val'] ?? 'decimal'));
  };

  // ---- the text
  let part = main;
  /** How many fields are open in what is being written, and whether the last one is still being named. */
  let fields: { named: boolean }[] = [];
  let bookmarks = new Map<string, string>();
  const notes = { footnote: read(related('footnotes')), endnote: read(related('endnotes')) };

  function picture(path: string | undefined, width: number, height: number): string {
    const data = path === undefined ? undefined : (pictures[path] ?? parts[path]);
    if (!data) return '';
    const kind = pictureKind(data) ?? (/\.emf$/i.test(path!) ? 'emf' : /\.wmf$/i.test(path!) ? 'wmf' : undefined);
    const word = { png: '\\pngblip', jpeg: '\\jpegblip', emf: '\\emfblip', wmf: '\\wmetafile8', gif: '' }[kind ?? 'gif'];
    if (!word) {
      lost.add('pictures');
      return '';
    }
    const from = kind === 'wmf' && data[0] === 0xd7 && data[1] === 0xcd ? 22 : 0; // A header that only files have.
    let hex = '';
    for (let i = from; i < data.length; i++) hex += (data[i] < 16 ? '0' : '') + data[i].toString(16) + ((i - from) % 64 === 63 ? '\n' : '');
    return `{\\*\\shppict{\\pict${word}\\picwgoal${Math.round(width * 20)}\\pichgoal${Math.round(height * 20)}\n${hex}}}`;
  }
  function drawing(node: XmlElement): string {
    const inside = [...descend(node)];
    const id = inside.find((e) => e.name === 'a:blip')?.attrs['r:embed'] ?? inside.find((e) => e.name === 'v:imagedata')?.attrs['r:id'];
    const target = relsOf(part).find((r) => r.id === id && !r.external)?.target;
    const extent = inside.find((e) => e.name === 'wp:extent')?.attrs;
    const style = inside.map((e) => e.attrs.style ?? '').find((s) => /width:/.test(s)) ?? '';
    const points = (name: string) => {
      const [, amount, unit] = new RegExp(`(?:^|;)\\s*${name}:\\s*([\\d.]+)(pt|in|px|cm|mm)?`).exec(style) ?? [];
      return amount ? Number(amount) * ({ in: 72, px: 0.75, cm: 28.35, mm: 2.835 }[unit] ?? 1) : 0;
    };
    const drawn = target ? picture(resolvePath(part, target), extent ? Number(extent.cx) / 12700 : points('width') || 200, extent ? Number(extent.cy) / 12700 : points('height') || 150) : '';
    if (drawn) return drawn;
    if (!target) lost.add('shapes');
    // The words of a text box are worth keeping, wherever they end up.
    const words = plainText(node).trim();
    return words && escape(words);
  }

  /** Runs, links and all the rest that can stand in a line. `base` is how the paragraph looks. */
  function inline(parent: XmlElement, base: Properties, style: Properties): string {
    const usualLook = look(base);
    let out = '';
    const say = (content: string, how: string) => {
      if (content) out += how === usualLook ? `${/^[a-zA-Z0-9 -]/.test(content) && /\\[a-z]+-?\d*$/.test(out) ? ' ' : ''}${content}` : `{\\plain${how} ${content}}`;
    };
    const walk = (node: XmlElement): void => {
      for (const each of node.children) {
        switch (each.name) {
          case 'w:r':
            run(each);
            break;
          case 'w:hyperlink': {
            const address = relsOf(part).find((r) => r.id === each.attrs['r:id'])?.target ?? '';
            const place = each.attrs['w:anchor'];
            if (address || place) {
              out += `{\\field{\\*\\fldinst{HYPERLINK ${address ? `"${escape(address.replace(/"/g, '%22'))}"` : ''}${place ? ` \\\\l "${escape(place)}"` : ''}}}{\\fldrslt{`;
              walk(each);
              out += '}}}';
            } else walk(each);
            break;
          }
          case 'w:fldSimple':
            out += `{\\field{\\*\\fldinst{${escape(each.attrs['w:instr'] ?? '')}}}{\\fldrslt{`;
            walk(each);
            out += '}}}';
            break;
          case 'w:bookmarkStart':
            bookmarks.set(each.attrs['w:id'], each.attrs['w:name'] ?? '');
            out += `{\\*\\bkmkstart ${escape(each.attrs['w:name'] ?? '')}}`;
            break;
          case 'w:bookmarkEnd':
            if (bookmarks.has(each.attrs['w:id'])) out += `{\\*\\bkmkend ${escape(bookmarks.get(each.attrs['w:id'])!)}}`;
            break;
          case 'w:del':
          case 'w:moveFrom':
            lost.add('changes');
            break;
          case 'w:ins':
          case 'w:moveTo':
            lost.add('changes');
            walk(each);
            break;
          case 'w:sdt':
            walk(child(each, 'w:sdtContent') ?? each);
            break;
          case 'm:oMath':
          case 'm:oMathPara':
            lost.add('formulas');
            say(escape(plainText(each)), usualLook);
            break;
          case 'w:smartTag':
          case 'w:customXml':
          case 'w:dir':
          case 'w:bdo':
            walk(each);
            break;
          case 'w:commentRangeStart':
            lost.add('comments');
        }
      }
    };
    const run = (node: XmlElement): void => {
      const direct = own(child(node, 'w:rPr'));
      const how = look(merge(style, fromStyle(direct['w:rStyle']?.attrs['w:val'], 'w:rPr'), direct));
      let content = '';
      const flush = () => {
        say(content, how);
        content = '';
      };
      for (const each of node.children) {
        const field = fields[fields.length - 1];
        switch (each.name) {
          case 'w:t':
            if (!field?.named) content += escape(each.text.replace(/[\r\n]+/g, ' '));
            break;
          case 'w:instrText':
            if (field?.named) out += escape(each.text);
            break;
          case 'w:fldChar':
            flush();
            if (each.attrs['w:fldCharType'] === 'begin') {
              fields.push({ named: true });
              out += '{\\field{\\*\\fldinst{';
            } else if (field?.named) {
              // There are fields without a result, and they end where they were named.
              out += '}}{\\fldrslt{';
              field.named = false;
            }
            if (each.attrs['w:fldCharType'] === 'end' && field) {
              fields.pop();
              out += '}}}';
            }
            break;
          case 'w:tab': case 'w:ptab': content += '\\tab '; break;
          case 'w:cr': content += '\\line '; break;
          case 'w:br': content += { page: '\\page ', column: '\\column ' }[each.attrs['w:type']] ?? '\\line '; break;
          case 'w:noBreakHyphen': content += '\\_'; break;
          case 'w:softHyphen': content += '\\-'; break;
          case 'w:pgNum': content += '\\chpgn '; break;
          case 'w:footnoteRef': case 'w:endnoteRef': content += '\\chftn '; break;
          case 'w:sym': {
            const code = parseInt(each.attrs['w:char'] ?? '', 16) || 0x25a1;
            flush();
            out += `{\\plain${how}\\f${fontNumber(each.attrs['w:font'] ?? 'Symbol')} \\u${code > 0x7fff ? code - 0x10000 : code}?}`;
            break;
          }
          case 'w:drawing': case 'w:pict': case 'w:object': case 'mc:AlternateContent': {
            const [choice, fallback] = [child(each, 'mc:Choice'), child(each, 'mc:Fallback')];
            const drawn = drawing(choice ?? each);
            flush();
            out += drawn || (fallback ? drawing(fallback) : '');
            break;
          }
          case 'w:footnoteReference': case 'w:endnoteReference': {
            const kind = each.name === 'w:footnoteReference' ? 'footnote' : 'endnote';
            const note = all(notes[kind], `w:${kind}`).find((n) => n.attrs['w:id'] === each.attrs['w:id']);
            flush();
            out += `{\\plain${how}\\chftn{\\footnote${kind === 'endnote' ? '\\ftnalt' : ''}${note ? elsewhere(related(`${kind}s`)!, () => blocks(note, 0, '')) : ''}}}`; // An end after the last paragraph would be one more, with nothing in it.
            break;
          }
          case 'w:commentReference': lost.add('comments'); break;
        }
      }
      flush();
    };
    walk(parent);
    return out;
  }

  /** Writes something that stands in another part, and comes back. */
  function elsewhere(name: string, write: () => string): string {
    const before = { part, fields, bookmarks };
    [part, fields, bookmarks] = [name, [], new Map()];
    const out = write() + '}}}'.repeat(fields.length);
    ({ part, fields, bookmarks } = before);
    return out;
  }

  function paragraph(node: XmlElement, depth: number, end: string): string {
    const pPr = child(node, 'w:pPr');
    const id = child(pPr, 'w:pStyle')?.attrs['w:val'] ?? standard?.attrs['w:styleId'];
    const [direct, styled] = [own(pPr), fromStyle(id, 'w:pPr')];
    const numPr = direct['w:numPr'] ?? styled['w:numPr'];
    const list = child(numPr?.element, 'w:numId')?.attrs['w:val'];
    const level = Math.min(8, Number(child(numPr?.element, 'w:ilvl')?.attrs['w:val'] ?? 0));
    const listed = list !== undefined && !!lists.get(list)?.levels[level];
    const steps = listed ? own(child(lists.get(list)!.levels[level], 'w:pPr')) : {};
    const properties = direct['w:numPr'] ? merge(usual['w:pPr'], styled, steps, direct) : merge(usual['w:pPr'], steps, styled, direct);
    const style = merge(usual['w:rPr'], fromStyle(id, 'w:rPr'));
    let out = `\\pard\\plain${id !== undefined && styleNumbers.has(id) ? `\\s${styleNumbers.get(id)}` : ''}${shape(properties)}${depth ? `\\intbl${depth > 1 ? `\\itap${depth}` : ''}` : ''}`;
    if (listed) {
      if (!used.includes(list)) used.push(list);
      const label = labelOf(list, level);
      const typeface = child(child(lists.get(list)!.levels[level], 'w:rPr'), 'w:rFonts')?.attrs['w:ascii'];
      out += `\\ls${used.indexOf(list) + 1}\\ilvl${level}{\\listtext${look(style)}${typeface ? `\\f${fontNumber(typeface)}` : ''} ${escape(label)}\\tab}`;
    }
    const section = child(pPr, 'w:sectPr');
    return `${out}${look(style)} ${inline(node, style, style)}${end}\n${section ? '\\sect\n' : ''}`;
  }

  /** The paragraphs and tables in something, also those that are wrapped in something else. */
  function* pieces(parent: XmlElement, names: RegExp): Generator<XmlElement> {
    for (const each of parent.children) {
      if (names.test(each.name)) yield each;
      else if (/^(w:sdt|w:sdtContent|w:customXml|w:ins|w:moveTo|mc:AlternateContent|mc:Choice)$/.test(each.name)) yield* pieces(each, names);
    }
  }
  function blocks(parent: XmlElement, depth: number, last = '\\par'): string {
    const found = [...pieces(parent, /^w:(p|tbl)$/)];
    let out = '';
    found.forEach((each, i) => {
      const end = i === found.length - 1 ? last : '\\par';
      out += each.name === 'w:tbl' ? table(each, depth + 1) : paragraph(each, depth, end);
    });
    if (depth && found.at(-1)?.name !== 'w:p') out += `\\pard\\plain\\intbl${depth > 1 ? `\\itap${depth}` : ''} ${last}\n`;
    return out;
  }

  function table(node: XmlElement, depth: number): string {
    const tblPr = child(node, 'w:tblPr');
    const grid = all(child(node, 'w:tblGrid'), 'w:gridCol').map((column) => twips(column.attrs['w:w']));
    let borders = child(tblPr, 'w:tblBorders');
    for (let style = styles.get(child(tblPr, 'w:tblStyle')?.attrs['w:val'] ?? ''), left = 12; !borders && style && left--; style = styles.get(child(style, 'w:basedOn')?.attrs['w:val'] ?? ''))
      borders = child(child(style, 'w:tblPr'), 'w:tblBorders');
    const indent = child(tblPr, 'w:tblInd');
    const from = indent?.attrs['w:type'] === 'dxa' ? twips(indent.attrs['w:w']) : 0;
    const align = { center: '\\trqc', right: '\\trqr', end: '\\trqr' }[child(tblPr, 'w:jc')?.attrs['w:val'] ?? ''] ?? '';
    const rows = [...pieces(node, /^w:tr$/)];
    return rows.map((row, r) => {
      const cells = [...pieces(row, /^w:tc$/)];
      const trPr = child(row, 'w:trPr');
      const height = child(trPr, 'w:trHeight')?.attrs;
      let definition = `\\trowd\\trgaph108\\trleft${from - 108}${align}${child(trPr, 'w:tblHeader') ? '\\trhdr' : ''}${height ? `\\trrh${(height['w:hRule'] === 'exact' ? -1 : 1) * twips(height['w:val'])}` : ''}`;
      let column = Number(child(trPr, 'w:gridBefore')?.attrs['w:val'] ?? 0);
      let edge = from - 108 + grid.slice(0, column).reduce((sum, width) => sum + width, 0);
      let content = '';
      cells.forEach((cell, c) => {
        const tcPr = child(cell, 'w:tcPr');
        const span = Number(child(tcPr, 'w:gridSpan')?.attrs['w:val'] ?? 1);
        const width = child(tcPr, 'w:tcW');
        const wide = grid.slice(column, column + span).reduce((sum, each) => sum + each, 0) || (width?.attrs['w:type'] === 'dxa' ? twips(width.attrs['w:w']) : 0) || Math.floor(9000 / cells.length);
        column += span;
        edge += wide;
        const merged = child(tcPr, 'w:vMerge');
        if (merged) definition += merged.attrs['w:val'] === 'restart' ? '\\clvmgf' : '\\clvmrg';
        definition += { center: '\\clvertalc', bottom: '\\clvertalb' }[child(tcPr, 'w:vAlign')?.attrs['w:val'] ?? ''] ?? '';
        for (const [side, word, outside, inner] of [['top', 't', r === 0, 'insideH'], ['left', 'l', c === 0, 'insideV'], ['bottom', 'b', r === rows.length - 1, 'insideH'], ['right', 'r', c === cells.length - 1, 'insideV']] as const) {
          const line = border(child(child(tcPr, 'w:tcBorders'), `w:${side}`) ?? child(borders, `w:${outside ? side : inner}`));
          if (line) definition += `\\clbrdr${word}${line}`;
        }
        const fill = colourNumber(child(tcPr, 'w:shd')?.attrs['w:fill']);
        definition += `${fill ? `\\clcbpat${fill}` : ''}\\clftsWidth3\\clwWidth${wide}\\cellx${edge}`;
        content += blocks(cell, depth, depth > 1 ? '\\nestcell{\\nonesttables\\par}' : '\\cell');
      });
      return depth > 1 ? `${content}{\\*\\nesttableprops${definition}\\nestrow}{\\nonesttables\\par}\n` : `${definition}\n${content}${definition}\\row\n`;
    }).join('');
  }

  // ---- sections
  const settings = read(related('settings'));
  const facing = isOn(child(settings, 'w:evenAndOddHeaders'));
  const section = (node: XmlElement | undefined): string => {
    const [size, margin, kind, columns, pages] = ['w:pgSz', 'w:pgMar', 'w:type', 'w:cols', 'w:pgNumType'].map((name) => child(node, name)?.attrs ?? {});
    let out = `\\sectd${{ continuous: '\\sbknone', nextColumn: '\\sbkcol', evenPage: '\\sbkeven', oddPage: '\\sbkodd' }[kind['w:val']] ?? '\\sbkpage'}`;
    if (size['w:w']) out += `\\pgwsxn${twips(size['w:w'])}\\pghsxn${twips(size['w:h'])}${size['w:orient'] === 'landscape' ? '\\lndscpsxn' : ''}`;
    if (margin['w:left']) out += `\\marglsxn${twips(margin['w:left'])}\\margrsxn${twips(margin['w:right'])}\\margtsxn${twips(margin['w:top'])}\\margbsxn${twips(margin['w:bottom'])}\\headery${twips(margin['w:header'] ?? '720')}\\footery${twips(margin['w:footer'] ?? '720')}`;
    if (Number(columns['w:num']) > 1) out += `\\cols${twips(columns['w:num'])}\\colsx${twips(columns['w:space'] ?? '720')}`;
    if (pages['w:start']) out += `\\pgnrestart\\pgnstarts${twips(pages['w:start'])}`;
    out += { lowerRoman: '\\pgnlcrm', upperRoman: '\\pgnucrm', lowerLetter: '\\pgnlcltr', upperLetter: '\\pgnucltr' }[pages['w:fmt']] ?? '';
    const own = child(node, 'w:titlePg');
    if (own && isOn(own)) out += '\\titlepg';
    for (const kind of ['header', 'footer'] as const) for (const reference of all(node, `w:${kind}Reference`)) {
      const target = relsOf(main).find((r) => r.id === reference.attrs['r:id'])?.target;
      const where = reference.attrs['w:type'];
      if (!target || (where === 'even' && !facing) || (where === 'first' && !own)) continue;
      const path = resolvePath(main, target);
      const content = read(path);
      if (content) out += `{\\${kind}${where === 'first' ? 'f' : where === 'even' ? 'l' : facing ? 'r' : ''} ${elsewhere(path, () => blocks(content, 0))}}`;
    }
    return `${out}\n`;
  };

  // Each section begins with what it looks like, though Word says it at the end.
  const written: string[] = [];
  const breaks = [...pieces(body, /^w:p$/)].map((p) => child(child(p, 'w:pPr'), 'w:sectPr')).filter((s) => s !== undefined);
  const last = child(body, 'w:sectPr');
  const sections = [...breaks, last];
  let at = 0;
  written.push(section(sections[0]));
  for (const each of pieces(body, /^w:(p|tbl)$/)) {
    written.push(each.name === 'w:tbl' ? table(each, 1) : paragraph(each, 0, '\\par'));
    if (each.name === 'w:p' && child(child(each, 'w:pPr'), 'w:sectPr')) written.push(section(sections[++at]));
  }
  written.push('}}}'.repeat(fields.length));

  // ---- the head comes last, when it is known what was used
  const step = (level: XmlElement | undefined): string => {
    const format = child(level, 'w:numFmt')?.attrs['w:val'] ?? 'decimal';
    const label = (child(level, 'w:lvlText')?.attrs['w:val'] ?? '').split(/(%\d)/).filter(Boolean).flatMap((piece) => (/^%\d$/.test(piece) ? [piece] : [...piece].flatMap((c) => (c.length > 1 ? c.split('') : [c]))));
    const kind = NUMBERS[format] ?? 0;
    const follow = { space: 1, nothing: 2 }[child(level, 'w:suff')?.attrs['w:val'] ?? ''] ?? 0;
    return `{\\listlevel\\levelnfc${kind}\\levelnfcn${kind}\\leveljc0\\leveljcn0\\levelfollow${follow}\\levelstartat${twips(child(level, 'w:start')?.attrs['w:val'] ?? '1')}\\levelspace0\\levelindent0`
      + `{\\leveltext\\'${label.length.toString(16).padStart(2, '0')}${label.map((c) => (/^%\d$/.test(c) ? `\\'0${Number(c[1]) - 1}` : escape(c))).join('')};}{\\levelnumbers${label.map((c, i) => (/^%\d$/.test(c) ? `\\'${(i + 1).toString(16).padStart(2, '0')}` : '')).join('')};}`
      + `${level && child(level, 'w:rPr') ? look(merge(usual['w:rPr'], own(child(level, 'w:rPr')))) : ''}${shape(own(child(level, 'w:pPr'))).replace(/^\\ql/, '')}}`;
  };
  const templates = [...new Set(used.map((id) => lists.get(id)!.from))];
  const listTables = used.length ? `{\\*\\listtable${templates.map((from, i) => {
    const levels = levelsOf(from);
    return `{\\list\\listtemplateid${i + 1}\\listhybrid${Array.from({ length: 9 }, (_, n) => step(levels[n])).join('')}{\\listname ;}\\listid${i + 1}}`;
  }).join('\n')}}\n{\\*\\listoverridetable${used.map((id, i) => {
    const { from, starts, formats } = lists.get(id)!;
    const many = Math.max(-1, ...starts.keys(), ...formats.keys()) + 1;
    return `{\\listoverride\\listid${templates.indexOf(from) + 1}\\listoverridecount${many}${Array.from({ length: many }, (_, n) =>
      `{\\lfolevel${starts.has(n) ? `\\listoverridestartat${formats.has(n) ? '' : `\\levelstartat${starts.get(n)}`}` : ''}${formats.has(n) ? `\\listoverrideformat${step(formats.get(n))}` : ''}}`).join('')}\\ls${i + 1}}`;
  }).join('')}}\n` : '';
  const sheet = [...styleNumbers].map(([id, n]) => {
    const style = styles.get(id)!;
    const name = escape((child(style, 'w:name')?.attrs['w:val'] ?? id).replace(/;/g, ','));
    const base = styleNumbers.get(child(style, 'w:basedOn')?.attrs['w:val'] ?? '');
    const text = merge(usual['w:rPr'], style.attrs['w:type'] === 'paragraph' ? fromStyle(id, 'w:rPr') : {});
    if (style.attrs['w:type'] === 'character') return `{\\*\\cs${n}\\additive${look(fromStyle(id, 'w:rPr'), false)}${base === undefined ? '' : `\\sbasedon${base}`} ${name};}`;
    const next = styleNumbers.get(child(style, 'w:next')?.attrs['w:val'] ?? '');
    return `{\\s${n}${shape(merge(usual['w:pPr'], fromStyle(id, 'w:pPr')))}${look(text)}${base === undefined ? '' : `\\sbasedon${base}`}${next === undefined ? '' : `\\snext${next}`} ${name};}`;
  }).join('\n');
  const core = read(relationships(parts, '').find((r) => r.type === 'core-properties')?.target.replace(/^\//, ''));
  const info = ([['dc:title', 'title'], ['dc:creator', 'author'], ['dc:subject', 'subject'], ['cp:keywords', 'keywords']] as const).map(([tag, word]) => {
    const value = child(core, tag)?.text.trim();
    return value ? `{\\${word} ${escape(value)}}` : '';
  }).join('');
  const [size, margin] = ['w:pgSz', 'w:pgMar'].map((name) => child(last, name)?.attrs ?? {});
  const paper = `\\paperw${twips(size['w:w'] ?? '11906')}\\paperh${twips(size['w:h'] ?? '16838')}${size['w:orient'] === 'landscape' ? '\\landscape' : ''}\\margl${twips(margin['w:left'] ?? '1418')}\\margr${twips(margin['w:right'] ?? '1418')}\\margt${twips(margin['w:top'] ?? '1418')}\\margb${twips(margin['w:bottom'] ?? '1418')}`;
  const names = fonts.map((name, i) => `{\\f${i}\\fnil\\fcharset${SYMBOLS.test(name) ? 2 : 0} ${escape(name.replace(/;/g, ''))};}`).join('');
  const rtf = `{\\rtf1\\ansi\\ansicpg1252\\uc1\\deff0\\deftab${twips(child(settings, 'w:defaultTabStop')?.attrs['w:val'] ?? '720')}\n{\\fonttbl${names}}\n{\\colortbl;${colours.map((c) => `\\red${parseInt(c.slice(0, 2), 16)}\\green${parseInt(c.slice(2, 4), 16)}\\blue${parseInt(c.slice(4), 16)};`).join('')}}\n`
    + `${sheet ? `{\\stylesheet${sheet}}\n` : ''}${listTables}{\\*\\generator Foxy Word;}${info ? `{\\info${info}}` : ''}\n${paper}${facing ? '\\facingp' : ''}\\ftnbj\\aenddoc\\widowctrl\n${written.join('')}}`;
  const bytes = new Uint8Array(rtf.length);
  for (let i = 0; i < rtf.length; i++) bytes[i] = rtf.charCodeAt(i);
  return { bytes, lost };
}
