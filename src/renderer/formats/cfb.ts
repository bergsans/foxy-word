// The container that Word used until 2007: a small file system inside a file, with sectors and
// allocation tables. Only what lies at the top is read. Further down are other documents that
// were put inside this one.

const END = 0xfffffffa; // This and above are not sectors.
const START = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

export const isCompound = (file: Uint8Array): boolean => START.every((byte, i) => file[i] === byte);

export function readCompound(file: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const size = 1 << view.getUint16(30, true);
  const small = 1 << view.getUint16(32, true);
  const cutoff = view.getUint32(56, true);
  const perSector = size / 4;
  const at = (sector: number) => (sector + 1) * size;
  const inside = (sector: number) => sector < END && at(sector) < file.length;
  const numbers = (sector: number): number[] => Array.from({ length: perSector }, (_, i) => (at(sector) + i * 4 + 4 <= file.length ? view.getUint32(at(sector) + i * 4, true) : 0xffffffff));

  // Where the allocation table itself is: 109 places in the header, and then a chain of sectors.
  const tables: number[] = [];
  for (let i = 0; i < 109; i++) tables.push(view.getUint32(76 + i * 4, true));
  for (let next = view.getUint32(68, true), left = view.getUint32(72, true); left > 0 && inside(next); left--) {
    const more = numbers(next);
    next = more.pop()!;
    tables.push(...more);
  }
  const fat = tables.filter(inside).flatMap(numbers);

  const chain = (first: number, table: number[]): number[] => {
    const out: number[] = [];
    const seen = new Set<number>();
    for (let sector = first; sector < END && sector < table.length && !seen.has(sector); sector = table[sector]) {
      seen.add(sector);
      out.push(sector);
    }
    return out;
  };
  const collect = (from: Uint8Array, places: number[], width: number, length: number): Uint8Array => {
    const out = new Uint8Array(Math.min(length, places.length * width));
    places.forEach((place, i) => i * width < out.length && out.set(from.subarray(place, Math.min(place + width, place + out.length - i * width)), i * width));
    return out;
  };
  const read = (first: number, length = Infinity) => collect(file, chain(first, fat).map(at), size, length);

  const folder = read(view.getUint32(48, true));
  const entries = new DataView(folder.buffer);
  const entry = (n: number) => {
    const from = n * 128;
    const letters = Math.max(0, entries.getUint16(from + 64, true) / 2 - 1);
    return {
      name: new TextDecoder('utf-16le').decode(folder.subarray(from, from + letters * 2)), kind: folder[from + 66],
      left: entries.getUint32(from + 68, true), right: entries.getUint32(from + 72, true), child: entries.getUint32(from + 76, true),
      first: entries.getUint32(from + 116, true), length: entries.getUint32(from + 120, true),
    };
  };
  const root = entry(0);
  const smallFat = chain(view.getUint32(60, true), fat).flatMap(numbers);
  const smallStream = read(root.first, root.length);

  const out = new Map<string, Uint8Array>();
  const waiting = [root.child];
  const seen = new Set<number>();
  while (waiting.length) {
    const n = waiting.pop()!;
    if (n >= folder.length / 128 || seen.has(n)) continue;
    seen.add(n);
    const { name, kind, left, right, first, length } = entry(n);
    waiting.push(left, right);
    if (kind !== 2) continue;
    out.set(name, length < cutoff ? collect(smallStream, chain(first, smallFat).map((s) => s * small), small, length) : read(first, length));
  }
  return out;
}
