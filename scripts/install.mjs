// npm run app: builds Foxy Word for this computer and installs it here. A program that was
// built on the same computer is trusted by macOS, so there are no warnings to click away.
// `--quiet` is for scripts/update.mjs, which has said what there is to say.
import { spawn, spawnSync } from 'node:child_process';
import { access, constants, cp, lstat, mkdir, readdir, readFile, readlink, rm, symlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';

const quiet = process.argv.includes('--quiet');
const run = (command, args) => {
  const { status, stdout, stderr, error } = spawnSync(command, args, { stdio: quiet ? ['inherit', 'pipe', 'pipe'] : 'inherit', encoding: 'utf8', maxBuffer: 2 ** 28 });
  if (status === 0) return;
  console.error([stdout, stderr, error?.message, 'Foxy Word is as it was.'].filter(Boolean).join('\n'));
  process.exit(status ?? 1);
};
/** A program cannot be taken away while somebody is writing in it. True if somebody was, and is done now. */
async function whenQuit(...pattern) {
  const isOpen = () => spawnSync('pgrep', pattern).status === 0;
  if (!isOpen()) return false;
  console.log('\nFoxy Word is open. When you have saved your texts and quit it, the new one takes its place.');
  while (isOpen()) await pause(300);
  return true;
}
/** Makes `foxy` a command in the terminal, in the first of these folders that it looks in, and tells how to start the program. */
async function command(target) {
  const looked = (process.env.PATH ?? '').split(delimiter);
  const usual = join(homedir(), '.local', 'bin');
  let folder;
  for (const each of [usual, join(homedir(), 'bin'), '/opt/homebrew/bin', '/usr/local/bin']) folder ??= looked.includes(each) && (await access(each, constants.W_OK).then(() => each, () => undefined)) || undefined;
  const link = join(folder ?? usual, 'foxy');
  const there = await lstat(link).catch(() => undefined);
  if (there && !(there.isSymbolicLink() && /foxy/i.test((await readlink(link)).replace(/[^/]*$/, '')))) {
    console.log(`There is another command called foxy already, and it has been left alone: ${link}\n`);
    return;
  }
  await mkdir(join(link, '..'), { recursive: true });
  await rm(link, { force: true });
  await symlink(target, link);
  if (quiet) return;
  console.log(`From a terminal, tmux included:\n\n  foxy chapter.md\n`);
  if (!folder) console.log(`Your terminal does not look for commands in ${usual} yet. This line in ~/.zshrc or ~/.bashrc changes that:\n\n  export PATH="$HOME/.local/bin:$PATH"\n`);
}
const release = 'release';
const commit = spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout?.trim();
if (commit) process.env.FOXY_BUILT = `folder ${process.cwd()}\ncommit ${commit}\n`;
await rm(release, { recursive: true, force: true });

if (process.platform === 'win32') {
  run(process.execPath, ['scripts/pack.mjs', '--win']);
  const installer = (await readdir(release)).find((name) => name.endsWith('.exe'));
  run('cmd', ['/c', 'start', '', join(release, installer)]);
  console.log('\nThe installer has started.');
} else if (process.platform === 'darwin') {
  run(process.execPath, ['scripts/pack.mjs', '--mac', 'dir', process.arch === 'arm64' ? '--arm64' : '--x64']);
  const folder = (await readdir(release)).find((name) => name.startsWith('mac'));
  const own = join(homedir(), 'Applications');
  const target = await access('/Applications', 2).then(() => '/Applications', () => own);
  await mkdir(target, { recursive: true });
  const app = join(target, 'Foxy Word.app');
  const again = await whenQuit('-x', 'Foxy Word');
  await rm(app, { recursive: true, force: true });
  run('ditto', [join(release, folder, 'Foxy Word.app'), app]);
  console.log(`\nFoxy Word is in ${target}. ${again ? 'It starts again now.' : 'Start it from the Dock or from Spotlight.'}\n`);
  await command(join(app, 'Contents', 'Resources', 'foxy'));
  if (again) run('open', ['-a', app]);
} else {
  run(process.execPath, ['scripts/pack.mjs', '--linux', 'dir']);
  const share = join(homedir(), '.local', 'share');
  const app = join(share, 'foxy-word');
  const again = await whenQuit('-f', `^${join(app, 'foxy-word')}`);
  await rm(app, { recursive: true, force: true });
  await mkdir(share, { recursive: true });
  await cp(join(release, (await readdir(release)).find((name) => /^linux.*unpacked$/.test(name))), app, { recursive: true, verbatimSymlinks: true });
  const bin = join(homedir(), '.local', 'bin');
  await mkdir(bin, { recursive: true });
  await rm(join(bin, 'foxy-word'), { force: true });
  await symlink(join(app, 'foxy-word'), join(bin, 'foxy-word'));
  const icons = join(share, 'icons', 'hicolor');
  for (const file of await readdir('build/icons')) {
    const [size] = file.split('.');
    await mkdir(join(icons, size, 'apps'), { recursive: true });
    await cp(join('build/icons', file), join(icons, size, 'apps', 'foxy-word.png'));
  }
  await mkdir(join(share, 'applications'), { recursive: true });
  await writeFile(join(share, 'applications', 'foxy-word.desktop'), `[Desktop Entry]
Type=Application
Name=Foxy Word
Comment=A quiet word processor with Vim keys and a fox
Exec=${join(app, 'foxy-word')} %f
Icon=foxy-word
Categories=Office;WordProcessor;
MimeType=text/markdown;application/vnd.openxmlformats-officedocument.wordprocessingml.document;application/msword;application/rtf;text/x-tex;application/pdf;
StartupWMClass=Foxy Word
`);
  console.log(`\nFoxy Word is installed. ${again ? 'It starts again now.' : 'Start it from the menu.'}\n`);
  await command(join(app, 'resources', 'foxy'));
  // Ubuntu 24.04 and later stop the way that Chromium shuts in its pages, unless a helper belongs to root.
  const strict = await readFile('/proc/sys/kernel/apparmor_restrict_unprivileged_userns', 'utf8').then((said) => said.trim() === '1', () => false);
  if (strict) console.log(`Your Linux also needs this, once for each installation:\n\n  sudo chown root:root ${join(app, 'chrome-sandbox')} && sudo chmod 4755 ${join(app, 'chrome-sandbox')}\n`);
  else if (again) spawn(join(app, 'foxy-word'), { stdio: 'ignore', detached: true }).unref();
}
