// The typefaces that come with Foxy Word. All of them may be used and shared freely
// (SIL Open Font License, and the Go licence), so they can travel inside Word files.
import './styles/fonts.css';

export interface HouseFont {
  name: string;
  /** Said in the list of typefaces. */
  about: string;
  /** What to fall back on, here and in Word. */
  generic: 'serif' | 'sans-serif' | 'monospace';
  /** The first part of the file names. */
  file?: string;
  bold?: boolean;
}
type FontKind = 'regular' | 'bold' | 'italic' | 'boldItalic';

export const HOUSE_FONTS: HouseFont[] = [
  { name: 'ET Book', about: 'Edward Tuftes bokstil, efter Bembo från 1495', generic: 'serif' },
  { name: 'Literata', about: 'Bokstil, gjord för långa texter på skärm', generic: 'serif', file: 'literata', bold: true },
  { name: 'EB Garamond', about: 'Efter Claude Garamonts stilar från 1500-talet', generic: 'serif', file: 'eb-garamond', bold: true },
  { name: 'IM Fell English', about: 'Engelskt boktryck från 1600-talet, ojämnheterna med', generic: 'serif', file: 'im-fell-english' },
  { name: 'Go', about: 'Från tecknarna bakom Plan 9:s Lucida', generic: 'sans-serif', bold: true },
  { name: 'Go Mono', about: 'Samma familj med fast bredd och klackar', generic: 'monospace', bold: true },
  { name: 'iA Writer Quattro', about: 'Skrivmaskin med moderna proportioner', generic: 'monospace', file: 'ia-writer-quattro', bold: true },
  { name: 'Courier Prime', about: 'Skrivmaskin och filmmanus', generic: 'monospace', file: 'courier-prime', bold: true },
  { name: 'Atkinson Hyperlegible', about: 'Extra tydliga bokstäver', generic: 'sans-serif', file: 'atkinson-hyperlegible', bold: true },
];

const generics: Record<string, string> = {
  serif: 'Georgia, "Times New Roman", serif',
  'sans-serif': '"Helvetica Neue", Arial, sans-serif',
  monospace: 'Menlo, Consolas, "Liberation Mono", monospace',
};

/** A guess from the name, for typefaces that are not installed here. */
function genericOf(name: string): string {
  const house = HOUSE_FONTS.find((f) => f.name.toLowerCase() === name.toLowerCase());
  if (house) return house.generic;
  if (/mono|courier|consol|menlo|typewriter|code/i.test(name)) return 'monospace';
  if (/sans|arial|helvetica|calibri|aptos|verdana|tahoma|segoe|futura|gill|inter|roboto|grotesk/i.test(name)) return 'sans-serif';
  return 'serif';
}

export const fontStack = (name: string): string => `"${name.replace(/["\\;{}<>]/g, '')}", ${generics[genericOf(name)]}`;
export { genericOf };

let installed: string[] | undefined;
/** The typefaces on this computer. Empty if the system will not say. */
export async function installedFonts(): Promise<string[]> {
  if (installed) return installed;
  try {
    const query = (window as unknown as { queryLocalFonts?: () => Promise<{ family: string }[]> }).queryLocalFonts;
    const fonts = query ? await query() : [];
    installed = [...new Set(fonts.map((f) => f.family))].filter((f) => !f.startsWith('.')).sort((a, b) => a.localeCompare(b, 'sv'));
  } catch {
    installed = [];
  }
  return installed;
}

// ---------------------------------------------------------------- inside Word files

const OWN = import.meta.glob<string>(['./assets/go/*.ttf', './assets/etbook/*.ttf'], { eager: true, query: '?url', import: 'default' });
const OWN_FILES: Record<string, Partial<Record<FontKind, string>>> = {
  'ET Book': { regular: 'etbook/ETBook-Regular', italic: 'etbook/ETBook-Italic', bold: 'etbook/ETBook-Bold' },
  Go: { regular: 'go/Go-Regular', bold: 'go/Go-Bold', italic: 'go/Go-Italic', boldItalic: 'go/Go-Bold-Italic' },
  'Go Mono': { regular: 'go/Go-Mono', bold: 'go/Go-Mono-Bold', italic: 'go/Go-Mono-Italic', boldItalic: 'go/Go-Mono-Bold-Italic' },
};
/** `scripts/fonts.mjs` puts these there. */
const SUFFIX: Record<FontKind, string> = { regular: '400-normal', bold: '700-normal', italic: '400-italic', boldItalic: '700-italic' };

const fetched = new Map<string, Promise<Uint8Array | undefined>>();
function load(url: string): Promise<Uint8Array | undefined> {
  if (!fetched.has(url)) fetched.set(url, fetch(url).then(async (r) => (r.ok ? new Uint8Array(await r.arrayBuffer()) : undefined)).catch(() => undefined));
  return fetched.get(url)!;
}

/** The files of the typefaces in a document, so that it looks the same in Word on another computer. */
export async function fontFiles(names: Iterable<string>): Promise<Record<string, Partial<Record<FontKind, Uint8Array>> & { generic: string }>> {
  const out: Awaited<ReturnType<typeof fontFiles>> = {};
  for (const name of new Set(names)) {
    const font = HOUSE_FONTS.find((f) => f.name === name);
    if (!font) continue;
    const files: Partial<Record<FontKind, Uint8Array>> = {};
    for (const kind of Object.keys(SUFFIX) as FontKind[]) {
      const own = OWN_FILES[name]?.[kind];
      const url = own ? OWN[`./assets/${own}.ttf`] : font.file && (font.bold || !/^bold/.test(kind)) ? `./embed/${font.file}-${SUFFIX[kind]}.ttf` : undefined;
      const data = url && (await load(url));
      if (data) files[kind] = data;
    }
    out[name] = { ...files, generic: font.generic };
  }
  return out;
}
