// Bundles the Electron side (main, preload, the fox's own process) with esbuild
// and the window with Vite. `--dev` starts Vite's server and Electron on top of it.
import { spawn } from 'node:child_process';
import { copyFile, readFile, rm, writeFile } from 'node:fs/promises';
import { build as esbuild } from 'esbuild';
import { build as viteBuild, createServer } from 'vite';
import { unpackFonts } from './fonts.mjs';
import { used, watching, writeLicences } from './licences.mjs';
import { copyPdfjs } from './pdfjs.mjs';

const dev = process.argv.includes('--dev');
const shared = {
  bundle: true,
  platform: 'node',
  target: 'node22',
  external: ['electron', 'node-llama-cpp', '@vscode/ripgrep'],
  sourcemap: dev ? 'inline' : false,
  minify: !dev,
  metafile: true,
  logLevel: 'warning',
};

await rm('dist', { recursive: true, force: true });
await Promise.all([unpackFonts(), copyPdfjs()]);
const built = await Promise.all([
  esbuild({ ...shared, entryPoints: ['src/main/main.ts'], outfile: 'dist/main.js', format: 'esm' }),
  esbuild({ ...shared, entryPoints: ['src/main/fox-worker.ts'], outfile: 'dist/fox-worker.js', format: 'esm' }),
  // A sandboxed preload script has to be CommonJS.
  esbuild({ ...shared, entryPoints: ['src/preload/preload.ts'], outfile: 'dist/preload.cjs', format: 'cjs' }),
]);
await copyFile('build/icons/256x256.png', 'dist/icon.png');
// For `foxy --version` and `foxy --update`. Only `npm run app` says where this is.
await writeFile('dist/built', `version ${JSON.parse(await readFile('package.json', 'utf8')).version}\n${process.env.FOXY_BUILT ?? ''}`);

if (dev) {
  const server = await createServer({ configFile: 'vite.config.ts' });
  await server.listen();
  const { default: electron } = await import('electron');
  const child = spawn(electron, ['.', ...process.argv.slice(2).filter((a) => a !== '--dev')], {
    stdio: 'inherit',
    env: { ...process.env, FOXY_DEV_URL: server.resolvedUrls.local[0] },
  });
  child.on('exit', async (code) => {
    await server.close();
    process.exit(code ?? 0);
  });
} else {
  await viteBuild({ configFile: 'vite.config.ts', logLevel: 'warn', plugins: [watching] });
  built.forEach(({ metafile }) => Object.keys(metafile.inputs).forEach(used));
  await writeLicences();
}
