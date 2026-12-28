// The system's own menu. On a Mac it is always at the top of the screen; elsewhere it is not
// shown, since the window has a menu of its own.
import { app, Menu, shell, type MenuItemConstructorOptions } from 'electron';
import { t } from '../shared/i18n';

export function buildMenu(act: (id: string) => void, recent: () => void): Menu {
  const mac = process.platform === 'darwin';
  const item = (label: string, id: string, accelerator?: string): MenuItemConstructorOptions => ({ label, accelerator, registerAccelerator: mac, click: () => act(id) });
  const line: MenuItemConstructorOptions = { type: 'separator' };
  const template: MenuItemConstructorOptions[] = [
    {
      label: 'Foxy Word',
      submenu: [
        { label: t('bar.about'), role: 'about' }, line, item(t('bar.settings'), 'settings', 'CmdOrCtrl+,'), line,
        ...(mac ? ([{ label: t('bar.services'), role: 'services' }, line, { label: t('bar.hide'), role: 'hide' }, { label: t('bar.hideOthers'), role: 'hideOthers' }, { label: t('bar.showAll'), role: 'unhide' }, line] as MenuItemConstructorOptions[]) : []),
        { label: t('bar.quit'), role: 'quit' },
      ],
    },
    {
      label: t('bar.file'),
      submenu: [
        item(t('bar.new'), 'new', 'CmdOrCtrl+N'), item(t('bar.newWindow'), 'new-window', 'CmdOrCtrl+Shift+N'), item(t('bar.open'), 'open', 'CmdOrCtrl+O'),
        ...(mac ? [{ label: t('bar.recent'), role: 'recentDocuments', submenu: [{ label: t('bar.clearRecent'), role: 'clearRecentDocuments' }] } as MenuItemConstructorOptions] : [{ label: t('bar.recent'), click: recent }]),
        item(t('bar.showFiles'), 'files', 'CmdOrCtrl+Shift+E'), line,
        item(t('bar.save'), 'save', 'CmdOrCtrl+S'), item(t('bar.saveAs'), 'save-as', 'CmdOrCtrl+Shift+S'), item(t('bar.pdf'), 'export-pdf'), line,
        item(t('bar.closeTab'), 'close-tab', 'CmdOrCtrl+W'), { label: t('bar.close'), role: 'close', accelerator: 'CmdOrCtrl+Shift+W' },
      ],
    },
    {
      label: t('bar.edit'),
      submenu: [
        item(t('bar.undo'), 'undo', 'CmdOrCtrl+Z'), item(t('bar.redo'), 'redo', 'CmdOrCtrl+Shift+Z'), line,
        { label: t('bar.cut'), role: 'cut' }, { label: t('bar.copy'), role: 'copy' }, { label: t('bar.paste'), role: 'paste' }, { label: t('bar.pastePlain'), role: 'pasteAndMatchStyle', accelerator: 'CmdOrCtrl+Shift+V' }, item(t('bar.selectAll'), 'select-all', 'CmdOrCtrl+A'), line,
        item(t('bar.find'), 'search', 'CmdOrCtrl+F'), item(t('bar.count'), 'count'), line, item(t('bar.lookUp'), 'look-up'), item(t('bar.grammar'), 'grammar', 'CmdOrCtrl+Shift+G'),
      ],
    },
    {
      label: t('bar.format'),
      submenu: [
        item(t('menu.items.bold'), 'bold', 'CmdOrCtrl+B'), item(t('menu.items.italic'), 'italic', 'CmdOrCtrl+I'), item(t('menu.items.underline'), 'underline', 'CmdOrCtrl+U'), item(t('menu.items.strike'), 'strike'), item(t('menu.items.highlight'), 'highlight'), line,
        item(t('menu.items.h1'), 'h1'), item(t('menu.items.h2'), 'h2'), item(t('menu.items.h3'), 'h3'), item(t('menu.items.body'), 'body'), item(t('menu.items.quote'), 'quote'), item(t('bar.bulletList'), 'bullet'), item(t('bar.numberedList'), 'number'), item(t('bar.note'), 'note', 'CmdOrCtrl+Alt+F'), line,
        ...(['left', 'center', 'right', 'justify'] as const).map((align, i) => item(t(`menu.items.align-${align}`), `align-${align}`, mac ? `Cmd+${'LERJ'[i]}` : undefined)), line,
        item(t('bar.picture'), 'picture'), item(t('bar.font'), 'font'), item(t('bar.indentStyle'), 'indent-style'), item(t('bar.pageBreak'), 'page-break', 'CmdOrCtrl+Enter'), line, item(t('bar.script'), 'scripts'),
      ],
    },
    {
      label: t('bar.view'),
      submenu: [
        item(t('bar.larger'), 'zoom-in', 'CmdOrCtrl+Plus'), item(t('bar.smaller'), 'zoom-out', 'CmdOrCtrl+-'), item(t('bar.usualSize'), 'zoom-reset', 'CmdOrCtrl+0'), line,
        item(t('bar.beside'), 'pdf'), item(t('bar.split'), 'split'), item(t('bar.nextTheme'), 'theme'), item(t('menu.items.focus'), 'focus'), item(t('menu.items.spell'), 'spell'), { label: t('menu.items.fullscreen'), role: 'togglefullscreen' },
      ],
    },
    ...(mac ? [{ label: t('bar.window'), role: 'windowMenu', submenu: [{ label: t('bar.minimize'), role: 'minimize' }, { label: t('bar.zoom'), role: 'zoom' }, line, item(t('bar.nextTab'), 'next-tab', 'Ctrl+Tab'), item(t('bar.previousTab'), 'previous-tab', 'Ctrl+Shift+Tab'), line, { label: t('bar.front'), role: 'front' }] } as MenuItemConstructorOptions] : []),
    {
      label: t('bar.help'), role: 'help',
      submenu: [item(t('start.fox'), 'fox', 'F1'), { label: t('bar.website'), click: () => void shell.openExternal('https://github.com/bergsans/foxy-word') }],
    },
  ];
  app.setAboutPanelOptions({ applicationName: 'Foxy Word', applicationVersion: app.getVersion(), copyright: t('bar.licence') });
  return Menu.buildFromTemplate(template);
}
