import { _electron } from 'playwright';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
for (const rc of ['', 'set nofullscreen\n']) {
  const home = await mkdtemp('/tmp/foxy-'); await mkdir(home + '/config'); await writeFile(home + '/config/foxyrc', rc);
  const app = await _electron.launch({ executablePath: '/Applications/Foxy Word.app/Contents/MacOS/Foxy Word', env: { ...process.env, FOXY_DATA: home + '/data', FOXY_CONFIG: home + '/config' } });
  const page = await app.firstWindow(); await page.waitForSelector('body.is-ready'); const t = Date.now();
  console.log(rc.trim() || 'default');
  for (let i = 0; i < 14; i++) {
    console.log(((Date.now() - t) / 1000).toFixed(1), await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; return JSON.stringify({ full: w.isFullScreen(), focused: w.isFocused(), visible: w.isVisible(), able: w.isFullScreenable(), bounds: w.getBounds() }); }), await page.evaluate(() => document.body.className));
    await new Promise((r) => setTimeout(r, 600));
  }
  execFileSync('screencapture', ['-x', `results/${rc ? 'window' : 'full'}.png`]);
  if (!rc) {
    await page.keyboard.press('m'); await page.keyboard.press('F11'); await new Promise((r) => setTimeout(r, 2500));
    console.log('after F11', await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen()), await page.evaluate(() => document.body.className));
    execFileSync('screencapture', ['-x', 'results/left.png']);
  }
  await page.evaluate(() => window.foxy.describe({ title: '', dirty: false })); await app.close();
}
process.exit(0);
