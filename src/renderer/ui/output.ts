// What a command has to say, in a window of its own under the text. The name has a plus in
// front, as Acme's windows for output have.
import { t } from '../../shared/i18n';
import { h } from './dom';

export class Output {
  readonly dom: HTMLElement;
  private readonly title = h('span.out-title');
  private readonly body = h('pre.out-body', { tabIndex: 0 });
  private text = '';
  private stop: (() => void) | undefined;
  private readonly stopWord: HTMLElement;

  constructor(private readonly insert: (text: string) => void, private readonly copy: (text: string) => void, private readonly closed: () => void) {
    this.stopWord = h('button.word', { onclick: () => this.stop?.(), tabIndex: -1 }, t('output.stop'));
    this.dom = h('section.out', { hidden: true, 'aria-label': t('output.title') },
      h('header.out-tag', null, h('span.out-name', null, `+${t('output.title')}`), this.title,
        this.stopWord,
        h('button.word', { onclick: () => { this.insert(this.text); this.hide(); }, tabIndex: -1 }, t('output.insert')),
        h('button.word', { onclick: () => this.copy(this.text), tabIndex: -1 }, t('output.copy')),
        h('button.word', { onclick: () => this.hide(), tabIndex: -1 }, h('kbd', null, 'esc'), t('dialog.close'))),
      this.body);
  }

  get isOpen(): boolean {
    return !this.dom.hidden;
  }
  /** Before the answer has come. */
  wait(command: string, stop: () => void): void {
    this.stop = stop;
    this.stopWord.hidden = false;
    this.title.textContent = command;
    this.body.replaceChildren(h('span.out-soft', null, t('output.running')));
    this.dom.hidden = false;
  }
  show(command: string, stdout: string, stderr: string, code: number | null): void {
    this.stopWord.hidden = true;
    this.text = stdout.replace(/\n$/, '');
    this.title.textContent = command + (code ? `  ${t('output.code', { code })}` : '');
    this.body.replaceChildren(this.text || stderr ? this.text : h('span.out-soft', null, t('output.empty')));
    if (stderr.trim()) this.body.append(h('span.out-error', null, `${this.text ? '\n' : ''}${stderr.replace(/\n$/, '')}`));
    this.dom.hidden = false;
    this.body.scrollTop = 0;
  }
  hide(): void {
    if (this.dom.hidden) return;
    this.dom.hidden = true;
    this.closed();
  }
}
