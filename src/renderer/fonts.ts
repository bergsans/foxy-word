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

export const HOUSE_FONTS: HouseFont[] = [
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
