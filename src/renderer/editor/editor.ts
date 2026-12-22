// Puts an editor together for one document.
import { defaultKeymap, history, historyKeymap, redo, undo } from '@codemirror/commands';
import { indentUnit } from '@codemirror/language';
import { Compartment, EditorState, Prec, type Extension } from '@codemirror/state';
import { drawSelection, EditorView, keymap } from '@codemirror/view';
import type { DocMeta, Format } from '../../shared/document';
import type { Settings } from '../../shared/options';
import { plain, type Rich } from '../../shared/rich';
import { richClipboard } from './clipboard';
import { focusOn, typewriterScroll } from './focus';
import { markdownMode, setConceal } from './markdown';
import { lineNumbering } from './numbers';
import { richText } from './richtext';
import { typingKeys, typography } from './typing';
import { vimMode } from './vim';

export interface Content {
  format: Format;
  text: string;
  rich?: Rich;
  meta?: DocMeta;
}

const numbers = new Compartment();
const focus = new Compartment();
const typewriter = new Compartment();
const spelling = new Compartment();

const spellcheck = (on: boolean): Extension => EditorView.contentAttributes.of({ spellcheck: String(on), lang: 'sv', autocapitalize: 'off' });

export interface EditorHooks {
  settings: () => Settings;
  /** Keys that work in every mode, such as saving. Returns true when it was one of them. */
  key: (event: KeyboardEvent) => boolean;
  changed: (docChanged: boolean) => void;
}

export function createEditor(parent: HTMLElement, content: Content, hooks: EditorHooks): EditorView {
  const settings = hooks.settings();
  const rich = content.format === 'docx';
  const extensions: Extension[] = [
    Prec.highest(EditorView.domEventHandlers({ keydown: (event) => hooks.key(event) })),
    vimMode(),
    history({ minDepth: 1000 }),
    drawSelection({ cursorBlinkRate: 1100 }),
    EditorState.allowMultipleSelections.of(true),
    EditorView.lineWrapping,
    indentUnit.of('  '),
    EditorState.tabSize.of(4),
    rich ? [richText(content.rich ?? plain(1), content.meta!), richClipboard] : markdownMode(settings.conceal),
    typography(hooks.settings),
    typingKeys,
    keymap.of([...historyKeymap, ...defaultKeymap]),
    numbers.of(lineNumbering(settings.number, settings.relativenumber)),
    focus.of(focusOn(settings.focus)),
    typewriter.of(typewriterScroll(settings.typewriter)),
    spelling.of(spellcheck(settings.spell)),
    EditorView.updateListener.of((update) => {
      if (update.docChanged || update.selectionSet || update.transactions.some((tr) => tr.effects.length)) hooks.changed(update.docChanged || update.transactions.some((tr) => tr.isUserEvent('format')));
    }),
  ];
  const view = new EditorView({ parent, state: EditorState.create({ doc: content.text, extensions }) });
  // The engine starts in normal mode with the cursor on the first character.
  view.focus();
  return view;
}

export function applySettings(view: EditorView, settings: Settings): void {
  view.dispatch({
    effects: [
      numbers.reconfigure(lineNumbering(settings.number, settings.relativenumber)),
      focus.reconfigure(focusOn(settings.focus)),
      typewriter.reconfigure(typewriterScroll(settings.typewriter)),
      spelling.reconfigure(spellcheck(settings.spell)),
    ],
  });
  setConceal(view, settings.conceal);
  // The size of the text changes through CSS, so the editor has to measure again.
  view.requestMeasure();
}

export { redo, undo };
