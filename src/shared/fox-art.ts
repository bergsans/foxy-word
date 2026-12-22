// The fox. Few lines, one colour if need be, kind, and the first to laugh at himself: he keeps
// you company while you write and knows the way around when you ask. He belongs to the family of plain, friendly figures
// that Plan 9 and free software have always had, and he smokes the tildes that Vim puts
// where the text ends.
//
// The lines are drawn by the pen in pen.ts. His colours are CSS variables: ink, paper, and
// one more for the fur, which is the same as the paper until somebody talks to him.
import { pen } from './pen';

const INK = 'var(--fox-ink,#26180f)';
const PAPER = 'var(--fox-paper,#fffff0)';
const FUR = 'var(--fox-fur,#e08a4c)';
/** Against a dark page the smoke is light, though his lines are dark. */
const SMOKE = 'var(--fox-smoke,var(--fox-ink,#26180f))';

const fill = (path: string, colour: string, more = '') => `<path d="${path}" fill="${colour}"${more}/>`;
type Stroke = [path: string, widths: number[], every?: number];
/** Lets what lies in front stand clear of what lies behind, as a cut in a stencil. */
const clear = (path: string, width = 6) => `<path d="${path}" fill="${PAPER}" stroke="${PAPER}" stroke-width="${width}" stroke-linejoin="round"/>`;

const HEAD = 'M40 121C68 117 88 102 104 80 114 72 124 68 131 67 133 40 141 16 156 -4 171 16 178 46 174 76 186 90 191 110 187 128 196 136 205 140 217 140 210 154 199 163 183 165 150 176 80 172 52 152 36 146 30 124 40 121Z';
const BODY = 'M120 164C120 176 116 190 110 204 98 232 97 262 101 292 101 306 98 314 92 318 84 322 82 328 88 333H206C226 326 236 306 236 282 234 238 214 196 183 165Z';
const TAIL = 'M204 334C268 344 318 314 318 264 318 224 290 206 288 164 256 200 268 232 260 258 254 280 244 294 228 302Z';
/** What is red on a fox. The rest of him is paper. */
const BRUSH = 'M190 330L204 334C268 344 318 314 318 264 317 244 310 230 303 217L294 228 287 216 279 229 270 219 262 232C264 262 254 290 230 302L200 290Z';
const COAT = 'M183 165C214 196 234 238 236 282 236 306 226 326 206 334H142C146 302 142 262 140 232 138 206 140 186 146 170ZM40 121C68 117 88 102 104 80 114 72 124 68 131 67 133 40 141 16 156 -4 171 16 178 46 174 76 186 90 191 110 187 128 176 142 158 144 144 134 130 126 116 130 104 136 84 144 60 140 40 121Z';

const LINES: Stroke[] = [
  // Tail
  ['M204 334C268 344 318 314 318 264 318 224 290 206 288 163', [2, 5.4, 6, 5, 2]], ['M288 163C256 200 268 232 260 258 254 280 244 293 228 302', [2, 4.6, 4.6, 1.6]],
  ['M303 217L294 228 287 216 279 229 270 219 262 233', [1.4, 2.4, 2.4, 1.4], 5],
  // Back, chest, thigh and foreleg
  ['M181 164C214 196 235 238 236 282 236 306 226 326 204 334', [2, 5.6, 5, 2.6]], ['M121 176C119 186 114 196 110 204 98 232 97 262 101 294', [2, 4.6, 4.2]],
  ['M186 250C162 254 148 278 154 306 156 318 162 327 170 333', [1.2, 4.2, 2.6]], ['M137 246C138.5 262 137.5 276 134 290', [1.2, 3.6, 3]],
  // Ear, nape and cheek
  ['M133 57C135 36 143 15 156 -5', [2, 4.8, 3]], ['M156 -5C171 16 179 46 173.5 77', [3, 5.6, 2.6]],
  ['M173 75C186 90 191 110 187 128 196 136 205 140 218 140 211 154 199 163 182 165', [2, 5.4, 4, 2.2, 5, 2], 6],
  // Forehead, a lopsided smile, and chin
  ['M106 78C90 101 68 116 38 121', [2, 4.8, 3]], ['M44 146C62 153 92 161 122 143 127 140 130 135 131 129', [2.2, 4.2, 5, 4, 1.8]], ['M60 158C76 165 92 168.5 108 168.5', [1.8, 4.2, 2.4]],
  // The crease beside the eye, which is what makes him kind
  ['M128 122C134 119 138.5 112.5 139.5 105', [1, 2.8, 1]],
];
const SOCKS = 'M99.5 286C110 291 124 291 135 286 134 304 131 318 134 333H92C84 333 80 325 87 319 96 314 100 304 99.5 286ZM146 333C143 324 150 317 163 318L200 324C208 326 208 333 202 335H150Z';
const NOSE = 'M27 127C28 117 40 114 50 119 55 123 52 132 45 137 36 140 27 136 27 127Z';
const EAR = 'M145 62C147 44 151 28 157 14 164 30 167 48 165 70Z';
const CROWN = 'M-26 4C-26 -16 -29 -32 -33 -47 -20 -55 -8 -49 5 -51 17 -54 27 -54 34 -49 29 -34 27 -16 27 4Z';
const BOLT = 'M9 -52L-15.5 -27 -2 -27.5 -9 -5.5 17 -34 3 -33.5Z';
const BRIM = 'M-50 -5C-49 -12 -40 -10 -31 -5 -21 -1 -10 0 0 0 10 0 21 -1 31 -5 40 -10 49 -12 50 -5 49 5 29 10 0 10 -29 10 -49 5 -50 -5Z';
const TIE = 'M-3 0C-12 -10 -24 -14 -34 -10 -37 0 -36 9 -32 16 -21 17 -11 10 -3 3ZM3 0C12 -10 24 -14 34 -10 37 0 36 9 32 16 21 17 11 10 3 3Z';
const KNOT = 'M-5 -7C-2 -8.5 2 -8.5 5 -7 7 -2 7 4 5 9 2 10.5 -2 10.5 -5 9 -7 4 -7 -2 -5 -7Z';
const BOWL = 'M-10 152C-2 148 15 148 23 153 25 169 21 185 9 187 -5 188 -12 171 -10 152Z';
const TILDE = 'M-13 3C-10 -5 -4 -6 0 -1 4 4 10 3 13 -4';

/** `weight` makes the lines heavier, for when he is small. */
function draw(weight: number): string {
  const ink = (strokes: Stroke[]) => fill(strokes.map(([path, widths, every]) => pen(path, widths.map((w) => w * weight), every)).join(''), INK);
  return [
    // A rim of paper all the way round, for pages that are as dark as his lines.
    clear(TAIL + BODY + HEAD, 9), fill(BRUSH, FUR, ' class="fox-coat"'), fill(COAT, FUR, ' class="fox-coat"'),
    ink(LINES), fill(SOCKS + EAR + NOSE, INK),
    // Open and closed eyes are always there. Styles decide which ones show.
    // The brow is highest next to the nose. Turn it the other way, and he becomes a villain.
    `<g class="fox-awake"><ellipse cx="111" cy="111" rx="7.1" ry="8.6" fill="${INK}"/><circle cx="108.5" cy="107.9" r="3" fill="${PAPER}"/>${ink([
      ['M103 122.8C108 125.8 115 125.3 120 121.3', [1, 2.6, 1]], ['M92 89C99 82 113 85 126 96', [2.4, 5.4, 1.4]],
    ])}</g>`,
    `<g class="fox-asleep">${ink([['M100 115C106 106.5 117 106.5 123 115', [1.8, 5, 1.8]], ['M93 91C99 84 112 86 125 95.5', [2, 5, 1.4]]])}</g>`,
    // His hat is a size too small, and there is a bolt of lightning on it.
    `<g transform="translate(112 62) rotate(-21) scale(.78)">${clear(CROWN, 5)}${clear(BRIM)}${fill(CROWN, INK)}${fill(BRIM, INK)}${fill(BOLT, PAPER)}</g>`,
    // The stripes are pipes, since this is a Unix sort of program.
    `<g transform="translate(140 182) rotate(7) scale(.9)">${clear(TIE)}${fill(TIE, INK)}<path d="M-15 -5V8M-25 -8V11M15 -5V8M25 -8V11" stroke="${PAPER}" stroke-width="2.2" stroke-linecap="round"/>${fill(KNOT, INK, ` stroke="${PAPER}" stroke-width="1.8"`)}</g>`,
    clear(pen('M54 166C44 172 34 175.5 20 177', [5]), 5), clear(BOWL, 5),
    ink([['M66 158C52 168 38 175 20 177', [3, 4, 5.6]]]), fill(BOWL, INK),
    `<g class="fox-smoke">${[[7, 132, 0.72, -8], [15, 111, 0.98, 8], [4, 84, 1.28, -10]].map(([x, y, scale, turn]) =>
      `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${scale})">${fill(pen(TILDE, [2, 3.7, 3.7, 2].map((w) => w * weight), 5), SMOKE)}</g>`).join('')}</g>`,
  ].join('');
}

const drawn = new Map<number, string>();
const figure = (weight: number): string => {
  if (!drawn.has(weight)) drawn.set(weight, draw(weight));
  return drawn.get(weight)!;
};

export const fox = (className = '', weight = 1): string =>
  `<svg class="fox ${className}" viewBox="-24 -16 354 362" aria-hidden="true" focusable="false">${figure(weight)}</svg>`;

// ---------------------------------------------------------------- the small cut

/**
 * As with a typeface, small sizes need a drawing of their own: only the head, in heavier
 * lines and with fewer parts. The fewer the pixels, the more is left out.
 */
function mark(pixels: number): { body: string; viewBox: string } {
  const [weight, gap, viewBox] = pixels > 24 ? [10, 8, '-23 -38 256 256'] : pixels > 16 ? [12, 11, '6 -31 230 230'] : [14, 12, '10 -27 222 222'];
  const outline = 'M104 78C88 102 66 117 38 122 34 140 40 152 56 160 84 176 146 178 184 165 202 160 214 150 221 138 206 140 196 136 188 128 192 110 187 90 174 76 179 46 172 14 156 -8 140 14 132 42 130 70';
  const crown = 'M-27 2C-27 -16 -30 -34 -34 -50 -20 -57 -8 -52 5 -54 17 -57 28 -57 35 -52 30 -36 28 -16 28 2Z';
  const brim = 'M-52 -6C-50 -15 -40 -12 -31 -6 -21 -1 -10 1 0 1 10 1 21 -1 31 -6 40 -12 50 -15 52 -6 51 8 30 14 0 14 -30 14 -51 8 -52 -6Z';
  const k = pixels > 16 ? 1 : 1.2;
  const body = [
    fill(`${outline}Z`, FUR),
    fill('M38 128C62 142 88 144 106 134 120 126 134 128 146 136 160 144 178 142 188 128 196 136 206 140 221 138 214 150 202 160 184 165 146 178 84 176 56 160 42 152 36 142 38 128Z', PAPER),
    fill(pen(outline, [0.7, 1, 1, 1, 1, 0.7].map((w) => w * weight)), INK),
    pixels > 16 ? fill(pen('M46 142C66 158 104 158 127 134', [0.5, 0.85, 0.9, 0.5].map((w) => w * weight)), INK) : '',
    `<ellipse cx="36" cy="128" rx="${16 * k}" ry="${14 * k}" fill="${INK}"/><ellipse cx="112" cy="110" rx="${9 * k}" ry="${11 * k}" fill="${INK}"/>`,
    pixels > 24 ? fill(pen('M66 160C52 170 38 177 18 180', [8, 9, 11]) + 'M-14 152C-4 147 16 147 26 153 28 171 23 190 9 192 -8 193 -16 173 -14 152Z', INK) : '',
    `<g transform="translate(103 66) rotate(-19) scale(.98)">${clear(crown, gap)}${clear(brim, gap)}${fill(crown, INK)}${fill(brim, INK)}${pixels > 24 ? fill('M11 -56L-20 -26 -3.5 -26.5 -12 0 22 -35 5 -34.5Z', PAPER) : ''}</g>`,
  ].join('');
  return { body, viewBox };
}

/** The app icon: the fox looking up from an Acme window, with its tag line and its box. */
export function foxIcon(size: number, plate = true): string {
  // macOS wants air around the plate and a shadow under it. Elsewhere it fills the square.
  const { at, side, round } = plate ? { at: 100, side: 824, round: 185 } : { at: 0, side: 1024, round: size <= 32 ? 150 : 190 };
  const pixels = Math.round((size * side) / 1024);
  const small = pixels <= 52 ? mark(pixels) : undefined;
  const { body, viewBox } = small ?? { body: figure(pixels < 100 ? 2 : pixels < 200 ? 1.4 : 1.15), viewBox: '-34 -44 268 268' };
  const id = `p${size}${plate ? 'm' : 'x'}`;
  const [tag, line, box] = [side * 0.15, Math.max(side * 0.016, 1024 / size), side * 0.06];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">
<style>.fox-asleep{display:none}</style>
<defs><clipPath id="${id}"><rect x="${at}" y="${at}" width="${side}" height="${side}" rx="${round}"/></clipPath>
<filter id="${id}s" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dx="0" dy="11" stdDeviation="13" flood-color="#000" flood-opacity=".3"/></filter></defs>
<rect x="${at}" y="${at}" width="${side}" height="${side}" rx="${round}" fill="#fffff0"${plate ? ` filter="url(#${id}s)"` : ''}/>
<g clip-path="url(#${id})">
${small ? '' : `<rect x="${at}" y="${at}" width="${side}" height="${tag}" fill="#d9ecdf"/><rect x="${at}" y="${at + tag - line}" width="${side}" height="${line}" fill="#a39a4a"/><rect x="${at + side * 0.11}" y="${at + side * 0.045}" width="${box}" height="${box}" fill="#a39a4a"/>`}
<svg x="${at}" y="${at}" width="${side}" height="${side}" viewBox="${viewBox}">${body}</svg>
</g></svg>`;
}

/** One line of text can be a fox too. */
export const FOX_IN_TEXT = '-^^,--,~';
