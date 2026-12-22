// The system's own menu. On a Mac it is always at the top of the screen; elsewhere it is not
// shown, since the window has a menu of its own.
import { app, Menu, shell, type MenuItemConstructorOptions } from 'electron';

export function buildMenu(act: (id: string) => void, recent: () => void): Menu {
  const mac = process.platform === 'darwin';
  const item = (label: string, id: string, accelerator?: string): MenuItemConstructorOptions => ({ label, accelerator, registerAccelerator: mac, click: () => act(id) });
  const line: MenuItemConstructorOptions = { type: 'separator' };
  const template: MenuItemConstructorOptions[] = [
    {
      label: 'Foxy Word',
      submenu: [
        { label: 'Om Foxy Word', role: 'about' }, line, item('Inställningar …', 'settings', 'CmdOrCtrl+,'), line,
        ...(mac ? ([{ label: 'Tjänster', role: 'services' }, line, { label: 'Göm Foxy Word', role: 'hide' }, { label: 'Göm övriga', role: 'hideOthers' }, { label: 'Visa alla', role: 'unhide' }, line] as MenuItemConstructorOptions[]) : []),
        { label: 'Avsluta Foxy Word', role: 'quit' },
      ],
    },
    {
      label: 'Arkiv',
      submenu: [
        item('Nytt dokument', 'new', 'CmdOrCtrl+N'), item('Nytt fönster', 'new-window', 'CmdOrCtrl+Shift+N'), item('Öppna …', 'open', 'CmdOrCtrl+O'),
        ...(mac ? [{ label: 'Senaste', role: 'recentDocuments', submenu: [{ label: 'Töm listan', role: 'clearRecentDocuments' }] } as MenuItemConstructorOptions] : [{ label: 'Senaste', click: recent }]),
        item('Visa filer', 'files', 'CmdOrCtrl+Shift+E'), line,
        item('Spara', 'save', 'CmdOrCtrl+S'), item('Spara som …', 'save-as', 'CmdOrCtrl+Shift+S'), item('Exportera som PDF …', 'export-pdf'), line,
        { label: 'Stäng', role: 'close' },
      ],
    },
    {
      label: 'Redigera',
      submenu: [
        item('Ångra', 'undo', 'CmdOrCtrl+Z'), item('Gör om', 'redo', 'CmdOrCtrl+Shift+Z'), line,
        { label: 'Klipp ut', role: 'cut' }, { label: 'Kopiera', role: 'copy' }, { label: 'Klistra in', role: 'paste' }, item('Markera allt', 'select-all', 'CmdOrCtrl+A'), line,
        item('Sök', 'search', 'CmdOrCtrl+F'), item('Räkna ord', 'count'),
      ],
    },
    {
      label: 'Format',
      submenu: [
        item('Fet', 'bold', 'CmdOrCtrl+B'), item('Kursiv', 'italic', 'CmdOrCtrl+I'), item('Understruken', 'underline', 'CmdOrCtrl+U'), item('Genomstruken', 'strike'), item('Överstruken', 'highlight'), line,
        item('Rubrik', 'h1'), item('Mellanrubrik', 'h2'), item('Underrubrik', 'h3'), item('Brödtext', 'body'), item('Citat', 'quote'), item('Punktlista', 'bullet'), item('Numrerad lista', 'number'), line,
        item('Typsnitt …', 'font'), item('Indrag eller blankrad', 'indent-style'), item('Sidbrytning', 'page-break', 'CmdOrCtrl+Enter'), line, item('Kör skript …', 'scripts'),
      ],
    },
    {
      label: 'Visa',
      submenu: [
        item('Större text', 'zoom-in', 'CmdOrCtrl+Plus'), item('Mindre text', 'zoom-out', 'CmdOrCtrl+-'), item('Vanlig storlek', 'zoom-reset', 'CmdOrCtrl+0'), line,
        item('Byt tema', 'theme'), item('Fokus', 'focus'), { label: 'Helskärm', role: 'togglefullscreen' },
      ],
    },
    ...(mac ? [{ label: 'Fönster', role: 'windowMenu', submenu: [{ label: 'Minimera', role: 'minimize' }, { label: 'Zooma', role: 'zoom' }, line, { label: 'Visa överst', role: 'front' }] } as MenuItemConstructorOptions] : []),
    {
      label: 'Hjälp', role: 'help',
      submenu: [item('Fråga räven', 'fox', 'F1'), { label: 'Foxy Word på GitHub', click: () => void shell.openExternal('https://github.com/bergsans/foxy-word') }],
    },
  ];
  app.setAboutPanelOptions({ applicationName: 'Foxy Word', applicationVersion: app.getVersion(), copyright: 'Fri programvara under MIT-licensen. Gör vad du vill med den.' });
  return Menu.buildFromTemplate(template);
}
