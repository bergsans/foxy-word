// A pen with a flexible nib: turns a centre line and a list of widths into the outline
// of an ink stroke, which swells and tapers. The fox is drawn with it, so his source is
// the lines themselves and can be redrawn by hand.

type Point = [x: number, y: number];
type Segment = [number, number, number, number, number, number, number, number];

/** Reads the absolute M, L and C commands of an SVG path. */
function segments(path: string): Segment[] {
  const parts = path.match(/[MLC]|-?\d*\.?\d+/g) ?? [];
  const out: Segment[] = [];
  let [command, x, y, i] = ['', 0, 0, 0];
  const next = () => Number(parts[i++]);
  while (i < parts.length) {
    if (/[MLC]/.test(parts[i])) command = parts[i++];
    if (command === 'C') {
      const curve: Segment = [x, y, next(), next(), next(), next(), next(), next()];
      out.push(curve);
      [x, y] = [curve[6], curve[7]];
      continue;
    }
    const [a, b] = [next(), next()];
    if (command === 'L') out.push([x, y, x + (a - x) / 3, y + (b - y) / 3, a - (a - x) / 3, b - (b - y) / 3, a, b]);
    [x, y] = [a, b];
    command = 'L';
  }
  return out;
}

const on = (s: Segment, t: number): Point => {
  const u = 1 - t;
  const mix = (a: number, b: number, c: number, d: number) => u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
  return [mix(s[0], s[2], s[4], s[6]), mix(s[1], s[3], s[5], s[7])];
};

/** Points along the path with the same distance between them. */
function walk(path: string): { points: Point[]; length: number } {
  const all = segments(path);
  const dense: Point[] = all.flatMap((s) => Array.from({ length: 24 }, (_, i) => on(s, i / 24)));
  dense.push(on(all[all.length - 1], 1));
  const far = [0];
  for (let i = 1; i < dense.length; i++) far.push(far[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
  const length = far[far.length - 1];
  const steps = Math.max(6, Math.round(length));
  let j = 0;
  const points = Array.from({ length: steps + 1 }, (_, i): Point => {
    const want = (length * i) / steps;
    while (j < far.length - 2 && far[j + 1] < want) j++;
    const f = (want - far[j]) / (far[j + 1] - far[j] || 1);
    return [dense[j][0] + (dense[j + 1][0] - dense[j][0]) * f, dense[j][1] + (dense[j + 1][1] - dense[j][1]) * f];
  });
  return { points, length };
}

/** The width at a point of the way, eased between the widths in the list. */
function widthAt(widths: readonly number[], t: number): number {
  if (widths.length === 1) return widths[0];
  const at = t * (widths.length - 1);
  const i = Math.min(widths.length - 2, Math.floor(at));
  const f = at - i;
  return widths[i] + (widths[i + 1] - widths[i]) * f * f * (3 - 2 * f);
}

const short = (value: number): string => String(Math.round(value * 10) / 10);
const pair = ([x, y]: Point): string => `${short(x)} ${short(y)}`;
const curve = (p: Point[]): string =>
  p.slice(1).map((to, i) => {
    const [before, from, after] = [p[i - 1] ?? p[i], p[i], p[i + 2] ?? to];
    return `C${pair([from[0] + (to[0] - before[0]) / 6, from[1] + (to[1] - before[1]) / 6])} ${pair([to[0] - (after[0] - from[0]) / 6, to[1] - (after[1] - from[1]) / 6])} ${pair(to)}`;
  }).join('');

/** The outline of one stroke. `every` is how far apart its corners are, for small and curly strokes. */
export function pen(path: string, widths: readonly number[], every = 9): string {
  const { points, length } = walk(path);
  const count = Math.max(4, Math.round(length / every));
  const [left, right]: [Point[], Point[]] = [[], []];
  for (let i = 0; i <= count; i++) {
    const k = Math.round((i / count) * (points.length - 1));
    const [a, b] = [points[Math.max(0, k - 2)], points[Math.min(points.length - 1, k + 2)]];
    const size = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const half = widthAt(widths, i / count) / 2;
    const [nx, ny] = [(-(b[1] - a[1]) / size) * half, ((b[0] - a[0]) / size) * half];
    left.push([points[k][0] + nx, points[k][1] + ny]);
    right.unshift([points[k][0] - nx, points[k][1] - ny]);
  }
  /** Wide ends are round, narrow ones are pointed. */
  const end = (width: number, to: Point) => (width > 2.4 ? `A${short(width / 2)} ${short(width / 2)} 0 0 0 ${pair(to)}` : `L${pair(to)}`);
  return `M${pair(left[0])}${curve(left)}${end(widthAt(widths, 1), right[0])}${curve(right)}${end(widthAt(widths, 0), left[0])}Z`;
}
