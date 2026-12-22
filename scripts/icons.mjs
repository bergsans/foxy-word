// Draws the app icon in every size that macOS, Windows and Linux ask for.
// Run it again after changing the fox: npm run icons
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const module = join(tmpdir(), `fox-art-${process.pid}.mjs`);
await build({ entryPoints: ['src/shared/fox-art.ts'], bundle: true, format: 'esm', outfile: module, logLevel: 'error' });
const { foxIcon } = await import(pathToFileURL(module).href);
await rm(module);

const browser = await chromium.launch({ channel: process.env.CHROME ? undefined : 'chrome', executablePath: process.env.CHROME, args: ['--no-sandbox'] });
const page = await browser.newPage();
/** @param {number} size @param {boolean} plate */
async function png(size, plate) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block}</style>${foxIcon(size, plate)}`);
  return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}

await mkdir('build/icons', { recursive: true });
const sizes = [16, 24, 32, 48, 64, 128, 256, 512, 1024];
const flat = Object.fromEntries(await sequence(sizes, async (size) => [size, await png(size, false)]));
const mac = Object.fromEntries(await sequence([16, 32, 64, 128, 256, 512, 1024], async (size) => [size, await png(size, true)]));
await browser.close();

for (const size of sizes) await writeFile(`build/icons/${size}x${size}.png`, flat[size]);
await writeFile('build/icon.png', mac[1024]);
await writeFile('build/icon.icns', icns([['icp4', 16], ['icp5', 32], ['ic11', 32], ['ic12', 64], ['ic07', 128], ['ic13', 256], ['ic08', 256], ['ic14', 512], ['ic09', 512], ['ic10', 1024]].map(([type, size]) => [type, mac[size]])));
await writeFile('build/icon.ico', ico([16, 24, 32, 48, 64, 128, 256].map((size) => [size, flat[size]])));
console.log(`icns ${(await readFile('build/icon.icns')).length} bytes, ico ${(await readFile('build/icon.ico')).length} bytes`);

/** @template T, U @param {T[]} list @param {(item: T) => Promise<U>} step */
async function sequence(list, step) {
  const out = [];
  for (const item of list) out.push(await step(item));
  return out;
}

/** Apple's container: a type of four letters, a length, and the picture. @param {[string, Buffer][]} entries */
function icns(entries) {
  const parts = entries.map(([type, data]) => {
    const head = Buffer.alloc(8);
    head.write(type, 'latin1');
    head.writeUInt32BE(data.length + 8, 4);
    return Buffer.concat([head, data]);
  });
  const head = Buffer.alloc(8);
  head.write('icns', 'latin1');
  head.writeUInt32BE(parts.reduce((sum, part) => sum + part.length, 8), 4);
  return Buffer.concat([head, ...parts]);
}

/** Windows' container: a list of sizes and places, and then the pictures. @param {[number, Buffer][]} entries */
function ico(entries) {
  const head = Buffer.alloc(6 + entries.length * 16);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(entries.length, 4);
  let offset = head.length;
  entries.forEach(([size, data], i) => {
    const at = 6 + i * 16;
    head.writeUInt8(size % 256, at);
    head.writeUInt8(size % 256, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(data.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...entries.map(([, data]) => data)]);
}
