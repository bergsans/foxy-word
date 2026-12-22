// The fox. A mascot in the family of Tux and Glenda: crooked hat, one eye on you, a quill
// for writing, and `:wq` under his feet. The pattern on the bow tie is `|`, since this is a
// Unix sort of program, and for the same reason he has a pipe. It smokes the tildes that Vim
// puts where the text ends. And if you have been looking for your Esc key, he has it.

/** The only colour that has to change with the paper. */
export interface FoxColours {
  smoke: string;
}
const FROM_THEME: FoxColours = { smoke: 'var(--fox-smoke)' };
const [FUR, SHADE, SHADOW, DARK] = ['#cd7239', '#aa562a', '#8f4520', '#46291a'];
const [CREAM, CHEST, TAIL_TIP, SOLE] = ['#fdf3da', '#f0d9a8', '#f8e7c3', '#e9bd97'];
const [WINE, CLARET, GOLD, FELT, CREASE] = ['#7a2d3b', '#561d29', '#d6a73c', '#33272b', '#4a3b40'];
const [BRIAR, GRAIN, EMBERS, EBONY, QUILL, VANE] = ['#6a3a1e', '#93582f', '#2c1509', '#241510', '#f4e4bf', '#dcc08a'];

/** `:w`, `q` and `esc` in Go Mono, as shapes, so that they need no typeface. */
const WRITE = 'M-9.7 0V-4.5H-5.3V0ZM-9.7 -9.3V-13.8H-5.3V-9.3ZM2.7 0 1 -11.1H0.1V-13.3H5V-11.1H4L4.9 -4.9H4.9L6.4 -10.7H9.4L10.8 -4.6H10.8L11.8 -11.1H10.8V-13.3H14.9V-11.1H13.9L12.3 0H9.3L7.6 -7.3H7.5L5.7 0Z';
const QUIT = 'M5.7 -13.3V2.7H7.2V4.8H1V2.7H2.3V-2Q0.4 0.3 -1.9 0.3Q-4.1 0.3 -5.4 -1.4Q-6.7 -3.2 -6.7 -6.2Q-6.7 -9.7 -5 -11.6Q-3.3 -13.6 -0.3 -13.6Q0.8 -13.6 2.3 -13.3ZM2.3 -10.8 1.9 -10.9Q0.9 -11.2 0.1 -11.2Q-3.1 -11.2 -3.1 -6.6Q-3.1 -2.4 -0.7 -2.4Q0.8 -2.4 2.3 -4.5Z';
const ESC = 'M-4.9 -1.9V-0.4Q-6.7 0.2 -8.4 0.2Q-10.6 0.2 -11.8 -0.9Q-13 -2 -13 -3.9Q-13 -5.8 -11.9 -7Q-10.7 -8.1 -8.8 -8.1Q-7 -8.1 -6 -7Q-5 -5.9 -5 -3.9V-3.5H-10.8Q-10.7 -2.9 -10.5 -2.5Q-9.9 -1.2 -8 -1.2Q-6.8 -1.2 -4.9 -1.9ZM-10.7 -4.8H-7.2Q-7.2 -5.7 -7.6 -6.2Q-8.1 -6.8 -8.9 -6.8Q-9.8 -6.8 -10.3 -6.1Q-10.7 -5.6 -10.7 -4.8ZM-3.1 -0.4V-2.7H-1.9L-1.7 -1.6Q-0.6 -1.1 0.2 -1.1Q1.4 -1.1 1.4 -1.9Q1.4 -2.4 1.1 -2.6Q0.9 -2.8 0.1 -3L-0.9 -3.3Q-3.3 -4 -3.3 -5.7Q-3.3 -7 -2.2 -7.6Q-1.4 -8.1 0.2 -8.1Q1.7 -8.1 3 -7.7V-5.4H1.8L1.6 -6.6Q0.9 -6.9 0.1 -6.9Q-1.2 -6.9 -1.2 -6Q-1.2 -5.5 -0.9 -5.4Q-0.6 -5.2 0.1 -5L1.3 -4.6Q2.5 -4.2 3 -3.8Q3.5 -3.3 3.5 -2.4Q3.5 -1.2 2.6 -0.5Q1.7 0.2 0.2 0.2Q-1.3 0.2 -3.1 -0.4ZM13.1 -1.9V-0.4Q11.4 0.2 9.9 0.2Q7.6 0.2 6.3 -0.9Q5 -2 5 -4Q5 -5.9 6.3 -7Q7.6 -8.1 10 -8.1Q11.5 -8.1 13 -7.7V-5.1H11.8L11.6 -6.5Q10.8 -6.9 9.9 -6.9Q7.3 -6.9 7.3 -4.2Q7.3 -2.7 8.1 -1.9Q8.8 -1.3 10.2 -1.3Q11.3 -1.3 13.1 -1.9Z';

const svg = (viewBox: string, body: string, className: string) =>
  `<svg class="fox ${className}" viewBox="${viewBox}" aria-hidden="true" focusable="false">${body}</svg>`;
const fill = (d: string, colour: string, more = '') => `<path d="${d}" fill="${colour}"${more}/>`;
const line = (d: string, colour: string, width: number, more = '') =>
  `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${more}/>`;
const group = (transform: string, inner: string) => `<g transform="${transform}">${inner}</g>`;
const mirrored = (inner: string) => inner + group('translate(260 0) scale(-1 1)', inner);
/** Open and closed eyes are always there. Styles decide which ones show. */
const eyes = (open: string, shut: string) => `<g class="fox-awake">${open}</g><g class="fox-asleep">${shut}</g>`;
const shadow = (d: string, strength: number) => fill(d, SHADOW, ` opacity="${strength}"`);

const tildes = (at: [x: number, y: number, scale: number, turn: number][], c: FoxColours) =>
  `<g class="fox-smoke">${at.map(([x, y, scale, turn], i) =>
    `<path transform="translate(${x} ${y}) rotate(${turn}) scale(${scale})" d="M-13 3C-10 -5 -4 -6 0 -1 4 4 10 3 13 -4" fill="none" stroke="${c.smoke}" stroke-width="4.6" stroke-linecap="round" opacity="${[1, 0.78, 0.55][i]}"/>`).join('')}</g>`;

const quill =
  fill('M0 4C-13 -14 -17 -44 -11 -74 -8 -88 -2 -98 6 -104 5 -70 4 -34 0 4Z', QUILL) +
  fill('M0 4C12 -10 18 -30 18 -54 18 -76 14 -92 6 -104 5 -70 4 -34 0 4Z', VANE) +
  line('M-15 -52L-4 -44M-14 -34L-3 -27', VANE, 2.4) + line('M17 -62L6 -52M15 -42L5 -33', QUILL, 2.4) +
  line('M6 -103C6 -68 4 -30 -1 16', SHADE, 2.6);

const hat = (place: string) => group(place, [
  group('translate(20 -14) rotate(38)', quill),
  fill('M-31 4C-31 -20 -38 -40 -42 -60 -28 -72 -6 -62 8 -68 20 -73 32 -72 38 -66 33 -46 31 -24 31 4Z', FELT),
  line('M-34 -44C-24 -38 -16 -40 -10 -46', CREASE, 3),
  fill('M-33 -20C-18 -13 18 -13 32 -20L31 5H-31Z', WINE),
  fill('M-59 -9C-57 -16 -49 -14 -41 -8 -29 -2 -15 0 0 0 15 0 29 -2 41 -7 49 -11 58 -11 60 -4 60 5 46 11 28 14 10 17 -10 17 -28 14 -46 11 -60 2 -59 -9Z', FELT),
].join(''));

const bowTie = (place: string, detail = true) => group(place, [
  fill('M-4 0C-16 -16 -34 -21 -46 -14 -51 -4 -50 11 -43 19 -30 22 -14 14 -4 2Z', WINE),
  fill('M4 0C16 -16 34 -21 46 -14 51 -4 50 11 43 19 30 22 14 14 4 2Z', WINE),
  detail ? line('M-20 -8V8M-31 -10V11M-41 -8V9M20 -8V8M31 -10V11M41 -8V9', GOLD, 3.2) : '',
  `<rect x="-9" y="-10" width="18" height="21" rx="5" fill="${CLARET}"/>`,
  line('M0 -5V6', GOLD, 3.2),
].join(''));

/** Sitting in profile, reading along. This is how he keeps you company beside the text. */
export function foxFigure(className = '', c: FoxColours = FROM_THEME): string {
  return svg('-10 -20 230 296', [
    fill('M112 60C118 40 128 26 141 18 147 36 146 58 138 78Z', SHADE),
    fill('M92 96C100 92 128 92 142 104 172 128 206 170 212 222 214 244 206 262 190 266L104 266C90 262 84 240 84 214 84 186 90 166 96 146 90 132 88 112 92 96Z', FUR),
    shadow('M112 140C128 142 142 136 148 124 160 132 172 146 182 160 170 156 150 158 134 156 124 154 116 148 112 140Z', 0.3),
    fill('M92 122C104 126 112 132 114 142 116 166 112 192 116 222 118 240 122 256 128 266L104 266C90 262 84 240 84 214 84 186 90 166 95 146 91 138 90 130 92 122Z', CHEST),
    bowTie('translate(103 157) rotate(14) scale(.66)'),
    '<g class="fox-head">',
    // The far cheek, and then the head itself.
    fill('M26 122C44 116 62 108 76 92 84 82 88 74 92 66 94 44 98 26 108 10L114 24 121 20C129 36 132 52 130 66 141 78 147 94 146 112L158 122 143 125 148 140 131 135 126 149 113 140 104 143C84 142 60 138 42 132 34 130 26 128 26 122Z', FUR),
    fill('M26 122C44 120 64 116 82 112 98 110 114 114 124 124L140 126 130 130 134 137 122 134 118 142 110 137 104 142C84 142 60 138 42 132 34 130 26 128 26 122Z', CREAM),
    fill('M108 28C116 38 120 48 120 60 112 60 106 62 101 66 102 52 104 40 108 28Z', DARK),
    shadow('M80 88C94 88 112 80 122 66 118 62 108 60 100 60L88 74C84 80 82 84 80 88Z', 0.3),
    hat('translate(83 73) rotate(-26) scale(.6)'),
    fill('M23 121C24 114 32 112 38 115 40 121 36 127 30 128.5 25 128 22 126 23 121Z', DARK),
    line('M42 131C58 135 74 133 86 121M84 118.5C86 118 88 119 89 121', DARK, 2.5),
    fill('M50 133L54 140 58 133.6Z', '#fff', ` stroke="${DARK}" stroke-width="1.3" stroke-linejoin="round"`),
    [[60, 126], [66, 123], [65, 128.5]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.3" fill="${SHADE}"/>`).join(''),
    eyes(
      `<ellipse cx="88" cy="101" rx="8.8" ry="7.6" fill="${CREAM}"/><circle cx="85.4" cy="101.6" r="5" fill="${DARK}"/><circle cx="86.8" cy="99.6" r="1.6" fill="#fff"/>`,
      line('M78 101C84 107 93 106.5 98 100', DARK, 3),
    ),
    line('M78 91C84 85 94 85 101 91', DARK, 4.4),
    line('M60 134C48 139 36 146 24 159', EBONY, 5),
    line('M34 149L29.5 153', GOLD, 7, ' stroke-linecap="butt"'),
    fill('M1 146C10 143 23 145 30 151 33 162 30 176 19 180 6 182 -3 174 -3 163 -3 157 -1 150 1 146Z', BRIAR),
    fill('M-0.5 146C8 141 24 143 31 150 23 153 8 152 -0.5 146Z', EMBERS),
    line('M4 156C3 163 5 169 9 173', GRAIN, 2.8),
    '</g>',
    tildes([[14, 128, 0.64, -8], [6, 107, 0.84, 8], [16, 81, 1.12, -10]], c),
    fill('M212 206C226 232 220 262 188 270 150 278 96 276 58 262 48 258 40 252 34 244 48 244 62 240 76 236 104 228 136 226 160 236 184 244 204 232 212 206Z', SHADE),
    shadow('M218 226C220 248 210 264 188 270 158 277 118 276 84 270 124 270 170 266 194 254 206 246 214 236 218 226Z', 0.35),
    fill('M34 244C48 244 62 240 76 236 82 234 88 233 94 232 90 238 96 242 90 248 96 252 90 258 94 263 96 266 92 269 88 269 78 268 68 266 58 262 48 258 40 252 34 244Z', TAIL_TIP),
  ].join(''), `fox-figure ${className}`);
}

function sitting(c: FoxColours, detail = true): string {
  const only = (part: string) => (detail ? part : '');
  return [
    // Tail
    fill('M168 250C216 266 256 238 254 190 253 158 238 138 223 125 216 119 209 124 211 133 214 156 206 177 189 190 175 201 167 216 168 250Z', SHADE),
    fill('M223 125C238 138 253 158 254 188 248 179 242 184 238 177 232 183 227 174 221 176 217 170 212 171 208 164 211 154 213 144 211 133 209 124 216 119 223 125Z', TAIL_TIP),
    shadow('M168 250C216 266 256 238 254 190 254 184 253 178 252 172 250 214 214 246 170 236Z', 0.35),
    // Body
    fill('M106 138C72 168 53 206 58 240 61 264 88 274 130 274 172 274 199 264 202 240 207 206 188 168 154 138Z', FUR),
    fill('M130 160C160 164 174 200 172 230 170 252 153 262 130 262 107 262 90 252 88 230 86 200 100 164 130 160Z', CHEST),
    shadow('M202 240C199 264 172 274 130 274 108 274 88 271 75 262 118 268 176 262 186 226 192 204 184 176 168 152 189 174 206 208 202 240Z', 0.28),
    shadow('M99 172C108 190 152 194 166 174 160 164 146 158 130 158 116 158 104 164 99 172Z', 0.4),
    // Feet
    group('rotate(-24 70 262)', `<ellipse cx="70" cy="262" rx="31" ry="21" fill="${DARK}"/>${group('translate(70 270)', fill(WRITE, SOLE))}`),
    group('rotate(16 190 264)', `<ellipse cx="190" cy="264" rx="30" ry="20" fill="${DARK}"/>${group('translate(190 271)', fill(QUIT, SOLE))}`),
    // The key that you have been looking for
    group('translate(134 236) rotate(-9)', [
      fill('M-23 -14H23C26 -14 27 -12 27 -10L29 14C29 18 27 20 23 20H-23C-27 20 -29 18 -29 14L-27 -10C-27 -12 -26 -14 -23 -14Z', '#b59a68'),
      fill('M-20 -14H20C22 -14 23 -13 23 -11L24 8C24 11 22 12 20 12H-20C-22 12 -24 11 -24 8L-23 -11C-23 -13 -22 -14 -20 -14Z', '#fff9ea'),
      group('translate(0 4.5)', fill(ESC, DARK)),
    ].join('')),
    line('M76 188C64 206 74 226 100 228', SHADE, 21),
    `<ellipse cx="106" cy="229" rx="13" ry="11" transform="rotate(8 106 229)" fill="${DARK}"/>`,
    line('M113 222C116 224 118 227 118 230M116 219C120 221 122 224 122 227', DARK, 4.6),
    bowTie('translate(130 193) rotate(9)', detail),
    '<g class="fox-head"><g transform="rotate(-8 130 160)">',
    // One whole ear, and one that has seen a fight
    fill('M66 92C54 66 50 40 54 12 76 20 96 38 108 62Z', FUR) + fill('M69 76C63 58 60 44 61 28 74 36 86 48 94 62Z', DARK),
    group('translate(260 0) scale(-1 1)', fill('M66 92C56 70 50 48 50 30L60 33 57 16C78 22 97 39 108 62Z', FUR) + fill('M69 76C64 62 61 52 61 42 74 44 86 50 94 62Z', DARK)),
    mirrored(
      fill('M60 88C46 95 35 107 26 121 35 121 42 120 48 117 43 127 41 137 41 148 51 142 59 134 65 125 64 137 67 148 73 158 82 149 90 139 95 128Z', FUR) +
      fill('M58 101C49 106 43 112 38 119 45 119 51 116 56 112 51 121 49 130 49 138 57 132 63 124 68 115 68 128 70 138 75 147 82 139 88 130 92 121Z', CREAM)),
    fill('M130 50C168 50 198 70 208 104 191 109 181 120 171 135 161 151 153 169 143 179 136 185 124 185 117 179 107 169 99 151 89 135 79 120 69 109 52 104 62 70 92 50 130 50Z', FUR),
    mirrored(fill('M52 104C82 101 105 111 115 130 120 141 124 147 130.5 149L130.5 184C125 184 121 183 117 179 107 169 99 151 89 135 79 120 69 109 52 104Z', CREAM)),
    shadow('M72 84C96 92 150 84 188 62 182 56 172 53 160 51L74 66C70 72 70 80 72 84Z', 0.32),
    hat('translate(128 50) rotate(-10)'),
    eyes(
      `${fill('M78 103C86 97 100 97 109 103 100 109 88 109 78 103Z', DARK)}<circle cx="96" cy="101.6" r="2.1" fill="#fff"/><ellipse cx="166" cy="99" rx="12.5" ry="11.5" fill="${CREAM}"/><circle cx="163.5" cy="100" r="7.6" fill="${DARK}"/><circle cx="166" cy="97" r="2.4" fill="#fff"/>`,
      line('M80 102C88 108 100 108 108 102M153 100C160 107 172 107 180 100', DARK, 3.6),
    ),
    line('M75 93C86 87 98 89 108 95M152 79C160 70 174 69 184 77', DARK, 6),
    fill('M116 147C120 140 140 140 144 147 144 156 136 162 130 162 124 162 116 156 116 147Z', DARK),
    only('<ellipse cx="126" cy="147.3" rx="4.2" ry="1.9" fill="#fff" opacity=".45"/>'),
    only(mirrored([[104, 152], [98, 146], [107, 145]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.7" fill="${SHADE}"/>`).join(''))),
    line('M130 162V167C121 179 103 177 93 158M90 160C91 157 94 155 97 155M130 167C137 175 146 174 152 168', DARK, 3.2),
    only(fill('M106 169.5L110.5 178.5 115 172.4Z', '#fff', ` stroke="${DARK}" stroke-width="1.6" stroke-linejoin="round"`)),
    line('M148 171C162 178 172 190 186 190', EBONY, 6.4),
    line('M166 184L172 187', GOLD, 9, ' stroke-linecap="butt"'),
    fill('M181 158C192 153 212 155 222 161 225 180 219 200 202 202 186 201 178 182 181 158Z', BRIAR),
    fill('M181 158C192 153 212 154 222 161 212 166 192 165 181 158Z', EMBERS),
    only(line('M189 171C188 179 190 187 195 192', GRAIN, 3.4)),
    '</g></g>',
    tildes([[229, 122, 0.85, -8], [243, 95, 1.12, 7], [229, 62, 1.5, -10]], c),
  ].join('');
}

/** Facing you, with his feet out. This is who answers when you ask. */
export const foxSitting = (className = '', c: FoxColours = FROM_THEME): string => svg('16 -62 248 354', sitting(c), `fox-sitting ${className}`);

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
  const scale = (side / 824) * 2.78;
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
<g clip-path="url(#${id}b)"><g transform="translate(${left + (side - strip) / 2 - side * 0.004} ${at + side * 0.075}) scale(${scale}) translate(-142 27)">${sitting({ smoke: '#b9ad83' }, !small)}</g></g>
</g></svg>`;
}

/** One line of text can be a fox too. */
export const FOX_IN_TEXT = '-^^,--,~';
