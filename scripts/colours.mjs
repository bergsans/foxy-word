// A picture of the window has a few thousand colours, most of them on the edges of letters. With
// 255 it takes a third of the room, and looks the same. This runs in a browser, where the pixels are.

/** @param {Uint32Array} pixels as they lie in ImageData @param {number} most */
export function fewer(pixels, most) {
  const counts = new Map();
  for (const colour of pixels) if (colour) counts.set(colour, (counts.get(colour) ?? 0) + 1); // 0 is nothing at all.
  const all = [...counts].sort((a, b) => b[1] - a[1]).map(([colour, count]) => ({ colour, count, rgb: [colour & 255, (colour >> 8) & 255, (colour >> 16) & 255] }));
  if (all.length <= most) return { palette: all.map(({ rgb }) => rgb), index: new Map(all.map(({ colour }, i) => [colour, i])) };
  const apart = (a, b) => (a[0] - b[0]) ** 2 * 2 + (a[1] - b[1]) ** 2 * 4 + (a[2] - b[2]) ** 2;
  const nearest = (rgb, among) => {
    let [best, least] = [0, Infinity];
    for (let i = 0; i < among.length; i++) {
      const far = apart(rgb, among[i]);
      if (far < least) [best, least] = [i, far];
    }
    return [best, least];
  };
  // The most common ones that differ from each other, and then the middle of what is near each of them.
  let palette = [];
  for (let room = 600; palette.length < most && room > 4; room /= 2) {
    for (const { rgb } of all) if (palette.length < most && (!palette.length || nearest(rgb, palette)[1] > room)) palette.push(rgb);
  }
  for (let turn = 0; turn < 4; turn++) {
    const sums = palette.map(() => [0, 0, 0, 0]);
    for (const { rgb, count } of all) {
      const sum = sums[nearest(rgb, palette)[0]];
      rgb.forEach((value, i) => (sum[i] += value * count));
      sum[3] += count;
    }
    // Large areas keep exactly the colour that they have.
    palette = palette.map((rgb, i) => (i < 8 || !sums[i][3] ? rgb : sums[i].slice(0, 3).map((sum) => Math.round(sum / sums[i][3]))));
  }
  return { palette, index: new Map(all.map(({ colour, rgb }) => [colour, nearest(rgb, palette)[0]])) };
}

/** For sending many numbers from the browser. */
export function packed(bytes) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(text);
}
