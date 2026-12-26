// Starts a finished, packaged program and sees that it is alive: it writes, puts a misspelt word
// right, saves a Word file and finds it again, puts in a note, copies and pastes, opens a PDF beside
// it, wakes the fox and reads the grammar.
// `node e2e/smoke.mjs <the program> [a small GGUF model]`
import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron } from 'playwright';

const [program, model] = process.argv.slice(2);
const home = await mkdtemp(join(tmpdir(), 'foxy-'));
await mkdir(join(home, 'config'));
await writeFile(join(home, 'config', 'foxyrc'), `set nofullscreen\nset language=en\n${model ? `set model="${resolve(model).replace(/\\/g, '\\\\')}"\n` : ''}`);
const app = await _electron.launch({
  executablePath: resolve(program), args: process.platform === 'linux' ? ['--no-sandbox'] : [], timeout: 60_000,
  env: { ...process.env, FOXY_DATA: join(home, 'data'), FOXY_CONFIG: join(home, 'config'), FOXY_DEBUG: '1' },
});
app.process().stderr?.on('data', (data) => /fox|llama|Error/i.test(String(data)) && process.stderr.write(data));
const page = await app.firstWindow();
await page.waitForSelector('body.is-ready');
console.log('starts   ', await app.evaluate(({ app: it }) => `${it.getName()} ${it.getVersion()}, packaged: ${it.isPackaged}, ${process.platform} ${process.arch}, ${it.getLocale()}`));
assert.equal(await page.locator('.start-title').textContent(), 'What will you write?');
// Everything in it is free, on the condition that this comes along.
const resources = await app.evaluate(() => process.resourcesPath);
const licences = await readFile(join(resources, 'licences.txt'), 'utf8');
for (const name of ['@codemirror/view', '@replit/codemirror-vim', 'pdfjs-dist', 'llama.cpp', 'ET Book', '@fontsource/literata', 'node-llama-cpp', 'SALDO', 'SCOWL', 'ripgrep', 'PCRE2']) assert.ok(licences.includes(name), name);
const chromium = process.platform === 'darwin' ? resources : join(resources, '..');
assert.ok((await readFile(join(chromium, 'LICENSES.chromium.html'))).length > 1e6);
console.log('licences ', licences.match(/^={88}$/gm).length / 2, 'different ones');

await page.keyboard.press('d');
await page.keyboard.press('i');
await page.keyboard.type('# The key');
await page.keyboard.press('Enter');
await page.keyboard.type('Someone had stolenn it.');
await page.keyboard.press('Escape');
await page.waitForSelector('.fw-wrong');
assert.deepEqual(await page.locator('.fw-wrong').allTextContents(), ['stolenn']);
await page.keyboard.type(']s1z=');
await page.waitForFunction(() => /Someone had stolen it\./.test(document.querySelector('.cm-content').textContent) && !document.querySelector('.fw-wrong'));
console.log('spells   ', 'stolenn, stolen');
const file = join(home, 'chapter.docx');
await page.keyboard.type(`:w ${file}`);
await page.keyboard.press('Enter');
await page.waitForTimeout(1500);
const said = await page.locator('.bar-message').textContent();
assert.match(said, /chapter\.docx saved, 6 words/);
assert.equal((await readFile(file)).toString('latin1', 0, 2), 'PK');
console.log('saves    ', said);
await page.screenshot({ path: 'e2e/shots/smoke.png' }).catch(() => {});

// What was saved can be searched for, by the ripgrep that came with the program.
await page.keyboard.type(':grep st[aeiou]len');
await page.keyboard.press('Enter');
await page.waitForSelector('.modal-hits');
assert.deepEqual(await page.locator('.hit').allInnerTexts().then((all) => all.map((each) => each.replace(/\s+/g, ' '))), ['chapter.docx Someone had stolen it.']);
console.log('searches ', await page.locator('.modal-hits .modal-title').textContent());
await page.keyboard.press('Escape');

// A note, and the same text beside this one, with a name that Tab fills in.
await page.keyboard.type('$');
await page.keyboard.press('Space');
await page.keyboard.type('N');
await page.waitForSelector('.foot:not([hidden])');
await page.keyboard.type('It was the badger.');
await page.keyboard.press('Escape');
await page.keyboard.press('Escape');
await page.keyboard.type(':vs cha');
await page.keyboard.press('Tab');
await page.waitForFunction(() => document.querySelector('.bar-command input')?.value === 'vs chapter.docx');
await page.keyboard.press('Enter');
await page.waitForSelector('.half + .half');
assert.deepEqual(await page.locator('.fw-object-note').allTextContents(), ['1', '1']);
assert.equal(await page.locator('.fw-object-note').first().getAttribute('title'), 'It was the badger.');
console.log('notes    ', 'one, in two places');
await page.keyboard.type(':only');
await page.keyboard.press('Enter');
await page.waitForFunction(() => document.querySelectorAll('.half').length === 1);

// The clipboard of this computer, from the program and to it, the way that its menu does it.
const line = (text) => page.waitForFunction((wanted) => document.querySelector('.cm-line').textContent === wanted, text);
await page.keyboard.type('ggyy');
let there;
for (let i = 0; i < 50 && there?.[0] !== 'The key\n'; i++) {
  await page.waitForTimeout(200);
  there = await app.evaluate(async ({ clipboard }) => [(await clipboard.readText()).replace(/\r/g, ''), await clipboard.has('text/html')]);
}
assert.deepEqual(there, ['The key\n', true]);
await app.evaluate(({ clipboard, ClipboardItem }) => clipboard.write([new ClipboardItem({ 'text/plain': 'a hat', 'text/html': '<p>a <b>hat</b></p>' })]));
await page.evaluate(() => window.dispatchEvent(new Event('focus')));
await page.keyboard.type('$p');
await line('The keya hat');
await page.keyboard.type('viw');
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.paste());
await line('The keya a hat');
assert.deepEqual(await page.locator('.r-bold').allTextContents(), ['hat']);
console.log('copies   ', 'and pastes, with the form');
await page.keyboard.type('uu');
await line('The key');

const article = join(home, 'article.pdf');
await copyFile('test/fixtures/article.pdf', article);
await page.keyboard.type(`:e ${article}`);
await page.keyboard.press('Enter');
await page.waitForFunction(() => /pages are LaTeX/.test(document.querySelector('.bar-message').textContent), undefined, { timeout: 60_000 });
await page.waitForSelector('.pdf-page canvas');
console.log('reads    ', await page.locator('.bar-message').textContent());
await page.keyboard.press('Space');
await page.keyboard.press('v');

if (model) {
  await page.keyboard.press('F1');
  await page.waitForSelector('.modal-fox');
  await page.keyboard.type('bold');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  await page.waitForFunction(() => !document.querySelector('.is-thinking'), undefined, { timeout: 170_000 });
  const brain = await page.locator('.fox-brain').textContent();
  assert.match(brain, /stay on your computer/, brain);
  console.log('the fox  ', brain);

  // A small model has nothing sensible to say about a sentence, and then nothing comes through.
  await page.keyboard.press('Escape');
  await page.keyboard.type('gT');
  await page.waitForFunction(() => document.querySelector('.tab-name[aria-selected=true]').textContent.includes('chapter.docx'));
  await page.keyboard.press('Space');
  await page.keyboard.press('g');
  await page.waitForFunction(() => document.querySelector('.suggest:not([hidden])') || /^(?:Nothing to say about|The grammar could not)/.test(document.querySelector('.bar-message').textContent), undefined, { timeout: 170_000 });
  const read = (await page.locator('.suggest:not([hidden])').count()) ? 'a suggestion' : await page.locator('.bar-message').textContent();
  assert.match(read, /^(?:a suggestion|Nothing to say about)/, read);
  console.log('grammar  ', read);
}
await page.evaluate(() => window.foxy.describe({ title: '', dirty: false }));
await app.close();
process.exit(0);
