// The only door between the page and the computer. Everything in it is in shared/api.ts.
import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { FoxyApi } from '../shared/api';
import { above, resolveName } from '../shared/paths';

const ask = (name: string) => (...args: unknown[]) => ipcRenderer.invoke(`foxy:${name}`, ...args);
const tell = (name: string) => (...args: unknown[]) => ipcRenderer.send(`foxy:${name}`, ...args);
const windows = process.platform === 'win32';
const home = process.argv.find((arg) => arg.startsWith('--foxy-home='))?.slice(12) ?? '/';

const ASKED = [
  'start', 'openDialog', 'pictureDialog', 'picture', 'saveDialog', 'read', 'find', 'modified', 'look', 'save', 'printPdf', 'typeset', 'recent', 'openFolderDialog', 'list', 'change', 'askToSave', 'confirm', 'writeRc', 'writeWords',
  'writeDraft', 'readDraft', 'removeDraft', 'grep', 'run', 'scripts', 'glanceAtClipboard', 'writeClipboard', 'foxState', 'foxForget', 'proofread', 'weigh', 'isRefused',
] as const;
const TOLD = [
  'openWindow', 'note', 'keepPlace', 'watch', 'describe', 'frame', 'fullScreen', 'closeWindow', 'stay', 'stop', 'openScriptFolder', 'openLink', 'capsOff', 'contextMenu', 'foxFetch', 'foxCancel', 'foxAsk', 'refuse',
] as const;
const EVENTS = new Set(['fullscreen', 'command', 'close', 'open', 'rc', 'words', 'tree', 'fox-state', 'fox-answer']);

contextBridge.exposeInMainWorld('foxy', {
  platform: process.platform === 'darwin' ? 'mac' : windows ? 'windows' : 'linux',
  ...Object.fromEntries(ASKED.map((name) => [name, ask(name)])),
  ...Object.fromEntries(TOLD.map((name) => [name, tell(name)])),
  readClipboard: () => ipcRenderer.sendSync('foxy:readClipboard'),
  above,
  pathOf: (file: File) => webUtils.getPathForFile(file),
  resolve: (name: string, from?: string) => resolveName(name, home, from, windows),
  on(event: string, listener: (value: never) => void) {
    if (!EVENTS.has(event)) return () => {};
    const heard = (_event: unknown, ...values: unknown[]) => listener(values[0] as never);
    ipcRenderer.on(`foxy:${event}`, heard);
    return () => void ipcRenderer.off(`foxy:${event}`, heard);
  },
} as unknown as FoxyApi);
