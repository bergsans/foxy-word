// Makes the graph that src/shared/spelling/graph.ts reads: the smallest one in which every word
// is a way from the root, and what the word is stands on its last letter.
import { writeFile } from 'node:fs/promises';

/** `words`: [word, what it is] in the order of their characters. */
export function graphOf(words) {
  const letters = [...new Set(words.flatMap(([word]) => [...word]))].sort();
  if (letters.length > 254) throw new Error(`${letters.length} different letters are too many.`);
  const codes = new Map(letters.map((letter, code) => [letter, code]));
  const known = new Map();
  const node = () => ({ edges: [], id: 0 });
  const way = [node()];
  /** What no later word can change is replaced by a node that is the same, if there is one. */
  const settle = (length) => {
    for (let i = way.length - 1; i > length; i--) {
      const edge = way[i - 1].edges.at(-1);
      const key = way[i].edges.map(({ code, end, to }) => `${code},${end},${to.id}`).join(';');
      if (known.has(key)) edge.to = known.get(key);
      else {
        way[i].id = known.size + 1;
        known.set(key, way[i]);
      }
    }
    way.length = length + 1;
  };
  let last = '';
  for (const [word, end] of words) {
    let same = 0;
    while (same < word.length && word[same] === last[same]) same++;
    settle(same);
    for (const letter of word.slice(same)) {
      const to = node();
      way.at(-1).edges.push({ code: codes.get(letter), end: 0, to });
      way.push(to);
    }
    way.at(-2).edges.at(-1).end = end;
    last = word;
  }
  settle(0);

  const order = [way[0]];
  const place = new Map([[way[0], 0]]);
  let size = way[0].edges.length;
  for (const { edges } of order) for (const { to } of edges) {
    if (!to.edges.length || place.has(to)) continue;
    place.set(to, size);
    size += to.edges.length;
    order.push(to);
  }
  const edges = new Uint32Array(size);
  const ends = new Uint8Array(size);
  let at = 0;
  for (const { edges: from } of order) for (const [i, { code, end, to }] of from.entries()) {
    edges[at] = ((place.get(to) ?? 0) << 9) | (i === from.length - 1 ? 256 : 0) | code;
    ends[at++] = end;
  }
  return { letters: letters.join(''), edges, ends };
}

/** One line about what it is, and then the numbers. Computers read them four bytes at a time. */
export async function writeGraph(file, { letters, edges, ends }, about) {
  let head = JSON.stringify({ about, letters, edges: edges.length });
  while ((Buffer.byteLength(head) + 1) % 4) head += ' ';
  const bytes = Buffer.concat([Buffer.from(`${head}\n`), Buffer.from(edges.buffer), Buffer.from(ends.buffer)]);
  await writeFile(file, bytes);
  return bytes;
}
