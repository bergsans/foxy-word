// Puts together a Word document from what another format can tell. The readers of older formats
// write their text as WordprocessingML with this, and from there everything goes the usual way.
import { bytes } from './docx-common';
import { encode } from './xml';

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const CONTENT = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
const DRAWING: Record<string, string> = {
  wp: 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing', a: 'http://schemas.openxmlformats.org/drawingml/2006/main', pic: 'http://schemas.openxmlformats.org/drawingml/2006/picture',
};
const NAMESPACES = Object.entries({ w: 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', r: OFFICE, ...DRAWING }).map(([prefix, address]) => ` xmlns:${prefix}="${address}"`).join('');

/** What a format cannot hold, or we cannot read. Their names are in locales, under `lost`. */
export type Lost = 'comments' | 'changes' | 'shapes' | 'formulas' | 'pictures' | 'objects' | 'macros';

export type PictureKind = 'png' | 'jpeg' | 'gif' | 'emf' | 'wmf';
const SIGNATURES: [PictureKind, number[]][] = [['png', [0x89, 0x50, 0x4e, 0x47]], ['jpeg', [0xff, 0xd8, 0xff]], ['gif', [0x47, 0x49, 0x46, 0x38]]];
export const pictureKind = (data: Uint8Array, at = 0): PictureKind | undefined => SIGNATURES.find(([, start]) => start.every((byte, i) => data[at + i] === byte))?.[0];

export const run = (content: string, properties = ''): string => content && `<w:r>${properties && `<w:rPr>${properties}</w:rPr>`}${content}</w:r>`;
export const words = (text: string): string => text && `<w:t xml:space="preserve">${encode(text)}</w:t>`;
/** The characters that Word writes as elements of their own. */
export const written = (text: string): string =>
  text.split(/([\t\u000b\u000c\u000e\u001e\u001f\u2011\u00ad])/).map((piece) => {
    switch (piece) {
      case '\t': return '<w:tab/>';
      case '\u000b': return '<w:br/>';
      case '\u000c': return '<w:br w:type="page"/>';
      case '\u000e': return '<w:br w:type="column"/>';
      case '\u001e': case '\u2011': return '<w:noBreakHyphen/>';
      case '\u001f': case '\u00ad': return '<w:softHyphen/>';
      default: return words(piece);
    }
  }).join('');
export const field = (instruction: string, result: string): string =>
  `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve">${encode(instruction)}</w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${result}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;

/** Where a link goes, from the way it is written in both of the older formats. */
export function linkIn(instruction: string): string {
  const [, quoted, bare, place] = /^\s*HYPERLINK\s+(?:"([^"]*)"|(?!\\)(\S+))?(?:.*?\\l\s+"([^"]*)")?/i.exec(instruction) ?? [];
  return (quoted ?? bare ?? '') + (place ? `#${place}` : '');
}

export type Side = 'top' | 'left' | 'bottom' | 'right';
/** `size` is in eighths of a point, and `colour` in hexadecimal. */
export interface Line {
  kind: string;
  size: number;
  colour?: string;
}
export const lineXml = (tag: string, { kind, size, colour }: Line, space = 0): string => `<w:${tag} w:val="${kind}" w:sz="${Math.max(2, Math.min(96, Math.round(size)))}" w:space="${space}" w:color="${colour ?? 'auto'}"/>`;

export interface Cell {
  /** Whole paragraphs. */
  content: string;
  /** Twentieths of a point. */
  width?: number;
  lines?: Partial<Record<Side, Line>>;
  /** One cell over several rows: where it begins, and where it goes on. */
  tall?: 'restart' | 'continue';
  fill?: string;
  align?: 'center' | 'bottom';
}
export function table(rows: Cell[][]): string {
  const widest = Math.max(1, ...rows.map((row) => row.length));
  const usual = Math.floor(9000 / widest);
  // Rows can be cut up in different ways. The grid has a line wherever any of them has one.
  const edges = rows.map((row) => {
    let at = 0;
    return row.map(({ width }) => (at += Math.max(1, width ?? usual)));
  });
  const grid = [...new Set(edges.flat())].sort((x, y) => x - y).filter((edge, i, all) => i === all.length - 1 || all[i + 1] - edge > 20);
  const column = (edge: number) => grid.findIndex((line) => line >= edge - 20);
  const cell = ({ content, width, lines, tall, fill, align }: Cell, r: number, c: number): string => {
    const span = column(edges[r][c]) - (c ? column(edges[r][c - 1]) : -1);
    const borders = (['top', 'left', 'bottom', 'right'] as const).flatMap((side) => (lines?.[side] ? [lineXml(side, lines[side])] : [])).join('');
    return `<w:tc><w:tcPr><w:tcW w:w="${width ?? usual}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}${tall ? `<w:vMerge w:val="${tall}"/>` : ''}${borders && `<w:tcBorders>${borders}</w:tcBorders>`}`
      + `${fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : ''}${align ? `<w:vAlign w:val="${align}"/>` : ''}</w:tcPr>${content || '<w:p/>'}</w:tc>`;
  };
  return `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="108" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr>`
    + `<w:tblGrid>${grid.map((edge, i) => `<w:gridCol w:w="${edge - (grid[i - 1] ?? 0)}"/>`).join('')}</w:tblGrid>${rows.map((row, r) => `<w:tr>${row.map((each, c) => cell(each, r, c)).join('')}</w:tr>`).join('')}</w:tbl>`;
}

/** A picture that stands in the text like a letter. Width and height in points, `n` a number that no other picture has, and `about` what it shows, for somebody who cannot see it. */
export function drawing(relation: string, n: number, width: number, height: number, about = ''): string {
  const [cx, cy] = [width, height].map((points) => Math.max(1, Math.round(points * 12700)));
  const names = `id="${n}" name="Picture ${n}"${about && ` descr="${encode(about)}"`}`;
  const space = (prefix: string) => ` xmlns:${prefix}="${DRAWING[prefix]}"`;
  return `<w:drawing><wp:inline${space('wp')} distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr ${names}/><wp:cNvGraphicFramePr><a:graphicFrameLocks${space('a')} noChangeAspect="1"/></wp:cNvGraphicFramePr>`
    + `<a:graphic${space('a')}><a:graphicData uri="${DRAWING.pic}"><pic:pic${space('pic')}><pic:nvPicPr><pic:cNvPr ${names}/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${relation}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
    + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing>`;
}

export class WordPackage {
  private readonly parts: Record<string, Uint8Array> = {};
  private readonly rels: string[] = [];
  private readonly types: string[] = [];
  private readonly notes = { footnote: [] as string[], endnote: [] as string[] };
  private pictures = 0;
  private margins = 0;

  private relation(type: string, target: string, external = false): string {
    const id = `rId${this.rels.length + 1}`;
    this.rels.push(`<Relationship Id="${id}" Type="${OFFICE}/${type}" Target="${encode(target)}"${external ? ' TargetMode="External"' : ''}/>`);
    return id;
  }
  private part(name: string, content: string, type: string): void {
    this.parts[`word/${name}`] = bytes(HEAD + content);
    this.types.push(`<Override PartName="/word/${name}" ContentType="${CONTENT}.${type}+xml"/>`);
  }

  link(address: string, inside: string): string {
    if (address.startsWith('#')) return `<w:hyperlink w:anchor="${encode(address.slice(1))}">${inside}</w:hyperlink>`;
    return `<w:hyperlink r:id="${this.relation('hyperlink', address, true)}">${inside}</w:hyperlink>`;
  }

  /** Width and height in points. */
  picture(data: Uint8Array, kind: PictureKind, width: number, height: number): string {
    const n = ++this.pictures;
    const name = `media/image${n}.${kind}`;
    this.parts[`word/${name}`] = data;
    return drawing(this.relation('image', name), n, width, height);
  }

  /** Whole paragraphs at the foot of the page or at the end. Gives the mark that stands in the text. */
  note(kind: 'footnote' | 'endnote', paragraphs: string): string {
    const id = this.notes[kind].push(paragraphs);
    return `<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:${kind}Reference w:id="${id}"/></w:r>`;
  }

  /** What stands at the top or the bottom of each page. Goes into the properties of a section. */
  margin(kind: 'header' | 'footer', where: 'default' | 'first' | 'even', paragraphs: string): string {
    const name = `${kind}${++this.margins}.xml`;
    const tag = kind === 'header' ? 'w:hdr' : 'w:ftr';
    this.part(name, `<${tag}${NAMESPACES}>${paragraphs || '<w:p/>'}</${tag}>`, kind);
    return `<w:${kind}Reference w:type="${where}" r:id="${this.relation(kind, name)}"/>`;
  }

  finish(body: string, section: string, styles: string, numbering: string, settings = ''): Record<string, Uint8Array> {
    for (const kind of ['footnote', 'endnote'] as const) {
      if (!this.notes[kind].length) continue;
      const line = (id: number, type: string) => `<w:${kind} w:type="${type}" w:id="${id}"><w:p><w:r><w:${type}/></w:r></w:p></w:${kind}>`;
      this.part(`${kind}s.xml`, `<w:${kind}s${NAMESPACES}>${line(-1, 'separator')}${line(0, 'continuationSeparator')}${this.notes[kind].map((text, i) => `<w:${kind} w:id="${i + 1}">${text}</w:${kind}>`).join('')}</w:${kind}s>`, `${kind}s`);
      this.relation(`${kind}s`, `${kind}s.xml`);
    }
    this.part('styles.xml', `<w:styles${NAMESPACES}>${styles}</w:styles>`, 'styles');
    this.relation('styles', 'styles.xml');
    if (settings) {
      this.part('settings.xml', `<w:settings${NAMESPACES}>${settings}</w:settings>`, 'settings');
      this.relation('settings', 'settings.xml');
    }
    if (numbering) {
      this.part('numbering.xml', `<w:numbering${NAMESPACES}>${numbering}</w:numbering>`, 'numbering');
      this.relation('numbering', 'numbering.xml');
    }
    this.part('document.xml', `<w:document${NAMESPACES}><w:body>${body}<w:sectPr>${section}</w:sectPr></w:body></w:document>`, 'document.main');
    const relationships = (inside: string) => bytes(`${HEAD}<Relationships xmlns="${PACKAGE}/relationships">${inside}</Relationships>`);
    this.parts['word/_rels/document.xml.rels'] = relationships(this.rels.join(''));
    this.parts['_rels/.rels'] = relationships(`<Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="word/document.xml"/>`);
    const endings = [['rels', `${PACKAGE.replace('http://schemas.openxmlformats.org/package/2006', 'application/vnd.openxmlformats-package')}.relationships+xml`], ['xml', 'application/xml'], ['png', 'image/png'], ['jpeg', 'image/jpeg'], ['gif', 'image/gif'], ['emf', 'image/x-emf'], ['wmf', 'image/x-wmf']];
    this.parts['[Content_Types].xml'] = bytes(`${HEAD}<Types xmlns="${PACKAGE}/content-types">${endings.map(([ending, type]) => `<Default Extension="${ending}" ContentType="${type}"/>`).join('')}${this.types.join('')}</Types>`);
    return this.parts;
  }
}
