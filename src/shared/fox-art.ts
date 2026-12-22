// The fox: a Victorian of uncertain sex and excellent manners, in a smoking jacket,
// with a pipe. Beside the text he sits in profile and reads along, bare-headed as one
// should be indoors. The app icon shows him dressed to go out, in a top hat.

/** The colours that have to change with the paper. The rest of him stays the same. */
export interface FoxColours {
  coat: string;
  lapel: string;
  smoke: string;
}
const FROM_THEME: FoxColours = { coat: 'var(--fox-coat)', lapel: 'var(--fox-lapel)', smoke: 'var(--fox-smoke)' };
const DAYLIGHT: FoxColours = { coat: '#6d2a36', lapel: '#4c1a25', smoke: '#b9ad83' };
const [FUR, SHADE, CREAM, DARK] = ['#c8703a', '#a9572a', '#fbf0d5', '#46291a'];
const [SHIRT, SILK, GOLD, BRIAR, EMBERS, FELT] = ['#fdf7e6', '#e3c37a', '#c9982f', '#5a3018', '#2c1509', '#2d2327'];

const svg = (viewBox: string, body: string, className: string) =>
  `<svg class="fox ${className}" viewBox="${viewBox}" aria-hidden="true" focusable="false">${body}</svg>`;
const fill = (d: string, colour: string) => `<path d="${d}" fill="${colour}"/>`;
const line = (d: string, colour: string, width: number, more = '') =>
  `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${more}/>`;
const mirrored = (inner: string) => `${inner}<g transform="translate(260 0) scale(-1 1)">${inner}</g>`;
/** Open and closed eyes are always there. Styles decide which ones show. */
const eyes = (open: string, shut: string) => `<g class="fox-awake">${open}</g><g class="fox-asleep">${shut}</g>`;
/** Three wisps on top of each other. One hangs in the air, all three rise when he thinks. */
const smoke = (wisps: string[], c: FoxColours, width: number) =>
  `<g class="fox-smoke">${wisps.map((d) => line(d, c.smoke, width)).join('')}</g>`;

export function foxFigure(className = '', c: FoxColours = FROM_THEME): string {
  return svg('-2 6 218 268', [
    fill('M112 60C118 40 128 26 141 18 147 36 146 58 138 78Z', SHADE),
    fill('M88 132C92 112 122 104 142 112 174 134 207 172 212 222 214 244 206 262 190 266L104 266C90 262 82 240 82 214 82 186 88 160 88 132Z', c.coat),
    fill('M92 138C98 150 101 164 101 182 101 212 96 240 98 264 88 256 82 236 82 214 82 186 88 162 92 138Z', SHIRT),
    fill('M96 134C108 150 116 170 114 196 112 222 104 244 104 266L96 263C94 240 101 212 101 186 101 168 98 152 92 140Z', c.lapel),
    fill('M88 136C98 146 116 148 134 138 137 144 137 150 134 155 118 163 98 161 87 152Z', SHIRT),
    fill('M86 148C94 156 106 160 118 158 112 168 104 174 98 184 90 178 84 168 82 158 82 153 83 149 86 148Z', SILK),
    line('M92 158C93 166 95 172 98 178M101 162C101 166 100 171 99 175', GOLD, 1.6),
    line('M150 152C164 172 168 196 160 222 156 232 150 238 142 240', c.lapel, 2.6, ' opacity=".7"'),
    '<g class="fox-head">',
    fill('M26 122C44 116 62 108 76 92 84 82 88 74 92 66 94 44 98 26 108 10 122 24 130 44 130 66 141 78 147 94 146 112 143 134 124 145 104 143 84 142 60 138 42 132 34 130 26 128 26 122Z', FUR),
    fill('M26 122C44 120 64 116 82 112 98 110 112 116 120 128 124 134 122 140 118 142 114 144 108 143 104 143 84 142 60 138 42 132 34 130 26 128 26 122Z', CREAM),
    fill('M108 24C116 34 120 46 120 60 112 60 106 62 101 66 102 50 104 36 108 24Z', DARK),
    fill('M24 122C25 117 31 115 36 117 38 121 35 126 30 127 26 127 23 125 24 122Z', DARK),
    eyes(
      fill('M77 101C82 94 91 93 98 97 93 104 84 106 77 101Z', DARK) + line('M96 97.5C99 96.5 101.5 94.5 103 92M94 96C96.5 94.5 98 92.5 99 90', DARK, 1.8),
      line('M77 99C83 104 91 104 97 98M95 100.5C97.5 101.5 100 101.5 102 100.5', DARK, 2.8),
    ),
    line('M70 134C54 138 38 146 26 158', DARK, 4.6),
    line('M38 148L33 152', GOLD, 6.4, ' stroke-linecap="butt"'),
    fill('M6 146C14 144 24 146 30 151 32 160 30 172 22 176 12 178 4 172 4 162 4 156 5 150 6 146Z', BRIAR),
    fill('M4.5 146C12 142 25 144 31 150 25 153 12 152 4.5 146Z', EMBERS),
    smoke(['M16 140C8 128 24 120 16 108 9 97 22 90 17 78', 'M18 140C26 129 10 121 18 110 25 100 12 92 19 80', 'M14 140C6 131 21 123 14 112 8 102 20 95 14 84'], c, 3.4),
    '</g>',
    fill('M212 206C226 232 220 262 188 270 150 278 96 276 58 262 48 258 40 252 34 244 48 244 62 240 76 236 104 228 136 226 160 236 184 244 204 232 212 206Z', SHADE),
    fill('M34 244C48 244 62 240 76 236 82 234 88 233 94 232 90 238 96 242 90 248 96 252 90 258 94 263 96 266 92 269 88 269 78 268 68 266 58 262 48 258 40 252 34 244Z', CREAM),
  ].join(''), `fox-figure ${className}`);
}

function bust(c: FoxColours, hat: boolean, detail = true): string {
  return [
    fill('M92 172C66 184 44 206 34 290H226C216 206 194 184 168 172Z', c.coat),
    fill('M97 172C104 164 111 160 117 160L130 178 143 160C149 160 156 164 163 172L130 252Z', SHIRT),
    mirrored(fill('M100 166C84 178 78 190 80 204L96 208 90 216 130 282V252L108 176Z', c.lapel)),
    fill('M106 174C114 187 122 192 130 192 138 192 146 187 154 174 158 184 154 196 146 202 142 216 136 228 130 236 124 228 118 216 114 202 106 196 102 184 106 174Z', SILK),
    line('M122 198C124 208 127 216 130 222 133 216 136 208 138 198', GOLD, 2.4),
    `<circle cx="130" cy="203" r="5" fill="${GOLD}"/>`,
    mirrored(fill('M66 92C54 66 50 40 54 12 76 20 96 38 108 62Z', FUR) + fill('M69 76C63 58 60 44 61 28 74 36 86 48 94 62Z', DARK)),
    fill('M130 52C166 52 196 70 206 104 188 110 176 122 164 138 152 154 142 166 130 172 118 166 108 154 96 138 84 122 72 110 54 104 64 70 94 52 130 52Z', FUR),
    mirrored(fill('M54 104C80 104 102 112 114 130 122 144 126 158 130 172 118 166 108 154 96 138 84 122 72 110 54 104Z', CREAM)),
    hat
      ? `<g transform="rotate(6 130 60)">${fill('M99 62C99 34 96 6 93 -20 105 -27 155 -27 167 -20 164 6 161 34 161 62Z', FELT)}${fill('M98 36C112 42 148 42 162 36L161 62H99Z', c.coat)}${fill('M71 49C73 43 81 45 89 50 101 56 115 58 130 58 145 58 159 56 171 50 179 45 187 43 189 49 190 60 176 68 158 71 140 74 120 74 102 71 84 68 70 60 71 49Z', FELT)}</g>`
      : '',
    mirrored(eyes(
      fill('M82 99C88 89 102 89 108 100 100 107 90 107 82 99Z', DARK) + (detail ? line('M84 97C80.5 96.5 78 94.5 76.5 92M88 93.5C85.5 92 84 90 83 87.5', DARK, 2.1) : ''),
      line('M84 98C90 104 99 104 105 99M84 98C81.5 98.5 79.5 98 78 97', DARK, 3),
    )),
    fill('M120 160C124 156 136 156 140 160 140 167 135 172 130 174 125 172 120 167 120 160Z', DARK),
    line('M134 178C152 186 170 190 186 188', DARK, 5.4),
    line('M166 188.6L173 189.4', GOLD, 7.6, ' stroke-linecap="butt"'),
    fill('M178 164C188 161 202 162 210 166 212 180 208 194 196 196 184 196 177 184 178 164Z', BRIAR),
    fill('M178 164C188 160 202 161 210 166 202 170 188 170 178 164Z', EMBERS),
    detail ? smoke(['M198 158C193 146 214 141 211 127 208 114 222 107 217 91', 'M196 158C206 147 203 138 212 127 221 116 209 106 216 93', 'M201 158C197 149 217 141 213 130 210 119 224 111 220 97'], c, 4) : '',
  ].join('');
}

/** Head and shoulders, looking at you. */
export const foxBust = (className = '', c: FoxColours = FROM_THEME): string => svg('30 6 204 230', bust(c, false), `fox-bust ${className}`);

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
  const scale = (side / 824) * 3.02;
  const id = `p${size}${plate ? 'm' : 'x'}`;
  const box = tag * 0.42;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">
<style>.fox-asleep{display:none}.fox-smoke path+path{display:none}</style>
<defs><clipPath id="${id}"><rect x="${at}" y="${at}" width="${side}" height="${side}" rx="${round}"/></clipPath>
<filter id="${id}s" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dx="0" dy="11" stdDeviation="13" flood-color="#000" flood-opacity=".3"/></filter></defs>
<rect x="${at}" y="${at}" width="${side}" height="${side}" rx="${round}" fill="${paint.paper}"${plate ? ` filter="url(#${id}s)"` : ''}/>
<g clip-path="url(#${id})">
<rect x="${at}" y="${at}" width="${side}" height="${side}" fill="${paint.paper}"/>
<rect x="${at}" y="${top}" width="${strip}" height="${side}" fill="${paint.bar}"/>
<rect x="${at}" y="${top + side * 0.2}" width="${strip - edge}" height="${side * 0.27}" fill="${paint.paper}"/>
<rect x="${at}" y="${at}" width="${side}" height="${tag}" fill="${paint.tag}"/>
<path d="M${at} ${top}H${at + side}M${left} ${top}V${at + side}" stroke="${paint.bar}" stroke-width="${edge}"/>
<rect x="${left + side * 0.02}" y="${at + (tag - box) / 2}" width="${box}" height="${box}" fill="${paint.bar}"/>
<clipPath id="${id}b"><path d="M${left + edge / 2} ${at}H${at + side}V${at + side}H${left + edge / 2}Z"/></clipPath>
<g clip-path="url(#${id}b)"><g transform="translate(${left + (side - strip) / 2} ${at + side * 0.075}) scale(${scale}) translate(-130 26)">${bust(DAYLIGHT, true, !small)}</g></g>
</g></svg>`;
}

/** One line of text can be a fox too. */
export const FOX_IN_TEXT = '-^^,--,~';
