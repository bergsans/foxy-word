// npm run app: builds Foxy Word for this computer and installs it here. A program that was
// built on the same computer is trusted by macOS, so there are no warnings to click away.
import { spawnSync } from 'node:child_process';
import { access, cp, mkdir, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

const run = (command, args) => {
  const { status } = spawnSync(command, args, { stdio: 'inherit' });
  if (status) process.exit(status ?? 1);
};
const release = 'release';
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
  await rm(app, { recursive: true, force: true });
  run('ditto', [join(release, folder, 'Foxy Word.app'), app]);
  console.log(`\nFoxy Word is in ${target}. If it was open, quit it first: it is still the old one.\nStart it from the Dock, from Spotlight or with:\n\n  open -a "Foxy Word" chapter.md\n`);
} else {
  run(process.execPath, ['scripts/pack.mjs', '--linux', 'dir']);
  const share = join(homedir(), '.local', 'share');
  const app = join(share, 'foxy-word');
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
  console.log(`\nFoxy Word is installed. Start it from the menu or with:\n\n  ${join(bin, 'foxy-word')} chapter.md\n`);
  // Ubuntu 24.04 and later stop the way that Chromium shuts in its pages, unless a helper belongs to root.
  const strict = await readFile('/proc/sys/kernel/apparmor_restrict_unprivileged_userns', 'utf8').then((said) => said.trim() === '1', () => false);
  if (strict) console.log(`Your Linux also needs this, once for each installation:\n\n  sudo chown root:root ${join(app, 'chrome-sandbox')} && sudo chmod 4755 ${join(app, 'chrome-sandbox')}\n`);
}
