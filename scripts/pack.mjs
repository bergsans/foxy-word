// Builds the program and hands it to electron-builder. Everything after the name of the
// script goes along, such as --dir or --mac.
import { chmod, copyFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

const run = (command, args) => {
  const { status } = spawnSync(command, args, { stdio: 'inherit', shell: process.platform === 'win32' });
  if (status !== 0) process.exit(status ?? 1);
};
if (process.platform === 'linux') {
  // This very Node travels with the program.
  await copyFile(process.execPath, 'build/node');
  await chmod('build/node', 0o755);
}
run(process.execPath, ['scripts/build.mjs']);
run('npx', ['electron-builder', '--publish', 'never', ...process.argv.slice(2)]);
