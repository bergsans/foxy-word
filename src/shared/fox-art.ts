// The fox, in flat, warm shapes. He sits beside the text and reads along, and he has
// a face that looks straight at you for the icon and for the conversation.
// Colours are CSS variables, so that he sits just as well on dark paper.

export interface FoxColours {
  fur: string;
  deep: string;
  cream: string;
  /** The chest, a shade darker so that the chin stands out. */
  chest: string;
  dark: string;
}
const FROM_THEME: FoxColours = { fur: 'var(--fox-fur)', deep: 'var(--fox-deep)', cream: 'var(--fox-cream)', chest: 'var(--fox-chest)', dark: 'var(--fox-dark)' };
const DAYLIGHT: FoxColours = { fur: '#c8703a', deep: '#a9572a', cream: '#fbf0d5', chest: '#ecd5a6', dark: '#46291a' };

const svg = (viewBox: string, body: string, className: string) =>
  `<svg class="fox ${className}" viewBox="${viewBox}" aria-hidden="true" focusable="false">${body}</svg>`;
const fill = (d: string, colour: string, more = '') => `<path d="${d}" fill="${colour}"${more}/>`;
/** Both kinds of eyes are always there. Styles decide which ones show. */
const eyes = (open: string, shut: string, c: FoxColours) =>
  `<g class="fox-awake">${fill(open, c.dark)}</g><path class="fox-asleep" d="${shut}" fill="none" stroke="${c.dark}" stroke-width="3.2" stroke-linecap="round"/>`;
const mirrored = (inner: string) => `${inner}<g transform="translate(260 0) scale(-1 1)">${inner}</g>`;

/** Sitting in profile with his tail around his feet. */
export function foxFigure(className = '', c: FoxColours = FROM_THEME): string {
  return svg('20 6 200 268', [
    `<g class="fox-ear">${fill('M112 60C118 40 128 26 141 18 147 36 146 58 138 78Z', c.deep)}</g>`,
    fill('M92 96C100 92 128 92 142 104 172 128 206 170 212 222 214 244 206 262 190 266L104 266C90 262 84 240 84 214 84 186 90 166 96 146 90 132 88 112 92 96Z', c.fur),
    fill('M92 122C104 126 112 132 114 142 116 166 112 192 116 222 118 240 122 256 128 266L104 266C90 262 84 240 84 214 84 186 90 166 95 146 91 138 90 130 92 122Z', c.chest),
    '<g class="fox-head">',
    fill('M26 122C44 116 62 108 76 92 84 82 88 74 92 66 94 44 98 26 108 10 122 24 130 44 130 66 140 78 146 94 144 110 140 130 122 142 104 142 84 142 60 138 42 132 34 130 26 128 26 122Z', c.fur),
    fill('M26 122C44 120 64 116 82 112 98 110 112 116 120 128 124 134 122 138 118 140 114 142 108 142 104 142 84 142 60 138 42 132 34 130 26 128 26 122Z', c.cream),
    fill('M108 24C116 34 120 46 120 60 112 60 106 62 101 66 102 50 104 36 108 24Z', c.dark),
    fill('M24 122C25 117 31 115 36 117 38 121 35 126 30 127 26 127 23 125 24 122Z', c.dark),
    eyes('M78 101C83 95 91 95 96 99 91 104 84 105 78 101Z', 'M77 99C83 104 91 104 97 98', c),
    '</g>',
    fill('M212 206C226 232 220 262 188 270 150 278 96 276 58 262 48 258 40 252 34 244 48 244 62 240 76 236 104 228 136 226 160 236 184 244 204 232 212 206Z', c.deep),
    fill('M34 244C48 244 62 240 76 236 82 234 88 233 94 232 90 238 96 242 90 248 96 252 90 258 94 263 96 266 92 269 88 269 78 268 68 266 58 262 48 258 40 252 34 244Z', c.cream),
  ].join(''), `fox-figure ${className}`);
}

const chest = (c: FoxColours) =>
  fill('M96 128C74 160 62 200 66 236 68 256 78 268 96 270H164C182 268 192 256 194 236 198 200 186 160 164 128Z', c.fur) +
  fill('M100 136C96 170 104 214 130 246 156 214 164 170 160 136Z', c.chest);
const face = (c: FoxColours) => [
  mirrored(fill('M66 92C54 66 50 40 54 12 76 20 96 38 108 62Z', c.fur) + fill('M69 76C63 58 60 44 61 28 74 36 86 48 94 62Z', c.dark)),
  fill('M130 52C166 52 196 70 206 104 188 110 176 122 164 138 152 154 142 166 130 172 118 166 108 154 96 138 84 122 72 110 54 104 64 70 94 52 130 52Z', c.fur),
  mirrored(fill('M54 104C80 104 102 112 114 130 122 144 126 158 130 172 118 166 108 154 96 138 84 122 72 110 54 104Z', c.cream)),
  fill('M120 160C124 156 136 156 140 160 140 167 135 172 130 174 125 172 120 167 120 160Z', c.dark),
  mirrored(eyes('M83 99C89 90 101 91 106 100 99 107 90 107 83 99Z', 'M84 98C90 104 99 104 105 99', c)),
].join('');

/** Only the face, looking at you. */
export const foxFace = (className = '', c: FoxColours = FROM_THEME): string => svg('48 8 164 170', face(c), `fox-face ${className}`);

/** The app icon: the fox in an Acme window, with its tag line, its box and its scroll bar. */
export function foxIcon(size: number, plate = true): string {
  const small = size <= 32;
  const c = DAYLIGHT;
  const paint = { paper: '#fffbdc', tag: '#d9ecdf', bar: '#a39a4a', ink: '#46291a' };
  // macOS wants air around the plate and a shadow under it. Elsewhere it fills the square.
  const { at, side, round } = plate ? { at: 100, side: 824, round: 185 } : { at: 16, side: 992, round: 150 };
  const strip = Math.round(side * 0.13);
  const tag = Math.round(side * 0.16);
  const edge = Math.max(8, Math.round((1024 / size) * 0.75));
  const [left, top] = [at + strip, at + tag];
  const scale = (side / 824) * 3.78;
  const id = `p${size}${plate ? 'm' : 'x'}`;
  const box = tag * 0.42;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">
<style>.fox-asleep{display:none}</style>
<defs><clipPath id="${id}"><rect x="${at}" y="${at}" width="${side}" height="${side}" rx="${round}"/></clipPath>
<filter id="${id}s" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dx="0" dy="11" stdDeviation="13" flood-color="#000" flood-opacity=".3"/></filter></defs>
<rect x="${at}" y="${at}" width="${side}" height="${side}" rx="${round}" fill="${paint.paper}"${plate ? ` filter="url(#${id}s)"` : ''}/>
<g clip-path="url(#${id})">
<rect x="${at}" y="${at}" width="${side}" height="${side}" fill="${paint.paper}"/>
<g transform="translate(${left + (side - strip) / 2} ${top + side * 0.075}) scale(${scale}) translate(-130 -12)">${chest(c)}${face(c)}</g>
<rect x="${at}" y="${top}" width="${strip}" height="${side}" fill="${paint.bar}"/>
<rect x="${at}" y="${top + side * 0.2}" width="${strip - edge}" height="${side * 0.27}" fill="${paint.paper}"/>
<rect x="${at}" y="${at}" width="${side}" height="${tag}" fill="${paint.tag}"/>
<path d="M${at} ${top}H${at + side}M${left} ${top}V${at + side}" stroke="${paint.bar}" stroke-width="${edge}"/>
<rect x="${left + side * 0.055}" y="${at + (tag - box) / 2}" width="${box}" height="${box}" fill="${c.fur}"/>
${small ? '' : `<path d="M${left + side * 0.055 + box * 1.7} ${at + tag / 2}H${left + side * 0.5}M${left + side * 0.56} ${at + tag / 2}H${left + side * 0.66}" stroke="${paint.ink}" stroke-width="${box * 0.3}" opacity=".62"/>`}
</g></svg>`;
}

/** One line of text can be a fox too. */
export const FOX_IN_TEXT = '-^^,--,~';
