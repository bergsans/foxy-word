// The recording at the top of the README: the program itself, used by a script. Every frame is a
// picture taken when the window is ready for it, so it looks the same however slow the computer is.
//
//   npm run demo
//
// Needs Chrome to put it together, LaTeX for the end, and the language model for the grammar, in
// the folder that FOXY_MODELS says. Without a screen: xvfb-run -s "-screen 0 1920x1200x24" npm run demo
import { execFileSync } from 'node:child_process';
import { access, copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron, chromium } from 'playwright';
import { createServer } from 'vite';
import { fewer, packed } from './colours.mjs';

const [WIDTH, HEIGHT, STRIP, SCALE] = [1200, 750, 60, 1.4];
const only = process.argv.includes('--frames'); // Leaves every frame in release/demo, to look at.

// ---------------------------------------------------------------- the desk that it is filmed on

execFileSync(process.execPath, ['scripts/build.mjs'], { stdio: 'inherit' });
const home = await mkdtemp(join(tmpdir(), 'foxy-'));
const models = process.env.FOXY_MODELS ?? join(home, 'models');
const hasModel = await access(join(models, 'gemma-4-E2B_q4_0-it.gguf')).then(() => true, () => false);
if (!hasModel) console.log('There is no language model, so the grammar is left out.');
const novel = join(home, 'The novel');
await mkdir(join(home, 'config'));
await mkdir(join(novel, 'Letters'), { recursive: true });
await writeFile(join(home, 'config', 'foxyrc'), 'set nofullscreen\nset noclock\nset theme=acme\n');
await writeFile(join(novel, 'synopsis.md'), '# Synopsis\n\nA fox, a hat, and a key that is gone.\n');
await writeFile(join(novel, 'people.md'), '# People\n\nA fox. A squirrel. A badger who does not answer letters.\n');
await copyFile('test/fixtures/article.pdf', join(novel, 'notes-on-hats.pdf'));
await copyFile('src/renderer/assets/the-hat.svg', join(home, 'hat.svg'));
const app = await _electron.launch({
  args: ['--no-sandbox', `--force-device-scale-factor=${SCALE}`, '.'],
  env: { ...process.env, HOME: home, FOXY_DATA: join(home, 'data'), FOXY_CONFIG: join(home, 'config'), FOXY_MODELS: models },
});
const page = await app.firstWindow();
await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setContentSize(...size), [WIDTH, HEIGHT]);
await page.waitForSelector('body.is-ready');
await page.evaluate(() => document.fonts.ready);
// What moves by itself moves by the clock of the film.
await page.evaluate(() => {
  const at = new WeakMap();
  window.tick = (ms) => {
    for (const each of document.getAnimations()) {
      if (!at.has(each)) each.pause();
      at.set(each, (at.get(each) ?? 0) + ms);
      if (at.get(each) >= each.effect.getComputedTiming().endTime) each.finish();
      else each.currentTime = at.get(each);
    }
  };
});

// ---------------------------------------------------------------- the camera

const film = [];
/** What is said below the window, and how much of it so far: some of the keys, and then the words. */
let [caps, words, shown] = [[], '', 0];
/** The pointer: where it is, what it looks like there, and how long ago something was clicked. */
let pointer;
let clicked = 99;
async function shoot(ms) {
  await page.evaluate((time) => new Promise((done) => {
    window.tick(time);
    requestAnimationFrame(() => requestAnimationFrame(done));
  }), ms);
  film.push({ png: (await page.screenshot({ caret: 'initial' })).toString('base64'), ms, caps, words, shown, pointer: pointer && { ...pointer }, clicked: clicked++ });
}
/** Stands still, but lets things finish what they are doing. */
async function hold(ms) {
  for (let left = ms; left > 0; left -= 80) {
    if (left <= ms - 480) return void (await shoot(left));
    await shoot(Math.min(80, left));
  }
}
const say = (text, ...keys) => ([words, caps, shown] = [text, keys, keys.length + 1]);

let seed = 7;
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
/** Somebody types, neither like a machine nor like somebody who looks for the keys. */
async function type(text, pace = 42) {
  pointer = undefined;
  for (const [i, sign] of [...text].entries()) {
    await page.keyboard.press(sign === ' ' ? 'Space' : sign === '\n' ? 'Enter' : sign);
    const after = /[.,!?]/.test(sign) ? 3.4 : sign === '\n' ? 5 : sign === ' ' ? 1.3 : 1;
    if (i % 2 && after === 1) continue; // Two letters to a frame are enough for the eye.
    await shoot(Math.round(pace * 2 * after * (0.75 + random() * 0.5)) / (after > 1 ? 1.6 : 1));
  }
}
/** Keys that are a command. They are shown one by one, and then what they mean. */
async function press(text, ...keys) {
  pointer = undefined;
  const real = { space: 'Space', esc: 'Escape', return: 'Enter', tab: 'Tab', 'ctrl w': 'Control+w' };
  say(text, ...keys);
  for (const [i, key] of keys.entries()) {
    if (keys.length > 1 && i < keys.length - 1) shown = i + 1;
    else shown = keys.length + 1;
    await page.keyboard.press(real[key] ?? key);
    await shoot(i === keys.length - 1 ? 90 : 210);
  }
}
/** A line after the colon, or after a slash. */
async function line(text, meaning) {
  say(meaning ?? '', text);
  await type(text, 40);
  await hold(260);
  await page.keyboard.press('Enter');
}
/** Slow at both ends, and a little to one side, as an arm would do it. */
async function moveTo(target, ms = 620, dx = 0.5, dy = 0.5) {
  const box = await page.locator(target).first().boundingBox();
  const to = { x: box.x + box.width * dx, y: box.y + box.height * dy };
  const from = pointer ?? { x: to.x + 190, y: to.y + 150 };
  const steps = Math.round(ms / 34);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const e = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
    const bend = Math.sin(Math.PI * e) * Math.min(46, Math.hypot(to.x - from.x, to.y - from.y) * 0.09);
    const [x, y] = [from.x + (to.x - from.x) * e + bend, from.y + (to.y - from.y) * e - bend * 0.6];
    await page.mouse.move(x, y);
    const shape = await page.evaluate(([left, top]) => getComputedStyle(document.elementFromPoint(left, top) ?? document.body).cursor, [x, y]);
    pointer = { x, y, shape };
    await shoot(34);
  }
}
async function click() {
  clicked = 0;
  await page.mouse.down();
  await shoot(50);
  await page.mouse.up();
}
const until = (words) => page.waitForFunction((text) => document.querySelector('.bar-message').textContent.includes(text), words, { timeout: 120_000 });
const wait = (ms) => page.waitForTimeout(ms);

// ---------------------------------------------------------------- what happens

say('Markdown, Word or PDF: choose how you want to write.');
pointer = { x: 770, y: 575, shape: 'default' };
await page.mouse.move(pointer.x, pointer.y);
await hold(1200);
await moveTo('.sheet-pdf', 640, 0.62, 0.66);
await hold(260);
await moveTo('.sheet-docx', 560, 0.6, 0.7);
await hold(420);
await click();
await page.waitForSelector('.is-docx');
await hold(300);

say('When you write, there is only the text.');
await type('# The fox and the key\nSomeone had stolen the Esc key. Again. There was a small dark hole in the top left corner.\n"It was not me," said the fox, befroe anybody had asked. Nobody believe a fox with a pipe.');
await hold(900);

await press('Then the keys become commands.', 'esc');
await hold(1000);
await press('To the next misspelt word,', ']', 's');
await hold(700);
await press('and what it may have been.', 'z', '=');
await hold(1300);
await press('Spelling, in British English and Swedish.', '1');
await hold(1500);
if (hasModel) {
  await press('Grammar, when you ask for it.', 'space', 'g');
  await page.waitForSelector('.suggest:not([hidden])', { timeout: 300_000 }); // How long that takes is not for this film to say.
  await wait(200);
  await hold(1900);
  await press('Nothing changes without a yes.', 'y');
  // The rest of the text is read as well, and that is not worth filming.
  while (!/^\d+ change/.test(await page.locator('.bar-message').textContent())) {
    if (await page.locator('.suggest').isVisible()) await page.keyboard.press('n');
    await wait(200);
  }
  await hold(1700);
}
await page.keyboard.type('k0ww');
await shoot(300);
say('Hesitate, and a menu tells you which ones.', 'space');
await page.keyboard.press('Space');
await wait(330);
await hold(1700);
await page.keyboard.press('Escape');
await press('Formatting is grammar: italic, inner word.', 'space', 'i', 'i', 'w');
await hold(1500);
await page.keyboard.type('f,l');
await shoot(400);
await press('A footnote, at the foot of the page.', 'space', 'N');
await page.waitForSelector('.foot:not([hidden])');
await hold(700);
await type('It was.', 90);
await hold(1300);
await press('And back to the text.', 'esc', 'esc');
await hold(1200);
await line(':picture hat.svg', 'A picture gets a line of its own.');
await page.waitForFunction(() => document.querySelector('.fw-object-image img')?.complete);
await wait(200);
await hold(1300);
await press('Smaller,', '-', '-', '-', '-', '-', '-', '-');
await hold(500);
await press('and in the middle.', 'space', 'a', 'c');
await hold(1700);
await page.keyboard.type('k');
await shoot(400);

say('Stuck? Ask the fox.');
pointer = { x: 640, y: 560, shape: 'default' };
await moveTo('.companion .fox', 760, 0.42, 0.5);
await hold(1300);
await click();
await page.waitForSelector('.modal-fox');
await wait(200);
await hold(420);
await type('how do I delete three sentences', 42);
await hold(250);
await page.keyboard.press('Enter');
say('Fox knows this program, and nothing else.');
await wait(250);
await hold(420);
await page.waitForFunction(() => !document.querySelector('.is-thinking'), undefined, { timeout: 300_000 }); // The same goes for him.
await wait(200);
await hold(2600);
await page.mouse.move(600, 560);
await page.keyboard.press('Escape');
say('');
await page.keyboard.type('0');
await hold(400);
await press('So that is how.', 'd', '3', 'i', 's');
await hold(1000);
await press('And back again.', 'u');
await hold(1000);

for (let i = 0; i < 3; i++) {
  await press('Acme, Ember and Slate.', 'space', 't');
  await hold(i < 2 ? 950 : 600);
}

await line(':w The novel/the-key.docx', 'The name decides the format.');
await until('saved');
await hold(1300);

await press('Files and folders.', 'space', 'e');
await page.waitForSelector('.tree-row');
await wait(300);
await hold(500);
pointer = { x: 420, y: 520, shape: 'default' };
await moveTo('.tree-row:has-text("notes-on-hats")', 640, 0.45, 0.5);
await hold(260);
await click();
say('Open a PDF, and its text is LaTeX.');
await until('LaTeX now');
await page.waitForSelector('.pdf-page canvas');
pointer = undefined;
await page.mouse.move(600, 560);
await page.keyboard.press('Space');
await page.keyboard.press('e');
await wait(700);
await hold(2000);

await line('/squirrel, who h', 'The PDF follows you.');
await wait(120);
for (let i = 0; i < 8; i++) await shoot(60);
await wait(500);
await hold(1300);
await press('Change a word.', 'c', 'i', 'w');
await type('fox', 70);
await page.keyboard.press('Escape');
await hold(500);
await line(':w notes-on-hats.tex', 'Save, and the PDF is made again.');
await shoot(500);
await until('is ready');
await wait(900);
await hold(2600);
await press('Every file has a tab. This goes from one to the next,', 'g', 't');
await wait(200);
await hold(1500);
await press('and this goes back again.', 'space', 'space');
await wait(500);
await hold(1300);

say('Two texts beside each other. Tab fills in the name.', ':vs the', 'tab');
await type(':vs the', 40);
await hold(500);
await page.keyboard.press('Tab');
await wait(250);
await hold(900);
await page.keyboard.press('Enter');
await page.waitForSelector('.half + .half');
await wait(300);
await hold(1900);
await press('From one to the other.', 'ctrl w', 'w');
await hold(1300);
await line(':only');
await wait(700);
await hold(700);

await line(':grep fox', 'Search everything that you have written.');
await page.waitForSelector('.modal-hits');
await wait(200);
await hold(2600);
await page.keyboard.press('ArrowUp'); // The last one of them.
await shoot(500);
await page.keyboard.press('Enter');
await page.waitForSelector('.is-docx .fw-asked');
await wait(200);
await hold(1200);
await press('', 'c', 'i', 'w');
await type('squirrel', 60);
await page.keyboard.press('Escape');
await hold(300);
await press('What has changed since you saved.', 'space', 'd');
await page.waitForSelector('.fw-gone');
await wait(200);
await hold(2600);
await page.keyboard.press('Escape');
say('Foxy Word. Free, and yours to change.');
await hold(1800);

await app.evaluate(({ app: it }) => it.exit()).catch(() => {});
await rm(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
console.log(`${film.length} frames, ${(film.reduce((sum, { ms }) => sum + ms, 0) / 1000).toFixed(1)} seconds`);

// ---------------------------------------------------------------- the cutting room

const server = await createServer({ logLevel: 'error', server: { port: 5176 } });
await server.listen();
const browser = await chromium.launch({ channel: process.env.CHROME ? undefined : 'chrome', executablePath: process.env.CHROME, args: ['--no-sandbox'] });
const desk = await browser.newPage();
await desk.goto('http://localhost:5176/?empty'); // It has the typefaces.
await desk.waitForSelector('body.is-ready');
await desk.evaluate(`Object.assign(window, { fewer: ${fewer}, packed: ${packed} })`);
await desk.evaluate(async ([width, height, strip, scale]) => {
  await Promise.all(['italic 23px "ET Book"', '15px "Go Mono"'].map((font) => document.fonts.load(font)));
  const canvas = new OffscreenCanvas(Math.round(width * scale), Math.round((height + strip) * scale));
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  const colours = { paper: '#fffff0', ink: '#2a2318', edge: '#a39a4a', accent: '#ad3b16' };
  const arrow = new Path2D('M0 0V17.2L4 13.5 6.6 19.6 9.3 18.4 6.7 12.5H12.3Z');
  const hand = new Path2D();
  for (const [x, y, w, h, r] of [[5.2, 0, 3.7, 15, 1.85], [8.7, 6.2, 3.5, 9, 1.75], [12, 6.9, 3.4, 9, 1.7], [15.2, 8.3, 3.1, 8, 1.55], [5.2, 10, 13.1, 11.5, 4.2]]) hand.roundRect(x, y, w, h, r);
  hand.addPath(new Path2D('M6.4 15.4 2.9 11.6C1.7 10.4 -.1 11.8 .8 13.3L5.4 20Z'));

  /** What is under the window: the keys, and what they do. */
  function caption(caps, words, shown) {
    pen.fillStyle = colours.paper;
    pen.fillRect(0, height, width, strip);
    pen.fillStyle = colours.edge;
    pen.fillRect(0, height, width, 1);
    pen.textBaseline = 'alphabetic';
    const base = height + 38;
    pen.font = '15px "Go Mono"';
    const boxes = caps.map((cap) => Math.max(27, pen.measureText(cap).width + 17));
    const keys = boxes.reduce((sum, box) => sum + box + 5, 0);
    pen.font = 'italic 23px "ET Book"';
    const text = pen.measureText(words).width;
    let x = (width - keys - (keys && words ? 13 : 0) - text) / 2;
    for (const [i, cap] of caps.entries()) {
      if (i >= shown) return;
      pen.strokeStyle = colours.edge;
      pen.lineWidth = 1;
      pen.strokeRect(Math.round(x) + 0.5, base - 19.5, Math.round(boxes[i]), 27);
      pen.fillStyle = colours.accent;
      pen.font = '15px "Go Mono"';
      pen.fillText(cap, x + (boxes[i] - pen.measureText(cap).width) / 2 + 0.5, base - 1);
      x += boxes[i] + 5;
    }
    if (caps.length >= shown) return;
    pen.fillStyle = colours.ink;
    pen.font = 'italic 23px "ET Book"';
    pen.fillText(words, x + (keys ? 13 : 0), base);
  }
  function mouse({ x, y, shape }, clicked) {
    if (clicked < 6) {
      pen.beginPath();
      pen.arc(x, y, 6 + clicked * 4.5, 0, 7);
      pen.strokeStyle = colours.accent;
      pen.globalAlpha = 0.75 - clicked * 0.12;
      pen.lineWidth = 2;
      pen.stroke();
      pen.globalAlpha = 1;
    }
    pen.save();
    const pointing = shape === 'pointer';
    if (shape === 'text') {
      pen.translate(x, y);
      for (const [colour, line] of [['#fff', 3.6], [colours.ink, 1.5]]) {
        pen.strokeStyle = colour;
        pen.lineWidth = line;
        pen.stroke(new Path2D('M-4 -10Q0 -10 0 -7V7Q0 10 -4 10M4 -10Q0 -10 0 -7M4 10Q0 10 0 7'));
      }
      return pen.restore();
    }
    pen.translate(x - (pointing ? 7 * 1.25 : 0), y);
    pen.scale(1.25, 1.25);
    pen.lineJoin = 'round';
    const path = pointing ? hand : arrow;
    pen.strokeStyle = pointing ? colours.ink : '#fff';
    pen.lineWidth = pointing ? 2.4 : 2.6;
    pen.stroke(path);
    pen.fillStyle = pointing ? '#fff' : colours.ink;
    pen.fill(path);
    if (pointing) {
      pen.lineWidth = 0.9;
      pen.stroke(new Path2D('M8.9 9.6V14M12.1 9.9V14M15.2 10.6V14'));
    }
    pen.restore();
  }

  let before;
  /** Only what is different from the frame before, or nothing if it is the same. */
  window.develop = async ({ png, caps, words, shown, pointer, clicked }, whole) => {
    const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.drawImage(picture, 0, 0, Math.round(width * scale), Math.round(height * scale));
    pen.setTransform(scale, 0, 0, scale, 0, 0);
    caption(caps, words, shown);
    if (pointer) mouse(pointer, clicked);
    const now = pen.getImageData(0, 0, canvas.width, canvas.height);
    const [a, b] = [new Uint32Array(now.data.buffer), before];
    before = a.slice();
    let [left, top, right, bottom] = [canvas.width, canvas.height, -1, -1];
    for (let i = 0; i < a.length; i++) {
      if (b && a[i] === b[i]) {
        a[i] = 0; // Nothing: what was there stays there.
        continue;
      }
      const [x, y] = [i % canvas.width, Math.floor(i / canvas.width)];
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      bottom = y;
    }
    if (right < 0) return undefined;
    const size = [right - left + 1, bottom - top + 1];
    const part = new OffscreenCanvas(...size).getContext('2d');
    part.putImageData(now, -left, -top);
    const colours = new Uint32Array(part.getImageData(0, 0, ...size).data.buffer);
    const { palette, index } = window.fewer(colours, 255);
    return { left, top, width: size[0], height: size[1], palette, pixels: window.packed(Uint8Array.from(colours, (colour) => (colour ? index.get(colour) + 1 : 0))), ...(whole && { whole: window.packed(new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer())) }) };
  };
}, [WIDTH, HEIGHT, STRIP, SCALE]);

if (only) await mkdir('release/demo', { recursive: true });
const frames = [];
for (const [i, { ms, ...frame }] of film.entries()) {
  const part = await desk.evaluate(([each, whole]) => window.develop(each, whole), [frame, only]);
  if (part) frames.push({ ...part, ms });
  else frames.at(-1).ms += ms;
  if (part?.whole) await writeFile(`release/demo/${String(i).padStart(4, '0')}-${ms}.png`, Buffer.from(part.whole, 'base64'));
}
await browser.close();
await server.close();
const recording = gif(Math.round(WIDTH * SCALE), Math.round((HEIGHT + STRIP) * SCALE), frames);
await mkdir('docs', { recursive: true });
await writeFile('docs/demo.gif', recording);
console.log(`docs/demo.gif: ${frames.length} pictures, ${(recording.length / 1e6).toFixed(1)} MB`);
process.exit(0);

/** Each frame is a part of the picture with a place, a time and colours of its own. Colour 0 is what was there before. */
function gif(width, height, parts) {
  const short = (value) => [value & 255, value >> 8];
  const out = [Buffer.from('GIF89a', 'latin1'), Buffer.from([...short(width), ...short(height), 0x70, 0, 0, 0x21, 0xff, 11]), Buffer.from('NETSCAPE2.0', 'latin1'), Buffer.from([3, 1, 0, 0, 0])];
  for (const { left, top, width: wide, height: high, palette, pixels, ms } of parts) {
    const bits = Math.max(2, Math.ceil(Math.log2(palette.length + 1)));
    const table = Buffer.alloc(3 << bits);
    palette.forEach((rgb, i) => table.set(rgb, (i + 1) * 3));
    out.push(Buffer.from([0x21, 0xf9, 4, 0x05, ...short(Math.max(2, Math.round(ms / 10))), 0, 0, 0x2c, ...short(left), ...short(top), ...short(wide), ...short(high), 0x7f + bits]), table, Buffer.from([bits]));
    const data = squeeze(Buffer.from(pixels, 'base64'), bits);
    for (let at = 0; at < data.length; at += 255) out.push(Buffer.from([Math.min(255, data.length - at)]), data.subarray(at, at + 255));
    out.push(Buffer.from([0]));
  }
  return Buffer.concat([...out, Buffer.from([0x3b])]);
}
/** What repeats itself is written once, and gets a number that is written instead the next time. */
function squeeze(pixels, bits) {
  const [clear, end] = [1 << bits, (1 << bits) + 1];
  const known = new Uint16Array(1 << 20);
  const out = [];
  let [size, next, held, count] = [bits + 1, end + 1, 0, 0];
  const write = (code) => {
    held |= code << count;
    for (count += size; count >= 8; count -= 8) {
      out.push(held & 255);
      held >>>= 8;
    }
    if (next > (1 << size) - 1 && size < 12) size++;
  };
  write(clear);
  let word = pixels[0];
  for (let i = 1; i < pixels.length; i++) {
    const longer = (word << 8) | pixels[i];
    if (known[longer]) {
      word = known[longer];
      continue;
    }
    write(word);
    if (next < 4096) known[longer] = next++;
    else {
      write(clear);
      known.fill(0);
      [size, next] = [bits + 1, end + 1];
    }
    word = pixels[i];
  }
  write(word);
  write(end);
  if (count) out.push(held & 255);
  return Buffer.from(out);
}
