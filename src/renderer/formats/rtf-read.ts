// Reads RTF, both on its own and inside files called .doc, by writing it anew as the parts of a
// .docx. RTF is a list of orders: a word with a backslash changes something from there on, and
// braces say how long it lasts. What a group is for is said by its first word.
import { t } from '../../shared/i18n';
import { ordered, PARA_ORDER, RUN_ORDER } from './docx-common';
import { field, lineXml, linkIn, pictureKind, run, table, WordPackage, written, type Cell, type Line, type Lost, type PictureKind, type Side } from './wordml';
import { encode } from './xml';

/** Words and their values. One that is missing is off. */
type Orders = Record<string, number>;

/** Groups that hold no text of the document. Those that begin with \* and are not known are skipped as well. */
const SKIPPED = new Set(('info pntext listtext nonshppict nonesttables objdata objclass objname objtime xe tc rxe txe shprslt listpicture filetbl revtbl rsidtbl generator themedata colorschememapping datastore latentstyles '
  + 'xmlnstbl wgrffmtfilter userprops pnseclvl docvar mmathPr defchp defpap pgdsctbl ftnsep ftnsepc ftncn aftnsep aftnsepc aftncn annotation atnid atnauthor atntime atndate atnref atnparent atnicn atrfstart atrfend '
  + 'template operator hsv blipuid blipatom panose falt fontemb datafield formfield ffname ffdeftext fldtype listname leveltemplate keycode background private passwordhash themedata protusertbl').split(' '));
/** Groups that are only a wrapping around something that matters. */
const OPENED = new Set(['shppict', 'shp', 'do', 'nesttableprops', 'result', 'object', 'ud', 'cs', 'ts', 'bkmkstart', 'bkmkend', 'listtable', 'listoverridetable', 'fldinst', 'fldrslt', 'pn', 'shpinst', 'pnlvlblt', 'pnlvlbody', 'pnlvlcont']);

const TOGGLES: [string, string][] = [['b', 'b'], ['i', 'i'], ['caps', 'caps'], ['scaps', 'smallCaps'], ['strike', 'strike'], ['striked', 'dstrike'], ['outl', 'outline'], ['shad', 'shadow'], ['embo', 'emboss'], ['impr', 'imprint'], ['v', 'vanish']];
const LINES: Record<string, string> = { ul: 'single', ulw: 'words', uldb: 'double', uld: 'dotted', ulth: 'thick', uldash: 'dash', uldashd: 'dotDash', uldashdd: 'dotDotDash', ulwave: 'wave' };
const LINE_NAMES = ['none', ...Object.values(LINES)];
const PENS: Record<string, string> = {
  '000000': 'black', '0000ff': 'blue', '00ffff': 'cyan', '00ff00': 'green', ff00ff: 'magenta', ff0000: 'red', ffff00: 'yellow', ffffff: 'white', '000080': 'darkBlue', '008080': 'darkCyan',
  '008000': 'darkGreen', '800080': 'darkMagenta', '800000': 'darkRed', '808000': 'darkYellow', '808080': 'darkGray', c0c0c0: 'lightGray',
};
const NUMBERS: Record<number, string> = { 0: 'decimal', 1: 'upperRoman', 2: 'lowerRoman', 3: 'upperLetter', 4: 'lowerLetter', 5: 'ordinal', 22: 'decimalZero', 23: 'bullet', 255: 'none' };
const PAGES: Record<number, string> = {
  0: 'windows-1252', 77: 'macintosh', 128: 'shift_jis', 129: 'euc-kr', 134: 'gbk', 136: 'big5', 161: 'windows-1253', 162: 'windows-1254', 163: 'windows-1258', 177: 'windows-1255', 178: 'windows-1256', 186: 'windows-1257', 204: 'windows-1251', 222: 'windows-874', 238: 'windows-1250',
};
const CODEPAGES: Record<number, string> = { 874: 'windows-874', 932: 'shift_jis', 936: 'gbk', 949: 'euc-kr', 950: 'big5', 866: 'ibm866', 10000: 'macintosh', 65001: 'utf-8' };
const codepage = (n: number): string => CODEPAGES[n] ?? (n >= 1250 && n <= 1258 ? `windows-${n}` : 'windows-1252');
const CHARACTERS: Record<string, string> = {
  tab: '\t', line: '\u000b', page: '\u000c', column: '\u000e', emdash: '—', endash: '–', bullet: '•', lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”', emspace: '\u2003', enspace: '\u2002', qmspace: '\u2005', zwj: '\u200d', zwnj: '\u200c', ltrmark: '\u200e', rtlmark: '\u200f',
};
const SYMBOLS: Record<string, string> = { '~': '\u00a0', '-': '\u00ad', _: '\u2011' };

const SIDES: Record<string, Side> = { t: 'top', l: 'left', b: 'bottom', r: 'right' };
const RULES: Record<string, string> = { brdrs: 'single', brdrth: 'thick', brdrdb: 'double', brdrdot: 'dotted', brdrdash: 'dashed', brdrdashsm: 'dashSmallGap', brdrdashd: 'dotDash', brdrdashdd: 'dotDotDash', brdrwavy: 'wave', brdrhair: 'single', brdrtriple: 'triple' };

interface Level {
  kind: number;
  start: number;
  label: string;
  para: Orders;
  look: Orders;
}
interface Style {
  name: string;
  kind: 'paragraph' | 'character';
  basedOn?: number;
  para: Orders;
  look: Orders;
}
interface Picture {
  kind?: PictureKind;
  about: Orders;
  hex: string;
  data?: Uint8Array;
}
interface Group {
  to: string;
  look: Orders;
  para: Orders;
  /** How many characters stand in for one that is written as a number. */
  uc: number;
  first: boolean;
  optional: boolean;
  flow: Flow;
  text: string;
  picture?: Picture;
  open?: boolean;
}

/** Paragraphs and tables as they come: in the text itself, in a note, or at the top of a page. */
class Flow {
  readonly out: string[] = [];
  /** Something has been written since the last paragraph ended. */
  begun = false;
  endnote = false;
  private inline = '';
  private links: { address: string; inside: string }[] = [];
  private readonly tables: { rows: Cell[][]; row: Cell[]; cell: string }[] = [];

  constructor(private readonly pack: WordPackage) {}

  put(xml: string): void {
    const link = this.links.at(-1);
    if (link) link.inside += xml;
    else this.inline += xml;
    this.begun ||= !!xml;
  }
  openLink(address: string): void {
    this.links.push({ address, inside: '' });
  }
  closeLink(): void {
    const link = this.links.pop();
    if (link?.inside) this.put(this.pack.link(link.address, link.inside));
  }

  /** Whole paragraphs that stand on their own, before the one that is being written. */
  add(xml: string): void {
    const table = this.tables.at(-1);
    if (table) table.cell += xml;
    else if (xml) this.out.push(xml);
  }
  private level(depth: number): void {
    while (this.tables.length > depth) {
      const { rows, row, cell } = this.tables.pop()!;
      if (cell) row.push({ content: cell });
      if (row.length) rows.push(row);
      if (rows.length) this.add(table(rows));
    }
    while (this.tables.length < depth) this.tables.push({ rows: [], row: [], cell: '' });
  }
  paragraph(properties: string, depth: number): void {
    // A link can go on in the next paragraph, but in Word each paragraph has its own.
    const open = this.links.map(({ address }) => address);
    while (this.links.length) this.closeLink();
    const content = this.inline;
    this.inline = '';
    this.links = open.map((address) => ({ address, inside: '' }));
    this.begun = false;
    this.level(depth);
    this.add(`<w:p>${properties && `<w:pPr>${properties}</w:pPr>`}${content}</w:p>`);
  }
  cell(properties: string, depth: number): void {
    this.paragraph(properties, depth);
    const table = this.tables[depth - 1];
    table.row.push({ content: table.cell });
    table.cell = '';
  }
  row(depth: number, about: Omit<Cell, 'content'>[]): void {
    this.level(depth);
    const table = this.tables[depth - 1];
    table.row.forEach((cell, i) => Object.assign(cell, about[i]));
    if (table.row.length) table.rows.push(table.row);
    table.row = [];
  }
  /** Word writes what a section looks like in its last paragraph. */
  section(xml: string): void {
    this.level(0);
    const last = this.out.at(-1);
    const properties = `<w:sectPr>${xml}</w:sectPr>`;
    if (last?.startsWith('<w:p><w:pPr>')) this.out[this.out.length - 1] = last.replace('</w:pPr>', `${properties}</w:pPr>`);
    else if (last?.startsWith('<w:p>')) this.out[this.out.length - 1] = last.replace('<w:p>', `<w:p><w:pPr>${properties}</w:pPr>`);
    else this.out.push(`<w:p><w:pPr>${properties}</w:pPr></w:p>`);
  }
  finish(): string {
    this.level(0);
    return this.out.join('');
  }
}

export function rtfToParts(file: Uint8Array, lost: Set<Lost> = new Set()): Record<string, Uint8Array> {
  let source = '';
  for (let i = 0; i < file.length; i += 0x8000) source += String.fromCharCode(...file.subarray(i, i + 0x8000));
  for (const [what, sign] of [['comments', /\{\\\*\\annotation\b/], ['changes', /\\deleted\b/], ['objects', /\\objdata\b/], ['formulas', /\\mmath\b/]] as const) if (sign.test(source)) lost.add(what);
  if (!/^\s*\{\\rtf/.test(source)) throw new Error(t('error.notWord', { reason: 'RTF' }));
  const { parts, usual } = convert(source);
  // Without styles, the ordinary look is the one that most of the text has.
  return usual ? convert(source, usual).parts : parts;
}

function convert(source: string, ordinary?: Orders): { parts: Record<string, Uint8Array>; usual?: Orders } {
  const pack = new WordPackage();
  const body = new Flow(pack);
  const fonts = new Map<number, { name: string; page: string; symbols: boolean }>();
  const colours: string[] = [];
  const styles = new Map<string, Style>();
  const lists = new Map<number, Level[]>();
  const overrides = new Map<number, { list: number; starts: Map<number, number>; formats: Map<number, Level> }>();
  const tally = new Map<string, number>();
  const paper: Orders = { paperw: 12240, paperh: 15840, margl: 1800, margr: 1800, margt: 1440, margb: 1440 };
  let [deff, ansi] = [0, 'windows-1252'];

  // What is being put together at the moment.
  let colour = { red: -1, green: 0, blue: 0 };
  let font = { number: 0, charset: 0, page: 0 };
  let style: { number: number; kind: Style['kind']; basedOn?: number } = { number: 0, kind: 'paragraph' };
  let levels: Level[] = [];
  let level: Level = { kind: 0, start: 1, label: '', para: {}, look: {} };
  let listId = 0;
  let override = { list: 0, ls: 0, level: -1, starts: new Map<number, number>(), formats: new Map<number, Level>() };
  let row: { left: number; edges: number[]; cells: Omit<Cell, 'content'>[]; next: Omit<Cell, 'content'> } = { left: 0, edges: [], cells: [], next: {} };
  /** The line that is being described. */
  let line: Line | undefined;
  let section: { about: Orders; margins: string } = { about: {}, margins: '' };
  const marks = new Map<string, number>();
  let series = 0;

  let group: Group = { to: 'text', look: {}, para: {}, uc: 1, first: false, optional: false, flow: body, text: '' };
  const stack: Group[] = [];

  /** Orders are numbers, so lines around paragraphs are kept here and pointed at. */
  const lines: Line[] = [];

  // ---- orders as XML
  const styleOf = (para: Orders): Style | undefined => styles.get(`p${para.s ?? 0}`);
  const same = (a: Orders, b: Orders, ...words: string[]) => words.every((word) => (a[word] ?? 0) === (b[word] ?? 0));
  const size = (look: Orders) => look.fs ?? 24;
  const lookXml = (look: Orders, base: Orders): string => {
    let xml = '';
    const character = look.cs === undefined ? undefined : styles.get(`c${look.cs}`);
    if (character) {
      xml += `<w:rStyle w:val="C${look.cs}"/>`;
      base = { ...base, ...character.look }; // What the style says need not be said again.
    }
    const name = fonts.get(look.f ?? deff)?.name;
    if (name && (look.f ?? deff) !== (base.f ?? deff)) xml += `<w:rFonts w:ascii="${encode(name)}" w:hAnsi="${encode(name)}" w:cs="${encode(name)}"/>`;
    for (const [word, tag] of TOGGLES) if (!same(look, base, word)) xml += `<w:${tag}${look[word] ? '' : ' w:val="0"'}/>`;
    if (!same(look, base, 'cf')) xml += `<w:color w:val="${colours[look.cf ?? 0] || 'auto'}"/>`;
    if (!same(look, base, 'expndtw')) xml += `<w:spacing w:val="${look.expndtw ?? 0}"/>`;
    if (!same(look, base, 'up')) xml += `<w:position w:val="${look.up ?? 0}"/>`;
    if (size(look) !== size(base)) xml += `<w:sz w:val="${size(look)}"/><w:szCs w:val="${size(look)}"/>`;
    const pen = PENS[colours[look.highlight ?? 0]];
    if (pen) xml += `<w:highlight w:val="${pen}"/>`;
    if (!same(look, base, 'line')) xml += `<w:u w:val="${LINE_NAMES[look.line ?? 0]}"/>`;
    if (look.chcbpat && colours[look.chcbpat]) xml += `<w:shd w:val="clear" w:color="auto" w:fill="${colours[look.chcbpat]}"/>`;
    if (!same(look, base, 'raised')) xml += `<w:vertAlign w:val="${['baseline', 'superscript', 'subscript'][look.raised ?? 0]}"/>`;
    return xml;
  };
  const paraXml = (para: Orders, base: Orders): string => {
    let xml = '';
    for (const [word, tag] of [['keepn', 'keepNext'], ['keep', 'keepLines'], ['pagebb', 'pageBreakBefore'], ['contextualspace', 'contextualSpacing']] as const) if (!same(para, base, word)) xml += `<w:${tag}${para[word] ? '' : ' w:val="0"'}/>`;
    const list = para.ls && overrides.has(para.ls) ? lists.get(overrides.get(para.ls)!.list) : undefined;
    if (list) xml += `<w:numPr><w:ilvl w:val="${Math.min(8, para.ilvl ?? 0)}"/><w:numId w:val="${para.ls}"/></w:numPr>`;
    else if (base.ls) xml += '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="0"/></w:numPr>';
    const borders = (['t', 'l', 'b', 'r'] as const).filter((side) => para[`line-${side}`]);
    if (borders.length) xml += `<w:pBdr>${borders.map((side) => lineXml(SIDES[side], lines[para[`line-${side}`] - 1], Math.round((para.brsp ?? 0) / 20))).join('')}</w:pBdr>`;
    if (para.cbpat && colours[para.cbpat]) xml += `<w:shd w:val="clear" w:color="auto" w:fill="${colours[para.cbpat]}"/>`;
    const tabs = Object.keys(para).filter((word) => /^tx/.test(word) && base[word] === undefined);
    if (tabs.length) xml += `<w:tabs>${tabs.map((word) => `<w:tab w:val="${['left', 'center', 'right', 'decimal'][para[word] % 10]}"${['', ' w:leader="dot"', ' w:leader="hyphen"', ' w:leader="underscore"'][Math.floor(para[word] / 10)]} w:pos="${word.slice(2)}"/>`).join('')}</w:tabs>`;
    if (!same(para, base, 'sb', 'sa', 'sl', 'slmult')) {
      const { sb = 0, sa = 0, sl = 0, slmult = 0 } = para;
      xml += `<w:spacing w:before="${sb}" w:after="${sa}"${sl ? ` w:line="${Math.abs(sl)}" w:lineRule="${slmult ? 'auto' : sl < 0 ? 'exact' : 'atLeast'}"` : ' w:line="240" w:lineRule="auto"'}/>`;
    }
    // The list has said how far in its paragraphs go.
    const usual = list ? { ...base, li: list[para.ilvl ?? 0]?.para.li ?? 0, fi: list[para.ilvl ?? 0]?.para.fi ?? 0 } : base;
    if (!same(para, usual, 'li', 'ri', 'fi')) {
      const { li = 0, ri = 0, fi = 0 } = para;
      xml += `<w:ind w:left="${li}"${ri || usual.ri ? ` w:right="${ri}"` : ''}${fi < 0 ? ` w:hanging="${-fi}"` : ` w:firstLine="${fi}"`}/>`;
    }
    if (!same(para, base, 'q')) xml += `<w:jc w:val="${['left', 'center', 'right', 'both'][para.q ?? 0]}"/>`;
    return xml;
  };
  const paragraphXml = (para: Orders): string => {
    const known = para.s && styleOf(para) ? `<w:pStyle w:val="P${para.s}"/>` : '';
    return known + paraXml(para, styleOf(para)?.para ?? {});
  };
  const sectionXml = (): string => {
    const { about, margins } = section;
    const value = (word: string, usual: string) => about[word] ?? paper[usual];
    const kind = ['continuous', 'nextColumn', '', 'evenPage', 'oddPage'][about.break ?? 2];
    return `${margins}${kind ? `<w:type w:val="${kind}"/>` : ''}<w:pgSz w:w="${value('pgwsxn', 'paperw')}" w:h="${value('pghsxn', 'paperh')}"${about.lndscpsxn || paper.landscape ? ' w:orient="landscape"' : ''}/>`
      + `<w:pgMar w:top="${Math.abs(value('margtsxn', 'margt'))}" w:right="${value('margrsxn', 'margr')}" w:bottom="${Math.abs(value('margbsxn', 'margb'))}" w:left="${value('marglsxn', 'margl')}" w:header="${about.headery ?? 720}" w:footer="${about.footery ?? 720}" w:gutter="0"/>`
      + `${about.pgnstarts !== undefined ? `<w:pgNumType w:start="${about.pgnstarts}"/>` : ''}${about.cols > 1 ? `<w:cols w:num="${about.cols}" w:space="${about.colsx ?? 720}"/>` : ''}${about.titlepg ? '<w:titlePg/>' : ''}`;
  };
  const depth = (para: Orders): number => (para.itap === 0 ? 0 : (para.itap ?? 1) > 1 ? para.itap : para.intbl ? 1 : 0);

  // ---- text on its way
  let bytes = ''; // Characters that depend on the typeface.
  let text = '';
  const decode = () => {
    if (!bytes) return;
    const about = fonts.get(group.look.f ?? deff);
    if (about?.symbols && group.to === 'text') text += bytes.replace(/[\x20-\xff]/g, (c) => String.fromCharCode(0xf000 + c.charCodeAt(0)));
    else text += /[\x80-\xff]/.test(bytes) ? new TextDecoder(group.to === 'text' ? (about?.page ?? ansi) : ansi).decode(Uint8Array.from(bytes, (c) => c.charCodeAt(0))) : bytes;
    bytes = '';
  };
  const flush = () => {
    decode();
    if (!text) return;
    const said = text;
    text = '';
    if (group.to !== 'text') {
      group.text += said;
      return;
    }
    const { look, para, flow } = group;
    if (look.deleted) return;
    const xml = lookXml(look, styleOf(para)?.look ?? ordinary ?? {});
    const key = `${look.f ?? deff} ${size(look)}`;
    tally.set(key, (tally.get(key) ?? 0) + said.length);
    if (!fonts.get(look.f ?? deff)?.symbols) return flow.put(run(written(said), xml));
    const name = encode(fonts.get(look.f ?? deff)!.name);
    for (const piece of said.split(/([\uf000-\uf0ff])/).filter(Boolean)) {
      const code = piece.charCodeAt(0);
      flow.put(run(code >= 0xf000 && code <= 0xf0ff ? (code === 0xf020 ? '<w:t xml:space="preserve"> </w:t>' : `<w:sym w:font="${name}" w:char="${code.toString(16).toUpperCase()}"/>`) : written(piece), xml));
    }
  };
  const say = (characters: string) => {
    decode();
    text += characters;
  };

  // ---- groups
  const begin = (word: string): boolean => {
    const { to } = group;
    if (group.optional && !OPENED.has(word) && !(to === 'styles')) {
      group.to = 'skip';
      return true;
    }
    if (SKIPPED.has(word)) {
      group.to = 'skip';
      return true;
    }
    const fresh = (kind: string, orders = false) => {
      group.to = kind;
      group.text = '';
      if (orders) [group.look, group.para] = [{}, {}];
      return true;
    };
    switch (word) {
      case 'fonttbl': return fresh('fonts');
      case 'colortbl': return fresh('colours');
      case 'stylesheet': return fresh('styles');
      case 'listtable': case 'listoverridetable': return fresh('lists');
      case 'list':
        levels = [];
        return fresh('list');
      case 'listlevel':
        level = { kind: 0, start: 1, label: '', para: {}, look: {} };
        return fresh('level', true);
      case 'leveltext': return fresh('leveltext');
      case 'levelnumbers': return fresh('skip');
      case 'listoverride':
        override = { list: 0, ls: 0, level: -1, starts: new Map(), formats: new Map() };
        return fresh('override');
      case 'lfolevel':
        override.level++;
        return true;
      case 'upr': return fresh('twice');
      case 'ud': return fresh('text');
      case 'field':
        group.open = false;
        return true;
      case 'fldinst': return fresh('instruction');
      case 'fldrslt': {
        const owner = stack.at(-1)!;
        fieldBegins(owner);
        group.to = owner.to;
        return true;
      }
      case 'pict':
        if (to === 'skip') return true;
        group.picture = { about: {}, hex: '' };
        return fresh('picture');
      case 'footnote':
        group.flow = new Flow(pack);
        return fresh('text', true);
      case 'header': case 'headerl': case 'headerr': case 'headerf': case 'footer': case 'footerl': case 'footerr': case 'footerf':
        group.flow = new Flow(pack);
        return fresh('text', true);
      case 'shpinst': case 'do': return fresh('shape');
      case 'sp': case 'sn': case 'sv': return true;
      case 'shptxt': case 'dptxbxtext':
        group.flow = new Flow(pack);
        return fresh('text', true);
      case 'bkmkstart': case 'bkmkend': return fresh(word);
      case 'pn': return fresh('pn', true);
      case 'pntxta': case 'pntxtb': return fresh('skip');
      case 'result': return fresh(stack.at(-1)?.to === 'skip' ? 'skip' : 'text');
      default: return false;
    }
  };
  /** Every group remembers its first word, since that says what to do when it ends. */
  const names = new WeakMap<Group, string>();

  const fieldBegins = (owner: Group) => {
    const instruction = owner.text.trim();
    owner.open = true;
    const address = linkIn(instruction);
    const symbol = /^SYMBOL\s+(\d+)(?:.*?\\f\s+"([^"]+)")?/i.exec(instruction);
    if (address) {
      owner.flow.openLink(address);
      owner.text = 'link';
    } else if (symbol) {
      const code = Number(symbol[1]);
      owner.flow.put(run(`<w:sym w:font="${encode(symbol[2] ?? 'Symbol')}" w:char="${(code < 256 ? 0xf000 + code : code).toString(16).toUpperCase()}"/>`));
      owner.text = '';
    } else if (instruction && !/^(FORM|EMBED|SHAPE|MACROBUTTON)/i.test(instruction)) {
      owner.flow.put(field(instruction, '').replace('<w:r><w:fldChar w:fldCharType="end"/></w:r>', ''));
      owner.text = 'field';
    } else owner.text = '';
  };
  const endParagraph = (para = group.para) => {
    flush();
    group.flow.paragraph(paragraphXml(para), depth(para));
    if (!para.ls) series++;
  };

  const end = (closed: Group, outer: Group) => {
    const name = names.get(closed) ?? '';
    const said = closed.text;
    switch (name) {
      case 'fldinst':
        outer.text += said;
        return;
      case 'field':
        if (!closed.open && said.trim()) fieldBegins(closed);
        if (closed.text === 'link') closed.flow.closeLink();
        else if (closed.text === 'field') closed.flow.put('<w:r><w:fldChar w:fldCharType="end"/></w:r>');
        if (closed.to === 'instruction') outer.text += said;
        return;
      case 'leveltext': {
        // The first character says how many there are, and those below ten are numbers of levels.
        const letters = said.slice(1, 1 + said.charCodeAt(0));
        level.label = letters.replace(/[\0-\x08]/g, (c) => `%${c.charCodeAt(0) + 1}`);
        return;
      }
      case 'listlevel': {
        const made = { ...level, para: closed.para, look: closed.look };
        if (outer.to === 'override') override.formats.set(override.level, made);
        else levels.push(made);
        return;
      }
      case 'list':
        lists.set(listId, levels);
        return;
      case 'listoverride':
        overrides.set(override.ls, override);
        return;
      case 'pict': {
        const picture = closed.picture!;
        const { about } = picture;
        const data = picture.data ?? Uint8Array.from(picture.hex.match(/[\da-f]{2}/gi) ?? [], (pair) => parseInt(pair, 16));
        const kind = pictureKind(data) ?? picture.kind;
        if (!kind || !data.length) return;
        const measure = (goal: string, pixels: string, scale: string) => ((about[goal] ?? (about[pixels] ?? 100) * 15) / 20) * ((about[scale] ?? 100) / 100);
        return outer.flow.put(run(pack.picture(data, kind, measure('picwgoal', 'picw', 'picscalex'), measure('pichgoal', 'pich', 'picscaley'))));
      }
      case 'footnote':
        if (closed.flow.begun || !closed.flow.out.length) closed.flow.paragraph(paragraphXml(closed.para), 0);
        return outer.flow.put(pack.note(closed.flow.endnote ? 'endnote' : 'footnote', closed.flow.finish()));
      case 'shptxt': case 'dptxbxtext':
        if (closed.flow.begun) closed.flow.paragraph(paragraphXml(closed.para), 0);
        return stack.findLast((each) => each.flow !== closed.flow && each.to !== 'skip')?.flow.add(closed.flow.finish());
      case 'bkmkstart': {
        if (marks.has(said)) return;
        const id = marks.size + 1;
        marks.set(said, id);
        return outer.flow.put(`<w:bookmarkStart w:id="${id}" w:name="${encode(said)}"/>`);
      }
      case 'bkmkend':
        if (!marks.get(said)) return;
        outer.flow.put(`<w:bookmarkEnd w:id="${marks.get(said)}"/>`);
        marks.set(said, 0); // It has ended, and a name can only be used once.
        return;
      case 'pn': {
        // Lists as they were before Word 97.
        const { bullet, kind = 0, pnstart = 1 } = closed.look;
        const ls = bullet ? 9000 : 9001 + series;
        lists.set(ls, [{ kind: bullet ? 23 : kind, start: pnstart, label: bullet ? '•' : '%1.', para: { li: 360, fi: -360 }, look: {} }]);
        overrides.set(ls, { list: ls, starts: new Map(), formats: new Map() });
        outer.para.ls = ls;
        return;
      }
    }
    if (/^(header|footer)[lrf]?$/.test(name)) {
      if (closed.flow.begun || !closed.flow.out.length) closed.flow.paragraph(paragraphXml(closed.para), 0);
      section.margins += pack.margin(name.slice(0, 6) as 'header' | 'footer', ({ f: 'first', l: 'even' } as const)[name.slice(6) as 'f'] ?? 'default', closed.flow.finish());
    } else if (closed.to === outer.to && /^(instruction|leveltext|bkmkstart|bkmkend)$/.test(closed.to)) {
      outer.text += said; // Only a group inside the group, for one or other reason.
    } else if (outer.to === 'styles' && closed.to === 'styles') {
      const called = said.replace(/;\s*$/, '').trim();
      if (style.kind === 'paragraph' || name === 'cs') styles.set(`${style.kind[0]}${style.number}`, { name: called.split(',')[0], kind: style.kind, basedOn: style.basedOn, para: closed.para, look: closed.look });
      style = { number: 0, kind: 'paragraph' };
    }
  };

  // ---- orders
  const order = (word: string, given: number | undefined): void => {
    const value = given ?? 1;
    const { look, para, to } = group;
    if (to === 'fonts') {
      if (word === 'f') font = { number: value, charset: 0, page: 0 };
      else if (word === 'fcharset') font.charset = value;
      else if (word === 'cpg') font.page = value;
      return;
    }
    if (to === 'colours') {
      if (word === 'red' || word === 'green' || word === 'blue') colour[word] = value;
      return;
    }
    if (to === 'picture') {
      const { picture } = group;
      if (/blip$|^wmetafile$/.test(word)) picture!.kind = ({ pngblip: 'png', jpegblip: 'jpeg', emfblip: 'emf', wmetafile: 'wmf' } as const)[word as 'pngblip'];
      else picture!.about[word] = value;
      return;
    }
    if (to === 'level') {
      if (word === 'levelnfc') level.kind = value;
      else if (word === 'levelstartat') level.start = value;
    } else if (to === 'list' && word === 'listid') listId = value;
    else if (to === 'override') {
      if (word === 'listid') override.list = value;
      else if (word === 'ls') override.ls = value;
      else if (word === 'levelstartat') override.starts.set(override.level, value);
      return;
    } else if (to === 'pn') {
      const kind = { pndec: 0, pnucrm: 1, pnlcrm: 2, pnucltr: 3, pnlcltr: 4 }[word];
      if (word === 'pnlvlblt') look.bullet = 1;
      else if (kind !== undefined) look.kind = kind;
      else if (word === 'pnstart') look.pnstart = value;
      return;
    } else if (to === 'styles') {
      if (word === 's') style = { number: value, kind: 'paragraph' };
      else if (word === 'cs') style = { number: value, kind: 'character' };
      else if (word === 'ts') style = { number: value, kind: 'paragraph' };
      else if (word === 'sbasedon') style.basedOn = value;
    }
    if (CHARACTERS[word] !== undefined) return say(CHARACTERS[word]);
    // Everything from here on changes how the text looks, so what has been said before keeps its look.
    if (word in LINES || word === 'ulnone') {
      flush();
      look.line = word === 'ulnone' || given === 0 ? 0 : LINE_NAMES.indexOf(LINES[word]);
      return;
    }
    if (word in RULES) {
      if (line) line.kind = RULES[word];
      return;
    }
    switch (word) {
      case 'plain':
        flush();
        group.look = {};
        return;
      case 'f': case 'fs': case 'cf': case 'highlight': case 'chcbpat': case 'cs': case 'expndtw':
      case 'b': case 'i': case 'caps': case 'scaps': case 'strike': case 'striked': case 'outl': case 'shad': case 'embo': case 'impr': case 'v': case 'deleted':
        flush();
        look[word] = value;
        return;
      case 'cb': return;
      case 'super': case 'sub': case 'nosupersub':
        flush();
        look.raised = word === 'super' && value ? 1 : word === 'sub' && value ? 2 : 0;
        return;
      case 'up': case 'dn':
        flush();
        look.up = (word === 'up' ? 1 : -1) * (given ?? 6);
        return;
      case 'pard':
        flush();
        group.para = {};
        return;
      case 'ql': case 'qc': case 'qr': case 'qj':
        para.q = 'lcrj'.indexOf(word[1]);
        return;
      case 's': case 'li': case 'ri': case 'fi': case 'sb': case 'sa': case 'sl': case 'slmult': case 'keepn': case 'keep': case 'pagebb': case 'contextualspace': case 'ls': case 'ilvl': case 'intbl': case 'itap':
        para[word] = value;
        return;
      case 'lin': para.li = value; return;
      case 'cbpat': case 'brsp': para[word] = value; return;
      case 'brdrt': case 'brdrl': case 'brdrb': case 'brdrr':
        line = { kind: 'none', size: 4 };
        para[`line-${word[4]}`] = lines.push(line);
        return;
      case 'clbrdrt': case 'clbrdrl': case 'clbrdrb': case 'clbrdrr':
        line = { kind: 'none', size: 4 };
        row.next.lines = { ...row.next.lines, [SIDES[word[6]]]: line };
        return;
      case 'trbrdrt': case 'trbrdrl': case 'trbrdrb': case 'trbrdrr': case 'trbrdrh': case 'trbrdrv': case 'brdrbtw': case 'box': line = undefined; return;
      case 'brdrw': if (line) line.size = value / 2.5; return;
      case 'brdrcf': if (line) line.colour = colours[value] || undefined; return;
      case 'clvmgf': row.next.tall = 'restart'; return;
      case 'clvmrg': row.next.tall = 'continue'; return;
      case 'clvertalc': row.next.align = 'center'; return;
      case 'clvertalb': row.next.align = 'bottom'; return;
      case 'clcbpat': row.next.fill = colours[value] || undefined; return;
      case 'tqc': para.tab = 1; return;
      case 'tqr': para.tab = 2; return;
      case 'tqdec': para.tab = 3; return;
      case 'tldot': case 'tlhyph': case 'tlul': para.leader = { tldot: 1, tlhyph: 2, tlul: 3 }[word]; return;
      case 'tx':
        para[`tx${value}`] = (para.tab ?? 0) + 10 * (para.leader ?? 0);
        delete para.tab;
        delete para.leader;
        return;
    }
    if (to !== 'text') return;
    switch (word) {
      case 'par': return endParagraph();
      case 'cell':
        flush();
        return group.flow.cell(paragraphXml(para), 1);
      case 'nestcell':
        flush();
        return group.flow.cell(paragraphXml(para), Math.max(2, para.itap ?? 2));
      case 'trowd': row = { left: 0, edges: [], cells: [], next: {} }; return;
      case 'trleft': row.left = value; return;
      case 'cellx':
        for (const [side, { kind }] of Object.entries(row.next.lines ?? {})) if (kind === 'none') delete row.next.lines![side as Side];
        row.cells.push({ ...row.next, width: Math.max(1, value - (row.edges.at(-1) ?? row.left)) });
        row.edges.push(value);
        row.next = {};
        return;
      case 'row': case 'nestrow': return group.flow.row(word === 'row' ? 1 : Math.max(2, para.itap ?? 2), row.cells);
      case 'sect':
        if (group.flow.begun || text || bytes) endParagraph();
        return group.flow.section(sectionXml());
      case 'sectd':
        section = { about: {}, margins: '' };
        return;
      case 'sbknone': section.about.break = 0; return;
      case 'sbkcol': section.about.break = 1; return;
      case 'sbkpage': section.about.break = 2; return;
      case 'sbkeven': section.about.break = 3; return;
      case 'sbkodd': section.about.break = 4; return;
      case 'pgwsxn': case 'pghsxn': case 'marglsxn': case 'margrsxn': case 'margtsxn': case 'margbsxn': case 'headery': case 'footery': case 'lndscpsxn': case 'titlepg': case 'cols': case 'colsx': case 'pgnstarts':
        section.about[word] = value;
        return;
      case 'paperw': case 'paperh': case 'margl': case 'margr': case 'margt': case 'margb': case 'landscape': case 'facingp':
        paper[word] = value;
        return;
      case 'deff': deff = value; return;
      case 'ansicpg': ansi = codepage(value); return;
      case 'mac': ansi = 'macintosh'; return;
      case 'ftnalt': group.flow.endnote = true; return;
      case 'chftn':
        flush();
        // In the text the mark is written together with the note. In the note it is the first thing.
        if (group.flow !== body && !group.flow.out.length) group.flow.put('<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteRef/></w:r>');
        return;
      case 'chpgn':
        flush();
        return group.flow.put(field('PAGE', run('<w:t>1</w:t>')));
    }
  };

  // ---- word by word
  const TOKEN = /\\([a-zA-Z]+)(-?\d+)? ?|\\'([\da-fA-F]{2})|\\([^a-zA-Z])|([{}])|[\r\n]+|([^\\{}\r\n]+)/y;
  let ignore = 0;
  for (let match = TOKEN.exec(source); match; match = TOKEN.exec(source)) {
    const [, word, digits, hex, symbol, brace, plain] = match;
    if (brace === '{') {
      flush();
      ignore = 0;
      stack.push(group);
      group = { ...group, look: { ...group.look }, para: { ...group.para }, first: true, optional: false, text: '', open: undefined, to: group.to === 'twice' ? 'skip' : group.to };
      continue;
    }
    if (brace) {
      flush();
      ignore = 0;
      const outer = stack.pop();
      if (!outer) break;
      if (group.to !== 'skip') end(group, outer);
      // The paragraph is the same one after a group as in it, whatever was said about it there.
      if (group.to === 'text' && outer.to === 'text' && group.flow === outer.flow && Object.keys(outer.para).length === 0) outer.para = group.para;
      group = outer;
      continue;
    }
    if (symbol === '*' && group.first) {
      group.optional = true;
      continue;
    }
    if (word !== undefined) {
      if (word === 'bin') {
        const length = Math.max(0, Number(digits ?? 0));
        if (group.picture) group.picture.data = Uint8Array.from(source.slice(TOKEN.lastIndex, TOKEN.lastIndex + length), (c) => c.charCodeAt(0));
        TOKEN.lastIndex += length;
        continue;
      }
      if (ignore) {
        ignore--;
        continue;
      }
      const first = group.first;
      group.first = false;
      if (first) names.set(group, word);
      if (group.to === 'skip') continue;
      if (first && begin(word)) continue;
      if (word === 'u') {
        const code = Number(digits);
        say(String.fromCharCode(code < 0 ? code + 0x10000 : code));
        ignore = group.uc;
      } else if (word === 'uc') group.uc = Number(digits ?? 1);
      else if ((SKIPPED.has(word) || word === 'fldinst' || word === 'pict' || word === 'footnote') && !first && begin(word)) names.set(group, word);
      else order(word, digits === undefined ? undefined : Number(digits));
      continue;
    }
    group.first = false;
    if (group.to === 'skip') continue;
    if (hex !== undefined) {
      if (ignore) ignore--;
      else if (group.to === 'leveltext' && parseInt(hex, 16) < 0x20) say(String.fromCharCode(parseInt(hex, 16)));
      else bytes += String.fromCharCode(parseInt(hex, 16));
      continue;
    }
    if (symbol !== undefined) {
      if (ignore) ignore--;
      else if (symbol === '\n' || symbol === '\r') order('par', undefined);
      else if (symbol === '\t') say('\t');
      else if (SYMBOLS[symbol]) say(SYMBOLS[symbol]);
      else if (/[\\{}]/.test(symbol)) bytes += symbol;
      continue;
    }
    if (plain === undefined) continue;
    const rest = ignore ? plain.slice(ignore) : plain;
    ignore = Math.max(0, ignore - plain.length);
    if (group.to === 'picture') group.picture!.hex += rest.replace(/\s+/g, '');
    else if (group.to === 'colours') {
      for (const character of rest) {
        if (character !== ';') continue;
        colours.push(colour.red < 0 ? '' : [colour.red, colour.green, colour.blue].map((n) => (n & 255).toString(16).padStart(2, '0')).join(''));
        colour = { red: -1, green: 0, blue: 0 };
      }
    } else if (group.to === 'fonts') {
      bytes += rest;
      if (!rest.includes(';')) continue;
      flush();
      const name = group.text.replace(/;[\s\S]*$/, '').trim();
      group.text = '';
      fonts.set(font.number, { name, page: font.page ? codepage(font.page) : font.charset ? (PAGES[font.charset] ?? ansi) : ansi, symbols: font.charset === 2 && /symbol|wingdings|webdings|dingbats/i.test(name) });
    } else bytes += rest;
  }
  flush();
  if (body.begun) body.paragraph(paragraphXml(group.para), depth(group.para));

  // ---- the rest of the parts
  const [most] = [...tally].sort((a, b) => b[1] - a[1]);
  const normal = styles.get('p0');
  const usual = !normal && !ordinary && most ? { f: Number(most[0].split(' ')[0]), fs: Number(most[0].split(' ')[1]) } : undefined;
  const base = normal?.look ?? ordinary ?? {};
  const name = encode(fonts.get(base.f ?? deff)?.name || 'Times New Roman');
  const defaults = `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${name}" w:hAnsi="${name}" w:cs="${name}"/><w:sz w:val="${size(base)}"/><w:szCs w:val="${size(base)}"/></w:rPr></w:rPrDefault></w:docDefaults>`;
  const stylesXml = [...styles].map(([key, { name, kind, para, look, basedOn }]) => {
    const id = `${key[0].toUpperCase()}${key.slice(1)}`;
    // RTF says all of a style every time. In Word it is enough to say how it differs from another.
    const from = `${key[0]}${basedOn}`;
    const parent = from === key ? undefined : styles.get(from);
    const [shape, face] = [kind === 'paragraph' ? paraXml(para, parent?.para ?? {}) : '', lookXml({ ...look, cs: undefined! }, parent?.look ?? base)];
    return `<w:style w:type="${kind}"${key === 'p0' ? ' w:default="1"' : ''} w:styleId="${id}"><w:name w:val="${encode(key === 'p0' ? 'Normal' : name || id)}"/>${parent ? `<w:basedOn w:val="${from.toUpperCase()}"/>` : ''}${ordered(shape, PARA_ORDER, 'w:pPr')}${ordered(face, RUN_ORDER, 'w:rPr')}</w:style>`;
  }).join('') || '<w:style w:type="paragraph" w:default="1" w:styleId="P0"><w:name w:val="Normal"/></w:style>';
  const levelXml = ({ kind, start, label, para, look }: Level, n: number): string => {
    const typeface = look.f === undefined ? undefined : fonts.get(look.f)?.name;
    return `<w:lvl w:ilvl="${n}"><w:start w:val="${start}"/><w:numFmt w:val="${NUMBERS[kind] ?? 'decimal'}"/><w:lvlText w:val="${encode(label)}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${para.li ?? 0}"${(para.fi ?? 0) < 0 ? ` w:hanging="${-para.fi}"` : ` w:firstLine="${para.fi ?? 0}"`}/></w:pPr>${typeface ? `<w:rPr><w:rFonts w:ascii="${encode(typeface)}" w:hAnsi="${encode(typeface)}" w:hint="default"/></w:rPr>` : ''}</w:lvl>`;
  };
  const abstract = [...lists].map(([id, levels], i) => ({ id, i, xml: `<w:abstractNum w:abstractNumId="${i}">${levels.slice(0, 9).map(levelXml).join('')}</w:abstractNum>` }));
  const numbersXml = [...overrides].map(([ls, { list, starts, formats }]) => {
    const kind = abstract.find(({ id }) => id === list);
    return kind ? `<w:num w:numId="${ls}"><w:abstractNumId w:val="${kind.i}"/>${[...new Set([...starts.keys(), ...formats.keys()])].map((n) => `<w:lvlOverride w:ilvl="${n}">${starts.has(n) ? `<w:startOverride w:val="${starts.get(n)}"/>` : ''}${formats.has(n) ? levelXml(formats.get(n)!, n) : ''}</w:lvlOverride>`).join('')}</w:num>` : '';
  }).join('');
  const parts = pack.finish(body.finish() || '<w:p/>', sectionXml(), defaults + stylesXml, numbersXml && abstract.map(({ xml }) => xml).join('') + numbersXml, paper.facingp ? '<w:evenAndOddHeaders/>' : '');
  return { parts, usual };
}
