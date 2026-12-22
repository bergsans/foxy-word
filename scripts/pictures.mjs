// Takes the pictures in docs/ anew, so that the README shows the program as it is. Run it when
// something that can be seen has changed: npm run pictures, or npm run pictures start fox
// Needs Chrome, and LaTeX for one of them. On a computer without a screen: xvfb-run npm run pictures
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { _electron, chromium } from 'playwright';
import { createServer } from 'vite';

const CHAPTER = 'The novel/Chapters/01-the-key.md';
const TEXT = `# The fox and the key
Someone had stolen the Esc key. Again. There was a small dark hole in the top left corner, and out of the hole came a faint smell of pipe tobacco.
"It was not me," said the fox, before anybody had asked. He sat on the window sill with his tail around his paws and a hat that was one size too small.
## What the fox knew
- that you can always take it back
that Caps Lock never made anybody happy

The clock struck four -- and the rain had started again...`;

/** Most of them are of the page in a browser, where a pretended computer has the right files on it. */
const scenes = {
  start: { address: { rc: 'theme=acme' } },
  ...Object.fromEntries(['acme', 'ember', 'slate'].map((theme) => [theme, { size: [1180, 760, 1180], address: { empty: '', rc: `theme=${theme}` }, act: write }])),
  normal: {
    address: { empty: '', rc: 'theme=acme' },
    async act(page) {
      await write(page);
      await keys(page, 'Escape', 'g', 'g', '3', 'j');
      await page.mouse.move(700, 300);
      await page.mouse.move(720, 310);
    },
  },
  working: {
    address: { open: 'The novel/Chapters/03-the-hat.docx', rc: 'theme=acme' },
    async act(page) {
      await keys(page, 'Space', 'e', 500, 'Escape', 200, '/', ...'So he', 'Enter', 200, ':', ...'noh', 'Enter', ...'vis');
    },
  },
  fox: {
    address: { open: CHAPTER, fox: 'awake', rc: 'theme=acme' },
    async act(page) {
      await keys(page, 'F1', 200, ...'how do I delete three sentences', 'Enter', 1500);
    },
  },
  /** A PDF that has been opened, changed and saved. This one is the program itself. */
  pdf: {
    async whole() {
      const home = await mkdtemp(join(tmpdir(), 'foxy-'));
      await mkdir(join(home, 'config'));
      await writeFile(join(home, 'config', 'foxyrc'), 'set nofullscreen\nset theme=acme\nset language=en\n');
      await copyFile('test/fixtures/article.pdf', join(home, 'the-fox-and-the-key.pdf'));
      const app = await _electron.launch({
        args: ['--no-sandbox', `--force-device-scale-factor=${1800 / 1440}`, '.', join(home, 'the-fox-and-the-key.pdf')],
        env: { ...process.env, FOXY_DATA: join(home, 'data'), FOXY_CONFIG: join(home, 'config'), FOXY_MODELS: join(home, 'models') },
      });
      try {
        const page = await app.firstWindow();
        await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 900));
        await page.waitForSelector('body.is-ready');
        const says = (words) => page.waitForFunction((text) => document.querySelector('.bar-message').textContent.includes(text), words, { timeout: 90_000 });
        await says('are LaTeX now');
        await keys(page, ':', ...'w the-fox-and-the-key.tex', 'Enter');
        await says('is ready');
        if (await page.locator('.pdf-about').textContent()) return void console.log('pdf    skipped, since there is no LaTeX here');
        await keys(page, '/', ...'This is what', 'Enter', 200, ':', ...'noh', 'Enter', 'z', 'z', 2000);
        return await page.screenshot();
      } finally {
        await app.evaluate(({ app }) => app.exit()).catch(() => {});
        await rm(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); // It may still be on its way out.
      }
    },
  },
};

async function keys(page, ...list) {
  for (const key of list) {
    if (typeof key === 'number') await page.waitForTimeout(key);
    else await page.keyboard.press(key === ' ' ? 'Space' : key, { delay: 15 });
  }
}
async function write(page) {
  await keys(page, 'd', 200, 'i');
  for (const [i, line] of TEXT.split('\n').entries()) {
    if (i) await page.keyboard.press('Enter');
    await page.keyboard.type(line, { delay: 2 });
  }
}

const wanted = process.argv.slice(2);
const names = Object.keys(scenes).filter((name) => !wanted.length || wanted.includes(name));
if (names.includes('pdf')) execFileSync(process.execPath, ['scripts/build.mjs'], { stdio: 'inherit' });
const server = await createServer({ logLevel: 'error', server: { port: 5175 } });
await server.listen();
const browser = await chromium.launch({ channel: process.env.CHROME ? undefined : 'chrome', executablePath: process.env.CHROME, args: ['--no-sandbox'] });
const desk = await browser.newPage();
await mkdir('docs', { recursive: true });
for (const name of names) {
  const { size: [width, height, pixels] = [1360, 850, 1800], address, act, whole } = scenes[name];
  let png = await whole?.();
  if (!whole) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: pixels / width });
    await page.goto(`http://localhost:5175/?${new URLSearchParams({ lang: 'en', ...address })}`);
    await page.waitForSelector('body.is-ready');
    await page.waitForTimeout(700);
    await act?.(page);
    await page.waitForTimeout(700);
    png = await page.screenshot();
    await page.close();
  }
  if (!png) continue;
  const small = await fewer(png);
  await writeFile(`docs/${name}.png`, small);
  console.log(`${name.padEnd(8)} ${Math.round(small.length / 1024)} KB`);
}
await browser.close();
await server.close();

/** The same picture with 256 colours, which is a third of the size and looks the same. */
async function fewer(png) {
  const { width, height, palette, pixels } = await desk.evaluate(async (data) => {
    const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const { width, height } = picture;
    const pen = new OffscreenCanvas(width, height).getContext('2d');
    pen.drawImage(picture, 0, 0);
    const rgba = new Uint32Array(pen.getImageData(0, 0, width, height).data.buffer);
    const counts = new Map();
    for (const colour of rgba) counts.set(colour, (counts.get(colour) ?? 0) + 1);
    const all = [...counts].sort((a, b) => b[1] - a[1]).map(([colour, count]) => ({ colour, count, rgb: [colour & 255, (colour >> 8) & 255, (colour >> 16) & 255] }));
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
    for (let room = 600; palette.length < 256 && room > 4; room /= 2) {
      for (const { rgb } of all) if (palette.length < 256 && (!palette.length || nearest(rgb, palette)[1] > room)) palette.push(rgb);
    }
    const common = palette.slice(0, 8);
    for (let turn = 0; turn < 4; turn++) {
      const sums = palette.map(() => [0, 0, 0, 0]);
      for (const { rgb, count } of all) {
        const sum = sums[nearest(rgb, palette)[0]];
        rgb.forEach((value, i) => (sum[i] += value * count));
        sum[3] += count;
      }
      // Large areas keep exactly the colour that they have.
      palette = palette.map((rgb, i) => (i < common.length || !sums[i][3] ? rgb : sums[i].slice(0, 3).map((sum) => Math.round(sum / sums[i][3]))));
    }
    const index = new Map(all.map(({ colour, rgb }) => [colour, nearest(rgb, palette)[0]]));
    const pixels = new Uint8Array(rgba.length);
    rgba.forEach((colour, i) => (pixels[i] = index.get(colour)));
    let text = '';
    for (let i = 0; i < pixels.length; i += 32768) text += String.fromCharCode(...pixels.subarray(i, i + 32768));
    return { width, height, palette, pixels: btoa(text) };
  }, Buffer.from(png).toString('base64'));
  const rows = Buffer.from(pixels, 'base64');
  const lines = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) rows.copy(lines, y * (width + 1) + 1, y * width, (y + 1) * width);
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    length.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 3, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), chunk('PLTE', Buffer.from(palette.flat())), chunk('IDAT', deflateSync(lines, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
