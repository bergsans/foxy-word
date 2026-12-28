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
import { fewer, packed } from './colours.mjs';

const CHAPTER = 'The novel/Chapters/01-the-key.md';
const TEXT = `# The fox and the key
Someone had stolen the Esc key. Again. There was a small dark hole in the top left corner, and out of the hole came a faint smell of pipe tobacco.
"It was not me," said the fox, before anybody had asked. He sat on the window sill with his tail around his paws and a hat that was one size too small.
## What the fox knew
- that you can always take it back
that Caps Lock never made anybody happy

The clock struck four -- and the rain had started again...`;

const LETTER = [
  '# A letter from Gothenburg',
  'The fox recieved it on a Tuesday. It was about fika, smörgåsbord and other things that ought to be lagom, and somebody had put a drop of coffee on the stamp.',
  'He read it twice. Then he looked at the color of the sky, lit his pipe, and wrote back that he was definately comming.',
];

const HAT = [
  '# What became of the hat',
  'The fox wore it to the harbour every evening, and nobody have asked him about it since. The ticket in the lining were for a train that had stopped running.',
  'It was the squirrel who wanted it back. "A hat like that belong to somebody," he wrote, and enclosed three nuts.',
];

/** Most of them are of the page in a browser, where a pretended computer has the right files on it. */
const scenes = {
  start: { address: { rc: 'theme=acme' } },
  ...Object.fromEntries(['acme', 'ember', 'slate'].map((theme) => [theme, { size: [1180, 760, 1180], address: { empty: '', rc: `theme=${theme}` }, act: write }])),
  working: {
    address: { open: 'The novel/Chapters/03-the-hat.docx', rc: 'theme=acme' },
    async act(page) {
      await keys(page, 'Space', 'e', 500, 'Escape', 200, '/', ...'So he', 'Enter', 200, ':', ...'noh', 'Enter', ...'vis');
    },
  },
  beside: {
    address: { open: 'The novel/Chapters/03-the-hat.docx', rc: 'theme=acme' },
    async act(page) {
      await keys(page, ':', ...'vs ../In Swedish/03-hatten.docx', 'Enter', 400, '4', 'j', 'Control+w', 'h', '4', 'j');
    },
  },
  note: {
    size: [1180, 620, 1180],
    address: { open: 'The novel/Chapters/03-the-hat.docx', rc: 'theme=acme' },
    async act(page) {
      await keys(page, '/', ...'the last one', 'Enter', '$', ':', ...'noh', 'Enter', 'Space', 'N', 300);
      await page.keyboard.type('There were eleven more in the window.', { delay: 2 });
      await keys(page, 'Escape');
    },
  },
  picture: {
    size: [1180, 700, 1180],
    address: { open: 'The novel/Chapters/03-the-hat.docx', rc: 'theme=acme' },
    async act(page) {
      await keys(page, 'Space', 'a', 'c', 'j', ':', ...'picture ../the-hat.svg', 'Enter', 600, ':', ...'picture 42%', 'Enter', 'Space', 'a', 'c', 'o', ...'Lot 41. A hat, hardly used.', 'Escape', 'Space', 'i', 'i', 'p', 'k', 200, 'Escape');
    },
  },
  spelling: {
    size: [1180, 620, 1180],
    address: { empty: '', rc: 'theme=acme' },
    async act(page) {
      await keys(page, 'd', 200, 'i');
      for (const [i, line] of LETTER.entries()) {
        if (i) await page.keyboard.press('Enter');
        await page.keyboard.type(line, { delay: 2 });
      }
      await keys(page, 'Escape', 'g', 'g', '[', 's', 'z', '=', 300);
    },
  },
  grammar: {
    size: [1180, 620, 1180],
    address: { empty: '', fox: 'awake', rc: 'theme=acme' },
    async act(page) {
      await keys(page, 'd', 200, 'i');
      for (const [i, line] of HAT.entries()) {
        if (i) await page.keyboard.press('Enter');
        await page.keyboard.type(line, { delay: 2 });
      }
      await keys(page, 'Escape', 'g', 'g', 'Space', 'g', 500, 'y', 400);
    },
  },
  tabs: {
    size: [1180, 460, 1180],
    address: { open: CHAPTER, rc: 'theme=acme' },
    async act(page) {
      await keys(page, ':', ...'e 02-the-rain.md', 'Enter', 200, 'G', 'O', ...'And then it stopped.', 'Escape', ':', ...'e 03-the-hat.docx', 'Enter', 200, 'j', 'j', 'j', 200);
    },
  },
  grep: {
    size: [1180, 560, 1180],
    address: { open: 'The novel/Chapters/03-the-hat.docx', rc: 'theme=acme' },
    async act(page) {
      await keys(page, 'j', ':', ...'grep fox', 'Enter', 400, 'ArrowDown', 'ArrowDown', 'ArrowDown');
    },
  },
  changes: {
    size: [1180, 620, 1180],
    address: { open: 'The novel/Chapters/03-the-hat.docx', rc: 'theme=acme' },
    async act(page) {
      await keys(page, '/', ...'problem', 'Enter', 'i', ...'only ', 'Escape', '/', ...'Nobody', 'Enter', 'e', 'e', 'a', ...', not even the squirrel', 'Escape', '/', ...'old badger', 'Enter', 'c', 'w', ...'grumpy', 'Escape', '/', ...', in pencil', 'Enter', 'D');
      await keys(page, ':', ...'noh', 'Enter', 'Space', 'd', 300, 'g', 'g', ']', 'c', ']', 'c');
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
await desk.evaluate(`Object.assign(window, { fewer: ${fewer}, packed: ${packed} })`);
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
  const done = await small(png);
  await writeFile(`docs/${name}.png`, done);
  console.log(`${name.padEnd(8)} ${Math.round(done.length / 1024)} KB`);
}
await browser.close();
await server.close();

/** The same picture with fewer colours. */
async function small(png) {
  const { width, height, palette, pixels } = await desk.evaluate(async (data) => {
    const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const { width, height } = picture;
    const pen = new OffscreenCanvas(width, height).getContext('2d');
    pen.drawImage(picture, 0, 0);
    const colours = new Uint32Array(pen.getImageData(0, 0, width, height).data.buffer);
    const { palette, index } = window.fewer(colours, 256);
    return { width, height, palette, pixels: window.packed(Uint8Array.from(colours, (colour) => index.get(colour))) };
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
