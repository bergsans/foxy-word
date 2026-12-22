// What pdf.js can tell about the text on a page, in the shape that layout.ts wants it.
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type { Face, Page, Picture, Piece } from './layout';

type Matrix = [number, number, number, number, number, number];
const times = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
];

/** The names of typefaces say more than anything else in the file. */
export function faceOf(raw: string, known: { bold?: boolean; italic?: boolean; black?: boolean } = {}): Face {
  const name = raw.replace(/^[A-Z]{6}\+/, '');
  const short = /^(CM|LM|EC|SF)[A-Z]*\d*$/i.test(name) ? name.toUpperCase() : '';
  const math = /^(CMMI|CMSY|CMEX|CMBSY|CMMIB|MSAM|MSBM|EUFM|EUSM|RSFS|LMMATH|LMMI|LMSY|LMEX|STIXMATH|TXMI|TXSY|PXMI|PXSY|MATHPAZO)/i.test(name) || /math/i.test(name);
  return {
    name, math,
    bold: !!known.bold || !!known.black || /bold|black|heavy|semibold|demi(?!t)|[-,]bd|\bbd\b/i.test(name) || /^(CMBX|LMBX|ECBX|SFBX|CMSSBX)/.test(short),
    italic: !math && (!!known.italic || /ital|obliq|slant|[-,]it\b|kursiv/i.test(name) || /^(CMTI|CMSL|LMRI|ECTI|SFTI|ECSL)/.test(short)),
    mono: !math && (/mono|courier|consol|menlo|typewriter|(^|[^a-z])tt\d*$|inconsolata|sourcecode|fixed|lettergothic/i.test(name) || /^(CMTT|LMMONO|ECTT|SFTT|CMSLTT)/.test(short)),
    caps: /smallcaps|small-caps|[-_]sc\b|caps/i.test(name) || /^(CMCSC|ECCC|SFCC)/.test(short) || undefined,
  };
}

/** Every picture that is drawn on the page, and where. */
function picturesOn(list: { fnArray: number[]; argsArray: unknown[][] }, OPS: Record<string, number>, start: Matrix, number: number): Picture[] {
  const out: Picture[] = [];
  const stack: Matrix[] = [];
  let matrix = start;
  const paints = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintJpegXObject].filter((op) => op !== undefined));
  list.fnArray.forEach((op, i) => {
    const args = list.argsArray[i];
    if (op === OPS.save) stack.push(matrix);
    else if (op === OPS.restore) matrix = stack.pop() ?? matrix;
    else if (op === OPS.transform) matrix = times(matrix, args as unknown as Matrix);
    else if (op === OPS.paintFormXObjectBegin) {
      stack.push(matrix);
      if (args?.[0]) matrix = times(matrix, [...(args[0] as Iterable<number>)] as Matrix);
    } else if (op === OPS.paintFormXObjectEnd) matrix = stack.pop() ?? matrix;
    else if (paints.has(op)) {
      const corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => [matrix[0] * x + matrix[2] * y + matrix[4], matrix[1] * x + matrix[3] * y + matrix[5]]);
      const [xs, ys] = [corners.map((c) => c[0]), corners.map((c) => c[1])];
      const box = { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
      out.push({ name: `${number}-${out.length + 1}`, ...box });
    }
  });
  return out;
}

export async function readPage(page: PDFPageProxy, OPS: Record<string, number>): Promise<Page> {
  const viewport = page.getViewport({ scale: 1 });
  const { width, height } = viewport;
  const toPage = viewport.transform as Matrix;
  // The typefaces are only known when it has been worked out how to draw the page.
  const operators = (await page.getOperatorList()) as unknown as { fnArray: number[]; argsArray: unknown[][] };
  const [content, annotations] = await Promise.all([page.getTextContent(), page.getAnnotations().catch(() => [])]);
  const faces = new Map<string, Face>();
  const face = (id: string): Face => {
    if (!faces.has(id)) {
      const known = page.commonObjs.has(id) ? (page.commonObjs.get(id) as { name?: string; bold?: boolean; italic?: boolean; black?: boolean }) : {};
      faces.set(id, faceOf(known.name ?? '', known));
    }
    return faces.get(id)!;
  };
  // A page can have all of its text on its side, and then it is the page that is turned.
  const turns = [0, 0, 0, 0];
  const quarter = (a: number, b: number) => (Math.round((Math.atan2(b, a) * 2) / Math.PI) + 4) % 4;
  for (const item of content.items) if ('str' in item && item.str.trim()) turns[quarter(...(times(toPage, item.transform as Matrix).slice(0, 2) as [number, number]))] += item.str.length;
  const turn = turns.indexOf(Math.max(...turns));
  const [wide, high] = turn % 2 ? [height, width] : [width, height];
  const upright = (x: number, y: number): [number, number] => [[x, y], [y, width - x], [width - x, height - y], [height - y, x]][turn] as [number, number];

  const links = annotations.flatMap((note: { subtype?: string; url?: string; unsafeUrl?: string; rect: number[] }) => {
    const url = note.subtype === 'Link' ? note.url : undefined;
    if (!url || !/^(https?|mailto):/i.test(url)) return [];
    const [[x0, y0], [x1, y1]] = [0, 2].map((n) => upright(...(times(toPage, [1, 0, 0, 1, note.rect[n], note.rect[n + 1]]).slice(4) as [number, number])));
    return [{ url, x0: Math.min(x0, x1), x1: Math.max(x0, x1), y0: Math.min(y0, y1), y1: Math.max(y0, y1) }];
  });

  const pieces: Piece[] = [];
  let run = 0;
  let apart = false;
  let last: { y: number; size: number } | undefined;
  for (const item of content.items) {
    if (!('str' in item)) continue;
    const next = () => {
      if (item.hasEOL) run++;
      apart = item.hasEOL ? false : apart;
    };
    if (!item.str.trim()) {
      apart ||= !!item.str;
      next();
      continue;
    }
    const [a, b, c, d, atX, atY] = times(toPage, item.transform as Matrix);
    // Text at an angle is a stamp or a watermark.
    const slant = Math.atan2(b, a) - (turn * Math.PI) / 2;
    if (Math.abs(Math.atan2(Math.sin(slant), Math.cos(slant))) > 0.03) continue;
    const [x, y] = upright(atX, atY);
    const size = Math.hypot(c, d);
    if (size < 1 || x > wide + 5 || x + item.width < -5 || y < -5 || y > high + 5) continue;
    // eslint-disable-next-line no-control-regex
    const text = item.str.replace(/[\u200b\ufeff]/g, '').replace(/[\u0000-\u001f\ufffd]/g, ' ').normalize('NFC');
    if (!text.trim()) continue;
    if (last && Math.abs(last.y - y) > Math.max(last.size, size) * 0.6) run++;
    last = { y, size };
    const piece: Piece = { text, x, y, width: item.width, size, face: face(item.fontName), run, ...(apart && { apart }) };
    apart = false;
    pieces.push(...cutAtLinks(piece, links));
    next();
  }
  const pictures = turn ? [] : picturesOn(operators, OPS, toPage, page.pageNumber).filter((p) => p.width > 36 && p.height > 36 && p.width * p.height < width * height * 0.85);
  return { width: wide, height: high, pieces: isWriting(pieces) ? withoutDoubles(pieces) : [], pictures };
}

/** There are files that do not say which letters their signs stand for. What comes out of them is not text. */
function isWriting(pieces: Piece[]): boolean {
  // Rows of dots and lines are only there to lead the eye.
  const text = pieces.map((p) => p.text).join('').replace(/\s+/g, '').replace(/(.)\1{2,}/gu, '');
  const letters = text.match(/[\p{L}\p{N}\p{M}]/gu)?.length ?? 0;
  return text.length < 80 || letters / text.length > 0.45;
}

/** Some programs make letters bold by drawing them twice. */
function withoutDoubles(pieces: Piece[]): Piece[] {
  const seen = new Map<string, Piece>();
  return pieces.filter((piece) => {
    const key = `${piece.text}|${Math.round(piece.x / 1.5)}|${Math.round(piece.y / 1.5)}`;
    const twin = piece.text.trim() ? seen.get(key) : undefined;
    if (twin) {
      twin.face = { ...twin.face, bold: true };
      return false;
    }
    seen.set(key, piece);
    return true;
  });
}

type Link = { url: string; x0: number; x1: number; y0: number; y1: number };
/** A link can begin in the middle of a piece. It is cut between two words. */
function cutAtLinks(piece: Piece, links: Link[]): Piece[] {
  const middle = piece.y - piece.size * 0.3;
  const link = links.find((l) => middle > l.y0 && middle < l.y1 && Math.min(piece.x + piece.width, l.x1) - Math.max(piece.x, l.x0) > piece.size * 0.3);
  if (!link || !piece.text.trim()) return [piece];
  const wide = piece.width / piece.text.length;
  const words = [...piece.text.matchAll(/\S+\s*/g)];
  const inside = words.filter((word) => {
    const at = piece.x + (word.index + word[0].trim().length / 2) * wide;
    return at > link.x0 - wide && at < link.x1 + wide;
  });
  if (!inside.length) return [piece];
  const from = inside[0].index;
  const last = inside[inside.length - 1];
  let to = last.index + last[0].trimEnd().length;
  // What ends the sentence is not a part of the link.
  if (/[.,;:!?)\]]$/.test(last[0].trimEnd()) && link.x1 < piece.x + to * wide - wide * 0.3) to--;
  const part = (start: number, end: number, url?: string): Piece[] => (end > start ? [{ ...piece, text: piece.text.slice(start, end), x: piece.x + start * wide, width: (end - start) * wide, apart: start ? undefined : piece.apart, ...(url && { link: url }) }] : []);
  return [...part(0, from), ...part(from, to, link.url), ...(to < piece.text.length ? cutAtLinks(part(to, piece.text.length)[0], links.filter((l) => l !== link)) : [])];
}

export interface PdfText {
  pages: Page[];
  title?: string;
  author?: string;
}
export async function readPdf(file: PDFDocumentProxy, OPS: Record<string, number>, progress?: (done: number, all: number) => void): Promise<PdfText> {
  const pages: Page[] = [];
  for (let n = 1; n <= file.numPages; n++) {
    const page = await file.getPage(n);
    pages.push(await readPage(page, OPS));
    page.cleanup();
    progress?.(n, file.numPages);
  }
  const info = (await file.getMetadata().catch(() => undefined))?.info as { Title?: string; Author?: string } | undefined;
  return { pages, title: info?.Title?.trim() || undefined, author: info?.Author?.trim() || undefined };
}
