// Pictures: what kind they are, how large they are on paper, and where a document keeps them.
import type { DocMeta, DocObject } from '../../shared/document';
import type { Span } from '../../shared/rich';
import { text } from './docx-common';
import { mainPart, relationships, resolvePath } from './docx-read';
import { pictureKind } from './wordml';
import { all, child, descend, parseXml } from './xml';

/** Width and height in points. */
export interface Size {
  width: number;
  height: number;
}
/** What the window can show. LaTeX and Word know fewer of them. */
export const PICTURES = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'bmp', 'heic', 'heif', 'tif', 'tiff'];
export const isPicture = (name: string): boolean => new RegExp(`\\.(?:${PICTURES.join('|')})$`, 'i').test(name);

/** What a file is, going by how it begins. `svg` is text, so that is only a guess. */
export function typeOf(data: Uint8Array): string | undefined {
  const kind = pictureKind(data);
  if (kind) return `image/${kind}`;
  const start = String.fromCharCode(...data.subarray(0, 300));
  if (/^RIFF[^]{4}WEBP/.test(start)) return 'image/webp';
  if (/^[^]{4}ftypavi[fs]/.test(start)) return 'image/avif';
  if (start.startsWith('BM')) return 'image/bmp';
  if (/^(?:II\*\0|MM\0\*)/.test(start)) return 'image/tiff';
  if (start.slice(40, 44) === ' EMF') return 'image/emf';
  if (/^(?:\u00d7\u00cd\u00c6\u009a|\u0001\0\t\0)/.test(start)) return 'image/wmf';
  return /<svg\b/i.test(new TextDecoder().decode(data.subarray(0, 2000))) ? 'image/svg+xml' : undefined;
}

/** How a file of this kind is called at the end. */
export const endingOf = (data: Uint8Array): string => {
  const type = typeOf(data)?.slice(6) ?? 'png';
  return { jpeg: 'jpg', 'svg+xml': 'svg' }[type] ?? type;
};

/** Whatever does not say how many dots there are to an inch is meant for a screen. */
const SCREEN = 96;
const sound = (dots: number): number => (dots >= 30 && dots <= 2400 ? dots : SCREEN);

/** How large a picture is meant to be, and whether it lies on its side. A picture of a screen with small dots says so itself. */
export function measure(data: Uint8Array): (Size & { turned: boolean }) | undefined {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const size = (across: number, down: number, dots = SCREEN, turned = false, other = dots) => {
    const [width, height] = [(across * 72) / sound(dots), (down * 72) / sound(other)];
    return across && down ? { width: turned ? height : width, height: turned ? width : height, turned } : undefined;
  };
  try {
    switch (pictureKind(data)) {
      case 'png': {
        let dots: [number, number] = [SCREEN, SCREEN];
        for (let at = 8; at + 12 <= data.length; at += 12 + view.getUint32(at)) {
          const name = String.fromCharCode(...data.subarray(at + 4, at + 8));
          if (name === 'pHYs' && data[at + 16] === 1) dots = [view.getUint32(at + 8) * 0.0254, view.getUint32(at + 12) * 0.0254];
          if (name === 'pHYs' || name === 'IDAT') break;
        }
        return size(view.getUint32(16), view.getUint32(20), dots[0], false, dots[1]);
      }
      case 'gif': return size(view.getUint16(6, true), view.getUint16(8, true));
      case 'jpeg': {
        let dots = SCREEN;
        let way = 1;
        for (let at = 2; at + 4 < data.length && data[at] === 0xff; at += 2 + view.getUint16(at + 2)) {
          const [marker, inside] = [data[at + 1], at + 4];
          if (marker === 0xe0 && data[inside] === 0x4a && data[inside + 7]) dots = view.getUint16(inside + 8) * (data[inside + 7] === 2 ? 2.54 : 1);
          if (marker === 0xe1 && String.fromCharCode(...data.subarray(inside, inside + 4)) === 'Exif') ({ way, dots } = photographed(view, inside + 6, { way, dots }));
          if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return size(view.getUint16(inside + 3), view.getUint16(inside + 1), dots, way > 4);
        }
      }
    }
  } catch {
    // It ends before it says anything.
  }
  return undefined;
}
/** Which way up a photograph was taken. 1 is the usual one. */
export const wayUp = (data: Uint8Array): number => {
  if (pictureKind(data) !== 'jpeg') return 1;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  try {
    for (let at = 2; at + 4 < data.length && data[at] === 0xff && data[at + 1] !== 0xda; at += 2 + view.getUint16(at + 2))
      if (data[at + 1] === 0xe1 && String.fromCharCode(...data.subarray(at + 4, at + 8)) === 'Exif') return photographed(view, at + 10, { way: 1, dots: SCREEN }).way;
  } catch {
    // The same.
  }
  return 1;
};
/** What a camera has written. */
function photographed(view: DataView, start: number, { way, dots }: { way: number; dots: number }): { way: number; dots: number } {
  const little = view.getUint16(start) === 0x4949;
  const list = start + view.getUint32(start + 4, little);
  let unit = 2;
  for (let i = 0; i < view.getUint16(list, little); i++) {
    const at = list + 2 + i * 12;
    const tag = view.getUint16(at, little);
    if (tag === 0x0112) way = view.getUint16(at + 8, little) || 1;
    if (tag === 0x0128) unit = view.getUint16(at + 8, little);
    if (tag === 0x011a) {
      const value = start + view.getUint32(at + 8, little);
      dots = view.getUint32(value, little) / view.getUint32(value + 4, little) || dots;
    }
  }
  return { way, dots: unit === 3 ? dots * 2.54 : dots };
}

// ---------------------------------------------------------------- in a document

/** What a picture in a document is made of, whether it was put in here or came with the file. */
export function pictureData({ parts = {} }: Pick<DocMeta, 'parts'>, { data, xml }: DocObject): Uint8Array | undefined {
  if (data) return data;
  const id = /\br:(?:embed|link|id)="([^"]+)"/.exec(xml)?.[1];
  if (!id) return undefined;
  const main = mainPart(parts);
  // What is in a note has a list of its own to look in.
  for (const part of [main, ...Object.keys(parts).filter((path) => /\/(?:foot|end)notes\.xml$/.test(path))]) {
    const found = relationships(parts, part).find((rel) => rel.id === id && !rel.external);
    const path = found && resolvePath(part, found.target);
    if (path && parts[path]) return parts[path];
  }
  return undefined;
}

const addresses = new WeakMap<Uint8Array, string>();
/** Where the window finds a picture that is only here. */
export function addressOf(data: Uint8Array): string {
  if (!addresses.has(data)) addresses.set(data, URL.createObjectURL(new Blob([data as Uint8Array<ArrayBuffer>], { type: typeOf(data) ?? 'image/png' })));
  return addresses.get(data)!;
}

/** The width of the lines on A4 with the usual margins, in points. */
export const LINE = 453;
const widths = new WeakMap<object, number>();
/** The width of the lines in a document, in points. */
export function lineWidth({ parts }: Pick<DocMeta, 'parts'>): number {
  if (!parts) return LINE;
  if (!widths.has(parts)) widths.set(parts, widthIn(parts));
  return widths.get(parts)!;
}
function widthIn(parts: NonNullable<DocMeta['parts']>): number {
  const [, section] = /(<w:sectPr\b(?:(?!<w:sectPr\b)[^])*<\/w:sectPr>)\s*<\/w:body>/.exec(text(parts[mainPart(parts)])) ?? [];
  if (!section) return LINE;
  const value = (tag: string, name: string) => Number(new RegExp(`<w:${tag}\\b[^>]*\\bw:${name}="(\\d+)"`).exec(section)?.[1]);
  const columns = Math.max(1, value('cols', 'num') || 1);
  const width = (value('pgSz', 'w') - value('pgMar', 'left') - value('pgMar', 'right') - (columns - 1) * (value('cols', 'space') || 720)) / columns / 20;
  return width > 50 ? width : LINE;
}

/** As large as it is meant to be, but no wider than the lines. */
export function fitting({ width, height }: Size, line: number): Size {
  const less = Math.min(1, line / width);
  return { width: width * less, height: height * less };
}

/** Whether what stands in a text is as large as it was. */
export const samePictures = (spans: readonly Span[], a: DocMeta, b: DocMeta): boolean =>
  a.objects === b.objects || spans.every(({ mark, value }) => mark !== 'object' || a.objects[value]?.kind !== 'image' || a.objects[value] === b.objects[value] || (a.objects[value].width === b.objects[value]?.width && pictureData(a, a.objects[value]) === pictureData(b, b.objects[value]!)));
/** The kinds that a web page shows, and so do most of those that show Markdown. */
export const shows = (data: Uint8Array): boolean => /^image\/(?:png|jpeg|gif|webp|svg\+xml|avif)$/.test(typeOf(data) ?? '');

const EMU = 12700;
/** The same picture in another size. Nothing, when it is of a kind that does not say how large it is. */
export function resized(object: DocObject, width: number): DocObject | undefined {
  if (!object.width || !object.height) return undefined;
  const height = (object.height * width) / object.width;
  if (!object.xml) return { ...object, width, height };
  if (!/<wp:extent\b/.test(object.xml)) return undefined;
  const xml = object.xml.replace(/<(?:wp:extent|a:ext)\b[^>]*\bcx="[^>]*>/g, (tag) => tag.replace(/\bcx="\d+"/, `cx="${Math.round(width * EMU)}"`).replace(/\bcy="\d+"/, `cy="${Math.round(height * EMU)}"`));
  return { ...object, xml, width, height };
}

/** A picture that floats beside the text goes into it, since there it stands where its paragraph does. */
export function grounded(object: DocObject): DocObject | undefined {
  if (!/<wp:anchor\b/.test(object.xml) || /<mc:AlternateContent\b/.test(object.xml)) return undefined;
  const root = parseXml(`<x>${object.xml}</x>`).children[0];
  const anchor = [...descend(root)].find(({ name }) => name === 'wp:anchor');
  if (!anchor) return undefined;
  const said = `<x>${object.xml}</x>`;
  const inside = ['wp:extent', 'wp:effectExtent', 'wp:docPr', 'wp:cNvGraphicFramePr', 'a:graphic'].map((name) => child(anchor, name)).map((each) => (each ? said.slice(each.start, each.end) : '')).join('');
  const spaces = (/^<wp:anchor\b([^>]*)>/.exec(said.slice(anchor.start))?.[1].match(/\sxmlns:\w+="[^"]*"/g) ?? []).join('');
  const xml = `${said.slice(3, anchor.start)}<wp:inline${spaces} distT="0" distB="0" distL="0" distR="0">${inside}</wp:inline>${said.slice(anchor.end, -4)}`;
  return all(anchor, 'a:graphic').length ? { ...object, xml } : undefined;
}
