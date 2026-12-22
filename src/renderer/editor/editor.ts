// Puts an editor together for one document.
import { defaultKeymap, history, historyKeymap, redo, undo } from '@codemirror/commands';
import { indentUnit } from '@codemirror/language';
import { Compartment, EditorState, Prec, type Extension } from '@codemirror/state';
import { drawSelection, EditorView, keymap, placeholder } from '@codemirror/view';
import { language } from '../../shared/i18n';
import type { DocMeta, Format } from '../../shared/document';
import type { Settings } from '../../shared/options';
import { plain, type Rich } from '../../shared/rich';
import { richClipboard } from './clipboard';
import { currentLine, focusOn, typewriterScroll } from './focus';
import { latexMode } from './latex';
import { markdownMode, setConceal } from './markdown';
import { lineNumbering } from './numbers';
import { richText } from './richtext';
import { typingKeys, typography } from './typing';
import { mouseModes, vimMode } from './vim';

export interface Content {
  format: Format;
  /** A settings file, a script or some other text that is not Markdown. */
  code?: boolean;
  /** LaTeX. */
  tex?: boolean;
  text: string;
  rich?: Rich;
  meta?: DocMeta;
  /** Shown while the document is empty. */
  hint?: string;
}

const numbers = new Compartment();
const focus = new Compartment();
const typewriter = new Compartment();
const band = new Compartment();
const spelling = new Compartment();

const spellcheck = (on: boolean): Extension => EditorView.contentAttributes.of({ spellcheck: String(on), lang: language(), autocapitalize: 'off' });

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
    mouseModes(() => hooks.settings().clickinsert),
    history({ minDepth: 1000 }),
    drawSelection({ cursorBlinkRate: 1100 }),
    EditorState.allowMultipleSelections.of(true),
    EditorView.lineWrapping,
    indentUnit.of('  '),
    EditorState.tabSize.of(4),
    rich ? [richText(content.rich ?? plain(1), content.meta!), richClipboard] : content.tex ? latexMode(content.hint) : content.code ? [] : markdownMode(settings.conceal),
    // LaTeX has ways of its own to write dashes and quotation marks.
    content.code || content.tex ? [] : typography(hooks.settings),
    placeholder(content.hint ?? ''),
    typingKeys,
    keymap.of([...historyKeymap, ...defaultKeymap]),
    numbers.of(lineNumbering(settings.number, settings.relativenumber)),
    focus.of(focusOn(settings.focus)),
    typewriter.of(typewriterScroll(settings.typewriter)),
    band.of(currentLine(settings.cursorline)),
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
      band.reconfigure(currentLine(settings.cursorline)),
      spelling.reconfigure(spellcheck(settings.spell)),
    ],
  });
  setConceal(view, settings.conceal);
  // The size of the text changes through CSS, so the editor has to measure again.
  view.requestMeasure();
}

export { redo, undo };
