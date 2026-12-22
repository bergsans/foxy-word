// The fox: a sitting figure made of triangles. His face is the nib of a pen, with
// the slit down his nose and the tip in ink, and his tail is a brush that draws the
// line at the bottom of the window. The same points make the app icon.

type Point = [x: number, y: number];
const MIDDLE = 356;
const points: Record<string, Point> = {};
const pair = (name: string, x: number, y: number) => {
  points[`${name}L`] = [MIDDLE - x, y];
  points[`${name}R`] = [MIDDLE + x, y];
};
const point = (name: string, x: number, y: number) => (points[name] = [MIDDLE + x, y]);

// Head
pair('tip', 68, 8); pair('ear', 82, 98); pair('crown', 27, 64); pair('root', 55, 80); point('top', 0, 58);
pair('cheek', 106, 140);
pair('outer', 63, 117); pair('lid', 44, 104); pair('under', 41, 127); pair('inner', 24, 124);
point('hole', 0, 140); pair('muzzle', 30, 160); pair('jaw', 56, 174); pair('nose', 13, 210); point('nib', 0, 236);
// Chest and front legs
pair('shoulder', 72, 284); pair('bib', 36, 246); point('collar', 0, 270); point('chest', 0, 334);
pair('elbow', 54, 404); point('belly', 0, 420); pair('paw', 50, 560); pair('toe', 9, 560); pair('wrist', 28, 486);
// Haunch
point('back', 114, 372); point('hip', 142, 464); point('heel', 134, 560); point('foot', 62, 560); point('knee', 80, 476); point('shin', 96, 524);
point('flank', -108, 376); point('rump', -130, 452);
// Tail
point('t1', -176, 398); point('t2', -240, 414); point('t3', -296, 470); point('t4', -330, 520); point('brush', -376, 560);
point('g1', -268, 560); point('g2', -176, 560); point('g3', -84, 560); point('m1', -166, 484); point('m2', -226, 498); point('m3', -282, 520);

/** `a-b-c` is a run of lines. A name ending in * is drawn on both sides of the face. */
const HEAD = `tip*-ear*-cheek*-jaw*-nose*-nib tip*-crown*-top noseL-noseR
 tip*-root*-ear* root*-crown* top-inner* crown*-inner* crown*-lid*-root*-outer*-ear* cheek*-outer*
 outer*-lid*-inner*-under*-outer* cheek*-under*-muzzle*-cheek* inner*-muzzle* inner*-hole-muzzle* muzzle*-jaw* muzzle*-nose* hole-nib`;
const BODY = `jaw*-shoulder*-bib*-jaw* bib*-collar-chest-bib* shoulder*-chest-elbow*-shoulder* chest-belly-elbow*
 elbow*-paw*-toe*-belly elbow*-wrist*-paw* toe*-wrist*-belly
 shoulderR-back-hip-heel-foot-knee-back-elbowR-knee-hip-shin-heel knee-shin-foot
 shoulderL-flank-elbowL-rump-flank-t1-t2-t3-t4-brush-g1-g2-g3-elbowL rump-g3-m1-rump-t1-m1-t2-m2-t3-m3-t4 m1-m2-m3-brush m3-g1-m2-g2-m1`;

function lines(source: string): string {
  const seen = new Set<string>();
  const out: string[] = [];
  const draw = (a: string, b: string) => {
    if (!points[a] || !points[b]) throw new Error(`No such point: ${a} ${b}`);
    const key = [a, b].sort().join();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(`M${points[a].join(' ')}L${points[b].join(' ')}`);
  };
  for (const run of source.trim().split(/\s+/)) {
    for (const side of run.includes('*') ? ['L', 'R'] : ['']) {
      const names = run.split('-').map((name) => name.replace('*', side));
      names.slice(1).forEach((name, i) => draw(names[i], name));
    }
  }
  return out.join('');
}
const shape = (names: string): string => `M${names.split(' ').map((name) => points[name].join(' ')).join('L')}Z`;

const HEAD_LINES = lines(HEAD);
const ALL_LINES = lines(`${HEAD} ${BODY}`);
const EYES = shape('outerL lidL innerL underL') + shape('outerR lidR innerR underR');
const NIB = shape('noseL noseR nib');
const HEAD_SHAPE = shape('tipL earL cheekL jawL noseL nib noseR jawR cheekR earR tipR crownR top crownL');
const FIGURE_SHAPE = shape(
  'tipL earL cheekL jawL shoulderL flank t1 t2 t3 t4 brush g3 pawL toeL belly toeR pawR foot heel hip back shoulderR jawR cheekR earR tipR crownR top crownL',
);

const svg = (viewBox: string, body: string, className: string) =>
  `<svg class="fox ${className}" viewBox="${viewBox}" aria-hidden="true" focusable="false">${body}</svg>`;

/** Lines, and on top of them the sparks that run along every thread while he thinks. */
const threads = (d: string) => `<path class="fox-lines" d="${d}"/><path class="fox-sparks" d="${d}"/>`;
const face = `<path class="fox-eyes" d="${EYES}"/><path class="fox-nib" d="${NIB}"/>`;

/** The whole fox. Everything inside his outline can be clicked. */
export const foxFigure = (className = ''): string =>
  svg('-24 0 526 564', `<path class="fox-shape" d="${FIGURE_SHAPE}"/>${threads(ALL_LINES)}${face}`, `fox-figure ${className}`);

export const foxHead = (className = ''): string =>
  svg('240 0 232 244', `<path class="fox-shape" d="${HEAD_SHAPE}"/>${threads(HEAD_LINES)}${face}`, `fox-head ${className}`);

/** One line of text can be a fox too. */
export const FOX_IN_TEXT = '-^^,--,~';

/** The app icon: the fox in an Acme window, with its scroll bar on the left. */
export function foxIcon(size: number, plate = true): string {
  const small = size <= 48;
  const bold = small ? 11 : size <= 96 ? 8 : 6.4;
  const drawn = small
    ? lines('tip*-ear*-cheek*-jaw*-nose*-nib tip*-crown*-top hole-nib inner*-hole')
    : lines(`tip*-ear*-cheek*-jaw*-nose*-nib tip*-crown*-top tip*-root*-ear* root*-crown* crown*-lid* cheek*-outer*
        cheek*-muzzle*-nose* inner*-hole-muzzle* top-inner* hole-nib`);
  const [paper, bar, ink, fox] = ['#fffde2', '#a39a4a', '#33291a', '#c9562a'];
  // macOS wants air around the plate; other systems want it to fill the square.
  const box = plate ? { at: 100, side: 824, round: 186 } : { at: 24, side: 976, round: 120 };
  const { at, side, round } = box;
  const strip = side * 0.155;
  const scale = (side / 824) * 2.72;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">
<defs><clipPath id="plate"><rect x="${at}" y="${at}" width="${side}" height="${side}" rx="${round}"/></clipPath></defs>
<g clip-path="url(#plate)"><rect x="${at}" y="${at}" width="${side}" height="${side}" fill="${paper}"/>
<rect x="${at}" y="${at}" width="${strip}" height="${side}" fill="${bar}"/><rect x="${at}" y="${at + side * 0.3}" width="${strip - 8}" height="${side * 0.3}" fill="${paper}"/></g>
<g transform="translate(${at + strip + (side - strip) / 2} ${at + side / 2}) scale(${scale}) translate(${-MIDDLE} -122)" stroke-linejoin="round" stroke-linecap="round">
<path d="${EYES}" fill="${ink}" stroke="${ink}" stroke-width="${small ? 5 : 1}"/><path d="${drawn}" fill="none" stroke="${ink}" stroke-width="${bold}"/>
<path d="${NIB}" fill="${fox}" stroke="${fox}" stroke-width="${bold}"/></g></svg>`;
}
