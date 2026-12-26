// `foxy --update`: fetches what is new, builds it, and puts it in the place of the program that is
// installed. Texts and settings lie somewhere else, and are left alone.
// `node scripts/update.mjs <the commit that the program was built from>`
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const folder = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
const [built = ''] = process.argv.slice(2);
/** Quietly, since what these have to say is only of interest when something is wrong. */
const run = (command, ...args) => {
  const { status, stdout, stderr, error } = spawnSync(command, args, { cwd: folder, encoding: 'utf8', maxBuffer: 2 ** 28, stdio: ['inherit', 'pipe', 'pipe'] });
  return { ok: status === 0, out: (stdout ?? '').trim(), said: [stdout, stderr, error?.message].filter(Boolean).join('').trim() };
};
const git = (...args) => run('git', ...args);
const stop = (...lines) => {
  console.error(`\n${lines.join('\n')}\n`);
  process.exit(1);
};

// npm may have written its own list in another way than here, and git would stop at that.
if (git('diff', '--quiet', 'HEAD', '--', 'package.json').ok) git('checkout', '--', 'package-lock.json');
console.log('Fetching what is new …');
const pulled = git('pull', '--ff-only');
if (!pulled.ok) stop(pulled.said, '', `Foxy Word is as it was. If you have made changes of your own in ${folder}, put them together with what is new, and then run this there:`, '', '  npm install && npm run app');

const now = git('rev-parse', 'HEAD').out;
const { version } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
// What is only read on GitHub, and what only tries the program, is no reason to build it again.
const asBefore = built && git('diff', '--quiet', built, now, '--', '.', ...['*.md', 'docs', 'test', 'e2e', '.github'].map((path) => `:(exclude)${path}`)).ok;
if (now === built || asBefore) {
  console.log(`Foxy Word ${version} is the newest there is.`);
  process.exit();
}

/** What has come to CHANGELOG.md since then, or else what the changes are called. */
function news() {
  if (!built || !git('cat-file', '-e', `${built}^{commit}`).ok) return '';
  const added = git('diff', '--unified=0', built, now, '--', 'CHANGELOG.md').out.split('\n').filter((line) => /^\+(?!\+\+ )/.test(line)).map((line) => line.slice(1)).join('\n');
  return added.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*/g, '').replace(/^#+ /gm, '').trim() || git('log', '--format=- %s', `${built}..${now}`).out;
}
console.log(`\n${news() || `Foxy Word ${version}`}\n\nBuilding it takes a couple of minutes …`);
const installed = run('npm', 'install', '--no-audit', '--no-fund');
if (!installed.ok) stop(installed.said, '', 'Foxy Word is as it was.');
process.exit(spawnSync('npm', ['run', '--silent', 'app', '--', '--quiet'], { cwd: folder, stdio: 'inherit' }).status ?? 1);
