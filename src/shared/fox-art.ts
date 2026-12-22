// The fox. A mascot in the family of Tux and Glenda: well fed, pleased with himself
// (or herself, nobody has dared to ask), with a top hat, a copyleft pin in the bow tie
// and, this being a Unix sort of program, a pipe. The smoke is made of the tildes that
// Vim puts where the text ends.

/** The only colour that has to change with the paper. */
export interface FoxColours {
  smoke: string;
}
const FROM_THEME: FoxColours = { smoke: 'var(--fox-smoke)' };
const [FUR, SHADE, CREAM, CHEST, DARK, PAD] = ['#cd7239', '#aa562a', '#fdf3da', '#f0d9a8', '#46291a', '#c98f6a'];
const [WINE, CLARET, GOLD, BRIAR, EMBERS, EBONY, FELT] = ['#7a2d3b', '#561d29', '#d6a73c', '#6a3a1e', '#2c1509', '#241510', '#33272b'];

const svg = (viewBox: string, body: string, className: string) =>
  `<svg class="fox ${className}" viewBox="${viewBox}" aria-hidden="true" focusable="false">${body}</svg>`;
const fill = (d: string, colour: string) => `<path d="${d}" fill="${colour}"/>`;
const line = (d: string, colour: string, width: number, more = '') =>
  `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${more}/>`;
const mirrored = (inner: string) => `${inner}<g transform="translate(260 0) scale(-1 1)">${inner}</g>`;
/** Open and closed eyes are always there. Styles decide which ones show. */
const eyes = (open: string, shut: string) => `<g class="fox-awake">${open}</g><g class="fox-asleep">${shut}</g>`;

const tildes = (at: [x: number, y: number, scale: number][], c: FoxColours) =>
  `<g class="fox-smoke">${at.map(([x, y, scale], i) =>
    `<path transform="translate(${x} ${y}) scale(${scale})" d="M-13 3C-10 -5 -4 -6 0 -1 4 4 10 3 13 -4" fill="none" stroke="${c.smoke}" stroke-width="4.6" stroke-linecap="round" opacity="${[1, 0.75, 0.5][i]}"/>`).join('')}</g>`;

const copyleft = (x: number, y: number, r: number) =>
  `<g transform="translate(${x} ${y})"><circle r="${r}" fill="${GOLD}"/><circle r="${r * 0.78}" fill="none" stroke="${CLARET}" stroke-width="${r * 0.15}"/><path d="M${-r * 0.3} ${-r * 0.26}A${r * 0.4} ${r * 0.4} 0 1 1 ${-r * 0.3} ${r * 0.26}" fill="none" stroke="${CLARET}" stroke-width="${r * 0.2}" stroke-linecap="round"/></g>`;

const hat = (place: string) =>
  `<g transform="${place}">${fill('M-31 4C-31 -24 -34 -46 -37 -68 -24 -75 24 -75 37 -68 34 -46 31 -24 31 4Z', FELT)}${fill('M-32 -20C-18 -14 18 -14 32 -20L31 4H-31Z', WINE)}${fill('M-59 -9C-57 -15 -49 -13 -41 -8 -29 -2 -15 0 0 0 15 0 29 -2 41 -8 49 -13 57 -15 59 -9 60 2 46 10 28 13 10 16 -10 16 -28 13 -46 10 -60 2 -59 -9Z', FELT)}</g>`;

/** Sitting in profile, reading along. This is how he keeps you company beside the text. */
export function foxFigure(className = '', c: FoxColours = FROM_THEME): string {
  return svg('-8 2 226 272', [
    fill('M112 60C118 40 128 26 141 18 147 36 146 58 138 78Z', SHADE),
    fill('M92 96C100 92 128 92 142 104 172 128 206 170 212 222 214 244 206 262 190 266L104 266C90 262 84 240 84 214 84 186 90 166 96 146 90 132 88 112 92 96Z', FUR),
    fill('M92 122C104 126 112 132 114 142 116 166 112 192 116 222 118 240 122 256 128 266L104 266C90 262 84 240 84 214 84 186 90 166 95 146 91 138 90 130 92 122Z', CHEST),
    `<g transform="translate(104 154) rotate(8)">${fill('M0 -2C-10 -13 -22 -14 -28 -8 -30 1 -28 10 -22 14 -12 13 -4 8 0 2Z', WINE)}${fill('M0 -2C8 -14 22 -17 32 -12 36 -2 34 9 28 15 16 15 6 9 0 2Z', WINE)}${copyleft(0, 0, 7.5)}</g>`,
    '<g class="fox-head">',
    fill('M26 122C44 116 62 108 76 92 84 82 88 74 92 66 94 44 98 26 108 10 122 24 130 44 130 66 141 78 147 94 146 112 143 134 124 145 104 143 84 142 60 138 42 132 34 130 26 128 26 122Z', FUR),
    fill('M26 122C44 120 64 116 82 112 98 110 112 116 120 128 124 134 122 140 118 142 114 144 108 143 104 143 84 142 60 138 42 132 34 130 26 128 26 122Z', CREAM),
    fill('M108 24C116 34 120 46 120 60 112 60 106 62 101 66 102 50 104 36 108 24Z', DARK),
    hat('translate(84 74) rotate(-24) scale(.62)'),
    fill('M23 121C24 115 31 113 37 115 39 120 36 126 30 128 25 127 22 125 23 121Z', DARK),
    line('M44 131C58 133 70 131 80 124', DARK, 2.4),
    eyes(`${fill('M77 102C82 93 93 92 100 98 94 106 84 108 77 102Z', DARK)}<circle cx="87" cy="98.6" r="1.8" fill="#fff"/>`, line('M77 100C83 106 92 106 99 99', DARK, 3)),
    line('M98 98C101 97 103.5 95 105 92.5M95 96C97.5 94.5 99.5 92 100.5 89.5', DARK, 1.9),
    line('M60 133C46 138 34 146 24 157', EBONY, 4.8),
    line('M34 148L29.5 152', GOLD, 6.8, ' stroke-linecap="butt"'),
    fill('M3 145C11 143 22 145 28 150 30 160 28 173 19 177 8 179 0 172 0 162 0 156 2 149 3 145Z', BRIAR),
    fill('M1.5 145C9 141 23 143 29 149 22 152 9 151 1.5 145Z', EMBERS),
    '</g>',
    tildes([[13, 126, 0.62], [7, 106, 0.82], [15, 82, 1.05]], c),
    fill('M212 206C226 232 220 262 188 270 150 278 96 276 58 262 48 258 40 252 34 244 48 244 62 240 76 236 104 228 136 226 160 236 184 244 204 232 212 206Z', SHADE),
    fill('M34 244C48 244 62 240 76 236 82 234 88 233 94 232 90 238 96 242 90 248 96 252 90 258 94 263 96 266 92 269 88 269 78 268 68 266 58 262 48 258 40 252 34 244Z', CREAM),
  ].join(''), `fox-figure ${className}`);
}

function sitting(c: FoxColours, detail = true): string {
  return [
    fill('M168 250C216 266 256 238 254 190 253 158 238 138 223 125 216 119 209 124 211 133 214 156 206 177 189 190 175 201 167 216 168 250Z', SHADE),
    fill('M223 125C238 138 253 158 254 188 248 179 242 184 238 177 232 183 227 174 221 176 217 170 212 171 208 164 211 154 213 144 211 133 209 124 216 119 223 125Z', CREAM),
    fill('M106 138C72 168 53 206 58 240 61 264 88 274 130 274 172 274 199 264 202 240 207 206 188 168 154 138Z', FUR),
    fill('M130 160C160 164 174 200 172 230 170 252 153 262 130 262 107 262 90 252 88 230 86 200 100 164 130 160Z', CHEST),
    mirrored(`<g transform="rotate(-20 72 262)"><ellipse cx="72" cy="262" rx="29" ry="19" fill="${DARK}"/><ellipse cx="78" cy="265" rx="10" ry="7" fill="${PAD}"/><circle cx="58" cy="254" r="4.2" fill="${PAD}"/><circle cx="69" cy="250" r="4.2" fill="${PAD}"/><circle cx="80" cy="251" r="4.2" fill="${PAD}"/></g>`),
    line('M78 188C70 207 84 226 110 224', SHADE, 21),
    `<ellipse cx="114" cy="224" rx="12" ry="10.5" fill="${DARK}"/>`,
    `<g transform="translate(130 191)">${fill('M-4 0C-16 -15 -32 -19 -42 -13 -47 -4 -46 9 -40 17 -28 20 -14 13 -4 2Z', WINE)}${fill('M4 0C16 -15 32 -19 42 -13 47 -4 46 9 40 17 28 20 14 13 4 2Z', WINE)}${detail ? line('M-12 -1C-20 -4 -28 -5 -34 -3M12 -1C20 -4 28 -5 34 -3', CLARET, 2.6) : ''}${copyleft(0, 0, 10.5)}</g>`,
    '<g class="fox-head" transform="rotate(-6 130 160)">',
    mirrored(fill('M66 92C54 66 50 40 54 12 76 20 96 38 108 62Z', FUR) + fill('M69 76C63 58 60 44 61 28 74 36 86 48 94 62Z', DARK)),
    fill('M130 50C168 50 198 70 208 104 191 109 181 120 171 135 161 151 153 169 143 179 136 185 124 185 117 179 107 169 99 151 89 135 79 120 69 109 52 104 62 70 92 50 130 50Z', FUR),
    mirrored(fill('M52 104C82 101 105 111 115 130 120 141 124 147 130.5 149L130.5 184C125 184 121 183 117 179 107 169 99 151 89 135 79 120 69 109 52 104Z', CREAM)),
    hat('translate(137 51) rotate(11) scale(.97)'),
    mirrored(eyes(`${fill('M80 101C86 89 101 89 108 101 100 110 88 110 80 101Z', DARK)}<circle cx="96.5" cy="96.5" r="2.5" fill="#fff"/>`, line('M82 99C89 107 100 107 107 100', DARK, 3.4))),
    detail ? mirrored(line('M82 98.5C78 98 75.5 96 74 93M86 93.6C83 92 81.5 90 80.5 87', DARK, 2.3)) : '',
    detail ? line('M81 81C87 75 97 75 104 80', SHADE, 3.6) + line('M157 82C163 75.5 173 75 181 81', SHADE, 3.6) : '',
    fill('M117 147C121 141 139 141 143 147 143 155 136 161 130 161 124 161 117 155 117 147Z', DARK),
    detail ? '<ellipse cx="126" cy="147.5" rx="4" ry="1.8" fill="#fff" opacity=".45"/>' : '',
    line('M130 161V167C124 176 112 175 106 165M130 167C137 175 146 174 152 168', DARK, 3),
    line('M148 171C162 178 174 183 188 183', EBONY, 6),
    line('M168 180.6L174 182.2', GOLD, 8.4, ' stroke-linecap="butt"'),
    fill('M182 157C192 153 208 154 217 159 219 175 215 191 201 193 188 193 180 179 182 157Z', BRIAR),
    fill('M182 157C192 152 208 153 217 159 208 164 192 164 182 157Z', EMBERS),
    '</g>',
    tildes([[214, 124, 0.8], [225, 101, 1.05], [215, 73, 1.35]], c),
  ].join('');
}

/** Facing you, with his feet out. This is who answers when you ask. */
export const foxSitting = (className = '', c: FoxColours = FROM_THEME): string => svg('28 -26 232 312', sitting(c), `fox-sitting ${className}`);

/** The app icon: the fox in an Acme window, with its tag line, its box and its scroll bar. */
export function foxIcon(size: number, plate = true): string {
  const small = size <= 32;
  const paint = { paper: '#fffbdc', tag: '#d9ecdf', bar: '#a39a4a' };
  // macOS wants air around the plate and a shadow under it. Elsewhere it fills the square.
  const { at, side, round } = plate ? { at: 100, side: 824, round: 185 } : { at: 16, side: 992, round: 150 };
  const strip = Math.round(side * 0.12);
  const tag = Math.round(side * 0.15);
  const edge = Math.max(8, Math.round((1024 / size) * 0.75));
  const [left, top] = [at + strip, at + tag];
  const scale = (side / 824) * 2.96;
  const id = `p${size}${plate ? 'm' : 'x'}`;
  const box = tag * 0.42;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">
<style>.fox-asleep{display:none}</style>
<defs><clipPath id="${id}"><rect x="${at}" y="${at}" width="${side}" height="${side}" rx="${round}"/></clipPath>
<clipPath id="${id}b"><path d="M${left + edge / 2} ${at}H${at + side}V${at + side}H${left + edge / 2}Z"/></clipPath>
<filter id="${id}s" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dx="0" dy="11" stdDeviation="13" flood-color="#000" flood-opacity=".3"/></filter></defs>
<rect x="${at}" y="${at}" width="${side}" height="${side}" rx="${round}" fill="${paint.paper}"${plate ? ` filter="url(#${id}s)"` : ''}/>
<g clip-path="url(#${id})">
<rect x="${at}" y="${at}" width="${side}" height="${side}" fill="${paint.paper}"/>
<rect x="${at}" y="${top}" width="${strip}" height="${side}" fill="${paint.bar}"/>
<rect x="${at}" y="${top + side * 0.2}" width="${strip - edge}" height="${side * 0.27}" fill="${paint.paper}"/>
<rect x="${at}" y="${at}" width="${side}" height="${tag}" fill="${paint.tag}"/>
<path d="M${at} ${top}H${at + side}M${left} ${top}V${at + side}" stroke="${paint.bar}" stroke-width="${edge}"/>
<rect x="${left + side * 0.02}" y="${at + (tag - box) / 2}" width="${box}" height="${box}" fill="${paint.bar}"/>
<g clip-path="url(#${id}b)"><g transform="translate(${left + (side - strip) / 2 - side * 0.008} ${at + side * 0.055}) scale(${scale}) translate(-146 22)">${sitting({ smoke: '#b9ad83' }, !small)}</g></g>
</g></svg>`;
}

/** One line of text can be a fox too. */
export const FOX_IN_TEXT = '-^^,--,~';
