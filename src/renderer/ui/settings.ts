// The settings, all of them, from the table in options.ts. Every change is written to foxyrc
// at once, so the dialog and the file never disagree.
import { locale, t } from '../../shared/i18n';
import { choiceLabel, helpOf, labelOf, OPTION_GROUPS, OPTIONS, placeholderOf, writeSet, type OptionDef, type OptionName, type OptionValue, type Settings } from '../../shared/options';
import { h } from './dom';
import { modal } from './modal';

export interface SettingsHost {
  settings(): Settings;
  change(name: OptionName, value: OptionValue): void;
  chooseFont(name: 'docfont' | 'mdfont'): void;
  editRc(): void;
  closed(): void;
}

export function settingsWindow(host: SettingsHost): void {
  const view = modal('settings', t('settings.title'), { onClose: host.closed });
  const control = (option: OptionDef, code: HTMLElement): HTMLElement => {
    const label = labelOf(option.name);
    const value = () => host.settings()[option.name] as OptionValue;
    const set = (next: OptionValue) => {
      host.change(option.name, next);
      code.textContent = `set ${writeSet(option.name, value())}`;
    };
    code.textContent = `set ${writeSet(option.name, value())}`;
    if (option.type === 'bool') {
      const button = h('button.toggle', { role: 'switch', 'aria-label': label });
      const draw = () => {
        button.setAttribute('aria-checked', String(value()));
        button.textContent = t(value() ? 'settings.on' : 'settings.off');
      };
      button.onclick = () => {
        set(!value());
        draw();
      };
      draw();
      return button;
    }
    if (option.type === 'choice') {
      const group = h('div.choices', { role: 'radiogroup', 'aria-label': label });
      const draw = () => group.replaceChildren(...option.choices.map((choice) =>
        h('button.choice', { role: 'radio', 'aria-checked': String(value() === choice), onclick: () => { set(choice); draw(); } }, choiceLabel(option.name, choice))));
      draw();
      return group;
    }
    if (option.type === 'number') {
      const shown = h('span.amount');
      const step = (by: number) => h('button.step', { 'aria-label': t(by < 0 ? 'settings.less' : 'settings.more'), onclick: () => {
        const next = Math.round(((value() as number) + by * option.step) * 100) / 100;
        set(Math.max(option.min, Math.min(option.max, next)));
        draw();
      } }, by < 0 ? '−' : '+');
      const draw = () => (shown.textContent = (value() as number).toLocaleString(locale()));
      draw();
      return h('div.number', { 'aria-label': label }, step(-1), shown, step(1));
    }
    if (option.font) return h('button.choice.is-font', { onclick: () => host.chooseFont(option.name as 'docfont' | 'mdfont') }, String(value()));
    return h('input.text', { type: 'text', value: String(value()), placeholder: placeholderOf(option), spellcheck: false, 'aria-label': label, onchange: (event: Event) => set((event.target as HTMLInputElement).value.trim()) });
  };
  view.body.append(
    h('div.settings', { tabIndex: 0 }, OPTION_GROUPS.map((group) => [
      h('h2', null, t(`settings.groups.${group}`)),
      ...OPTIONS.filter((option) => option.group === group).map((option) => {
        const code = h('code.setting-code');
        return h('div.setting', null, h('div.setting-words', null, h('span.setting-label', null, labelOf(option.name)), h('span.setting-help', null, helpOf(option.name))), control(option, code), code);
      }),
    ])),
    h('footer.modal-foot', null, `${t('settings.foot')} `, h('button.word', { onclick: () => { view.close(); host.editRc(); } }, t('settings.openFile'))));
  view.body.querySelector<HTMLElement>('.settings')?.focus();
}
