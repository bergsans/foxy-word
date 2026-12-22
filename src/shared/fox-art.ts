// The fox. An ink drawing in the family of mascots that free software has always had: a
// little crooked, a little too pleased with himself, and on your side. He is a gentleman
// of the old school, and if you have been looking for your Esc key, it is in his hat.
//
// The lines are drawn by the pen in pen.ts. Every colour is a CSS variable, so that beside
// the text he can be nothing but ink on paper, and come alive when you talk to him.
import { pen } from './pen';

const paint = (name: string, colour: string): string => `var(--fox-${name},${colour})`;
const INK = paint('ink', '#2a1911');
const FELT = paint('felt', '#2a1911');
const FUR = paint('fur', '#d8773b');
const CREAM = paint('cream', '#fdf2d9');
const INNER = paint('inner', '#6b3420');
const EYE = paint('eye', '#fffaf0');
const IRIS = paint('iris', '#c8862f');
const WINE = paint('wine', '#8a3240');
const KNOT = paint('knot', '#64222d');
const GOLD = paint('gold', '#e0ae4c');
const BRIAR = paint('briar', '#8f4d28');
const GRAIN = paint('grain', '#c98350');
const KEY = paint('key', '#fffaf0');
const KEY_SIDE = paint('key-side', '#b8995f');
const SMOKE = paint('smoke', '#a8986a');
const EMBER = paint('ember', '#ff9a3d');

const fill = (path: string, colour: string, more = '') => `<path d="${path}" fill="${colour}"${more}/>`;
type Stroke = [path: string, widths: number[], every?: number];
const ink = (strokes: Stroke[], colour = INK, more = '') => fill(strokes.map(([path, widths, every]) => pen(path, widths, every)).join(''), colour, more);
/** Shadows belong to the painting and not to the drawing. */
const shade = (path: string, strength: number) => fill(path, '#a94e25', ` class="fox-shade" opacity="${strength}"`);
const place = (transform: string, inner: string) => `<g transform="${transform}">${inner}</g>`;
const circle = (x: number, y: number, r: number, colour: string) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${colour}"/>`;

/** `esc` in Go Mono, as a shape, so that it needs no typeface. */
const ESC = 'M-4.9 -1.9V-0.4Q-6.7 0.2 -8.4 0.2Q-10.6 0.2 -11.8 -0.9Q-13 -2 -13 -3.9Q-13 -5.8 -11.9 -7Q-10.7 -8.1 -8.8 -8.1Q-7 -8.1 -6 -7Q-5 -5.9 -5 -3.9V-3.5H-10.8Q-10.7 -2.9 -10.5 -2.5Q-9.9 -1.2 -8 -1.2Q-6.8 -1.2 -4.9 -1.9ZM-10.7 -4.8H-7.2Q-7.2 -5.7 -7.6 -6.2Q-8.1 -6.8 -8.9 -6.8Q-9.8 -6.8 -10.3 -6.1Q-10.7 -5.6 -10.7 -4.8ZM-3.1 -0.4V-2.7H-1.9L-1.7 -1.6Q-0.6 -1.1 0.2 -1.1Q1.4 -1.1 1.4 -1.9Q1.4 -2.4 1.1 -2.6Q0.9 -2.8 0.1 -3L-0.9 -3.3Q-3.3 -4 -3.3 -5.7Q-3.3 -7 -2.2 -7.6Q-1.4 -8.1 0.2 -8.1Q1.7 -8.1 3 -7.7V-5.4H1.8L1.6 -6.6Q0.9 -6.9 0.1 -6.9Q-1.2 -6.9 -1.2 -6Q-1.2 -5.5 -0.9 -5.4Q-0.6 -5.2 0.1 -5L1.3 -4.6Q2.5 -4.2 3 -3.8Q3.5 -3.3 3.5 -2.4Q3.5 -1.2 2.6 -0.5Q1.7 0.2 0.2 0.2Q-1.3 0.2 -3.1 -0.4ZM13.1 -1.9V-0.4Q11.4 0.2 9.9 0.2Q7.6 0.2 6.3 -0.9Q5 -2 5 -4Q5 -5.9 6.3 -7Q7.6 -8.1 10 -8.1Q11.5 -8.1 13 -7.7V-5.1H11.8L11.6 -6.5Q10.8 -6.9 9.9 -6.9Q7.3 -6.9 7.3 -4.2Q7.3 -2.7 8.1 -1.9Q8.8 -1.3 10.2 -1.3Q11.3 -1.3 13.1 -1.9Z';

const chest = (detail: boolean): string => [
  fill('M176 404C210 386 250 376 300 372L330 392 306 520H176C164 480 166 436 176 404Z', CREAM),
  fill('M330 372C380 398 414 452 420 520H262C284 480 300 436 306 398ZM178 408C160 432 148 474 146 520H218C200 486 186 446 178 408Z', FELT),
  detail ? ink([['M306 400C300 440 284 482 262 520', [2, 3, 2]]], CREAM, ' opacity=".45"') : '',
  fill('M178 392C176 412 180 432 190 446L228 420 224 392ZM300 376C306 398 304 420 296 438L240 420 246 388Z', CREAM),
  ink([
    ['M177 398C190 390 210 384 236 380', [3, 5, 2]],
    ['M178 396C176 414 181 432 190 447L230 421', [3, 5, 4, 2]],
    ['M304 384C306 402 304 420 296 439L240 421', [3, 5, 4, 2]],
  ]),
].join('');

/** The stripes are pipes, since this is a Unix sort of program. */
const bowTie = (detail: boolean): string => place('translate(236 424) rotate(-10)', [
  fill('M-8 0C-26 -20 -50 -26 -68 -18 -74 0 -72 18 -64 30 -44 32 -22 18 -8 4ZM8 0C26 -20 50 -26 68 -18 74 0 72 18 64 30 44 32 22 18 8 4Z', WINE),
  detail ? [[-30, -13, 14], [-46, -18, 21], [-60, -16, 22], [30, -13, 14], [46, -18, 21], [60, -16, 22]]
    .map(([x, from, to]) => `<path d="M${x} ${from}V${to}" stroke="${GOLD}" stroke-width="4.2" stroke-linecap="round"/>`).join('') : '',
  fill('M-12 -13C-4 -16 4 -16 12 -13 14 -4 14 8 12 17 4 19 -4 19 -12 17 -14 8 -14 -4 -12 -13Z', KNOT),
  ink([
    ['M-8 1C-26 -20 -50 -26 -69 -18 -75 0 -73 18 -64 31 -44 32 -22 18 -8 5', [2, 4, 5, 5, 2]],
    ['M8 1C26 -20 50 -26 69 -18 75 0 73 18 64 31 44 32 22 18 8 5', [2, 4, 5, 5, 2]],
    ['M-12 -14C-4 -17 4 -17 12 -14 15 -4 15 8 12 18 4 20 -4 20 -12 18 -15 8 -15 -4 -12 -14', [3, 3.5, 3]],
  ]),
].join(''));

/** One whole ear, and one that has seen a fight. */
const ears = (detail: boolean): string => [
  fill('M170 158C148 128 132 92 132 48 162 60 194 86 212 120ZM280 112C298 68 330 34 374 14 382 34 386 54 386 74L374 82 385 96C382 124 374 148 360 170Z', FUR),
  fill('M178 138C162 114 152 92 150 70 170 82 188 98 200 118ZM304 122C316 88 338 62 364 46 369 80 362 116 344 146Z', INNER),
  ink([
    ['M172 160C148 128 131 92 132 46', [3, 7, 3]], ['M132 46C162 59 194 85 214 122', [2, 5, 4]],
    ['M280 114C298 68 330 34 375 13', [3, 7, 3]], ['M375 13C382 34 386 54 386 75', [2, 7, 3]],
    ['M386 75L373 82 386 96', [3], 4], ['M386 96C382 124 374 148 358 171', [3, 8, 4]],
    ...(detail ? [['M330 132C334 112 342 90 354 70', [1, 4, 1]], ['M344 140C350 122 355 104 358 84', [1, 4, 1]]] as Stroke[] : []),
  ]),
].join('');

const face = (detail: boolean): string => [
  fill('M176 146C160 160 152 178 151 198 142 212 126 224 110 230 122 236 134 239 146 238 132 254 112 266 92 274 74 282 66 296 72 316 76 324 82 326 86 326 92 338 104 346 122 350 152 356 186 360 216 364 238 384 270 392 304 385 296 378 293 371 294 364 324 366 350 356 370 338 360 334 355 330 353 324 382 314 402 294 412 266 400 268 391 266 385 262 394 226 386 192 362 164 334 122 284 100 242 102 212 104 192 128 176 146Z', FUR),
  shade('M176 146C196 122 230 104 262 104 300 106 336 128 358 160 330 146 296 140 262 142 226 144 196 158 168 178 168 166 170 154 176 146Z', 0.55),
  fill('M62 300C66 288 96 288 134 278 168 266 196 254 232 254 276 256 330 246 372 200 384 224 390 244 385 262 391 266 400 268 412 266 402 294 382 314 353 324 355 330 360 334 370 338 350 356 324 366 294 364 293 371 296 378 304 385 270 392 238 384 216 364 186 360 152 356 122 350 104 346 92 338 86 326 80 326 72 322 66 312 62 300ZM110 230C126 224 142 212 151 198 154 214 152 228 146 238 134 239 122 236 110 230Z', CREAM),
  shade('M385 262C394 226 386 192 362 164 372 200 366 236 344 262 330 280 310 288 296 290 326 292 352 284 372 266ZM353 324C382 314 402 294 412 266 396 290 374 304 344 308ZM294 364C324 366 350 356 370 338 346 348 318 352 290 348Z', 0.2),
  // Around the face, from the brow to the ear
  ink([
    ['M166 156C154 170 150 184 151 200', [2, 6, 3]], ['M151 199C142 212 127 224 109 230', [3, 6, 2]],
    ['M109 230C122 236 134 239 147 238', [2, 5, 3]], ['M147 237C133 254 114 266 92 274', [3, 6, 4]],
    ['M66 300C66 310 69 318 74 323 80 327 85 327 88 324', [3, 5, 4]],
    ['M85 324C90 338 103 346 124 350 154 356 186 360 217 364', [3, 6, 8, 3]],
    ['M216 363C238 385 271 393 305 385', [2, 7, 2]], ['M305 385C296 378 293 371 294 363', [2, 5, 3]],
    ['M294 364C324 367 351 357 371 338', [3, 8, 2]], ['M371 338C360 334 355 330 353 323', [2, 5, 3]],
    ['M353 324C382 314 403 294 413 265', [3, 8, 2]], ['M413 265C400 268 391 266 384 261', [2, 5, 3]],
    ['M385 262C396 226 388 192 361 163', [3, 8, 3]],
    ...(detail ? [['M330 274C336 290 350 298 366 296', [1, 5, 1]], ['M296 316C304 330 318 336 334 334', [1, 5, 1]], ['M246 343C254 353 264 357 276 356', [1, 4, 1]]] as Stroke[] : []),
  ]),
].join('');

/** Open and closed eyes are always there. Styles decide which ones show. */
const eyes = (detail: boolean): string => [
  '<g class="fox-awake">',
  fill('M212 225C220 204 254 194 288 210 280 230 240 237 212 225ZM191 221C188 204 172 197 153 205 158 220 177 228 191 221Z', EYE),
  circle(246, 212, 12.5, IRIS), circle(173, 211, 9.2, IRIS), circle(246, 212, 7.6, INK), circle(173, 211, 5.6, INK),
  circle(250, 208, 3, '#fff'), circle(176, 208, 2.3, '#fff'),
  ink([
    ['M203 231C210 206 250 188 295 211', [2, 9, 11, 5]], ['M195 227C192 205 172 193 149 205', [2, 7, 8, 4]],
    ['M214 228C240 241 272 234 287 214', [1, 4, 2]], ['M190 224C176 229 162 223 155 209', [1, 3, 1]],
  ]),
  '</g><g class="fox-asleep">',
  ink([['M206 222C224 238 264 236 292 212', [3, 9, 4]], ['M194 221C180 230 161 222 149 208', [2, 7, 3]]]),
  '</g><g class="fox-brows">',
  ink([['M208 184C222 164 244 155 266 158 282 160 296 168 307 181', [4, 13, 13, 5]], ['M147 187C155 177 171 175 188 185', [4, 10, 4]]]),
  '</g>',
  detail ? ink([['M238 246C256 248 272 243 283 234', [1, 3, 1]]]) : '',
].join('');

const snout = (detail: boolean): string => [
  fill('M56 290C54 276 72 266 92 270 110 273 113 284 104 294 98 302 88 308 78 307 66 306 58 300 56 290Z', INK),
  fill('M68 281C74 276 84 275 91 277 86 281 76 284 70 286Z', EYE, ' opacity=".55"'),
  ink([['M85 304C85 312 86 318 88 324', [4]], ['M87 323C108 343 174 346 230 300', [5, 6, 8, 3]], ['M219 288C232 290 241 298 243 310', [2, 6, 2]]]),
  detail ? [[132, 306], [146, 300], [143, 314]].map(([x, y]) => circle(x, y, 2.2, INK)).join('') : '',
].join('');

const hat = (detail: boolean): string => place('translate(246 104) rotate(-9)', [
  fill('M-58 2C-58 -28 -64 -54 -72 -78 -52 -92 -26 -82 -2 -88 22 -94 46 -94 64 -86 58 -58 54 -28 56 2Z', FELT),
  fill('M-59 -24C-30 -14 26 -14 57 -24L56 4H-58Z', WINE),
  detail ? place('translate(24 -26) rotate(13)', [
    fill('M-19 -17H19C22 -17 24 -15 24 -12L26 16C26 19 24 21 21 21H-21C-24 21 -26 19 -26 16L-24 -12C-24 -15 -22 -17 -19 -17Z', KEY_SIDE, ` stroke="${INK}" stroke-width="2.4"`),
    fill('M-17 -17H17C20 -17 21 -15 21 -13L22 9C22 12 20 14 17 14H-17C-20 14 -22 12 -22 9L-21 -13C-21 -15 -20 -17 -17 -17Z', KEY),
    place('translate(0 3)', fill(ESC, INK)),
  ].join('')) : '',
  fill('M-108 -6C-108 -20 -92 -20 -76 -12 -50 0 -26 4 0 4 26 4 52 0 76 -12 92 -20 108 -20 108 -6 104 12 66 24 0 24 -66 24 -104 12 -108 -6Z', FELT),
  ink([['M-54 -66C-40 -58 -26 -60 -14 -68', [1, 5, 1]], ['M-94 0C-60 16 40 18 94 0', [1, 3.5, 1]]], CREAM, ' opacity=".5"'),
].join(''));

const pipe = (detail: boolean): string => [
  ink([['M112 338C92 350 76 370 50 374', [8, 10, 12]]]),
  fill('M4 328C20 318 48 318 60 330 65 360 58 396 34 400 6 402 -4 366 4 328Z', BRIAR),
  fill('M4 329C20 319 48 319 60 330 46 340 18 340 4 329Z', INK),
  `<ellipse class="fox-ember" cx="32" cy="331" rx="17" ry="4.4" fill="${EMBER}"/>`,
  ink([['M4 328C-4 366 6 404 35 400 59 396 65 360 60 329', [3, 7, 7, 3]], ['M4 329C18 341 46 341 60 330', [2, 3, 2]]]),
  detail ? ink([['M14 350C12 368 18 384 28 390', [1, 5, 1]]], GRAIN) : '',
].join('');

/** He smokes the tildes that Vim puts where the text ends. */
const smoke = `<g class="fox-smoke">${[[28, 294, 1.1, -8, 1], [44, 260, 1.5, 8, 0.75], [24, 214, 2, -10, 0.5]].map(([x, y, scale, turn, strength]) =>
  place(`translate(${x} ${y}) rotate(${turn}) scale(${scale})`, ink([['M-13 3C-10 -5 -4 -6 0 -1 4 4 10 3 13 -4', [3, 5.5, 5.5, 3], 5]], SMOKE, ` opacity="${strength}"`))).join('')}</g>`;

const drawn = new Map<boolean, string>();
function portrait(detail: boolean): string {
  let out = drawn.get(detail);
  if (!out) {
    out = [
      chest(detail), '<g class="fox-head">', ears(detail), face(detail), eyes(detail), snout(detail), hat(detail), pipe(detail), smoke, '</g>', bowTie(detail),
    ].join('');
    drawn.set(detail, out);
  }
  return out;
}

export const fox = (className = ''): string =>
  `<svg class="fox ${className}" viewBox="-14 2 440 498" aria-hidden="true" focusable="false">${portrait(true)}</svg>`;

/** The app icon: the fox in an Acme window, with its tag line, its box and its scroll bar. */
export function foxIcon(size: number, plate = true): string {
  const small = size <= 32;
  const colours = { paper: '#fffbdc', tag: '#d9ecdf', bar: '#a39a4a' };
  // macOS wants air around the plate and a shadow under it. Elsewhere it fills the square.
  const { at, side, round } = plate ? { at: 100, side: 824, round: 185 } : { at: 16, side: 992, round: 150 };
  const strip = Math.round(side * 0.1);
  const tag = Math.round(side * 0.13);
  const edge = Math.max(8, Math.round((1024 / size) * 0.75));
  const [left, top] = [at + strip, at + tag];
  const scale = (side / 824) * (small ? 1.9 : 1.78);
  const id = `p${size}${plate ? 'm' : 'x'}`;
  const box = tag * 0.42;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">
<style>.fox-asleep,.fox-ember{display:none}${small ? '.fox-smoke{display:none}' : ''}</style>
<defs><clipPath id="${id}"><rect x="${at}" y="${at}" width="${side}" height="${side}" rx="${round}"/></clipPath>
<filter id="${id}s" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dx="0" dy="11" stdDeviation="13" flood-color="#000" flood-opacity=".3"/></filter></defs>
<rect x="${at}" y="${at}" width="${side}" height="${side}" rx="${round}" fill="${colours.paper}"${plate ? ` filter="url(#${id}s)"` : ''}/>
<g clip-path="url(#${id})">
<rect x="${at}" y="${at}" width="${side}" height="${side}" fill="${colours.paper}"/>
<rect x="${at}" y="${top}" width="${strip}" height="${side}" fill="${colours.bar}"/>
<rect x="${at}" y="${top + side * 0.12}" width="${strip - edge}" height="${side * 0.2}" fill="${colours.paper}"/>
<rect x="${at}" y="${at}" width="${side}" height="${tag}" fill="${colours.tag}"/>
<path d="M${at} ${top}H${at + side}M${left} ${top}V${at + side}" stroke="${colours.bar}" stroke-width="${edge}"/>
<rect x="${left + side * 0.02}" y="${at + (tag - box) / 2}" width="${box}" height="${box}" fill="${colours.bar}"/>
<g transform="translate(${at + side * (small ? 0.09 : 0.1)} ${at + side * (small ? 0.06 : 0.07)}) scale(${scale})">${portrait(!small)}</g>
</g></svg>`;
}

/** One line of text can be a fox too. */
export const FOX_IN_TEXT = '-^^,--,~';
