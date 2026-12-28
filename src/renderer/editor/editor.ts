// Puts an editor together for one document.
import { defaultKeymap, history, historyKeymap, redo, undo } from '@codemirror/commands';
import { indentUnit } from '@codemirror/language';
import { Compartment, EditorState, Prec, type Extension } from '@codemirror/state';
import { drawSelection, EditorView, keymap, placeholder } from '@codemirror/view';
import { language } from '../../shared/i18n';
import type { DocMeta, Format } from '../../shared/document';
import type { Settings } from '../../shared/options';
import { plain, type Rich } from '../../shared/rich';
import type { Checker } from '../spelling';
import { changesShown } from './changes';
import { inNote } from './clipboard';
import { currentLine, focusOn, typewriterScroll } from './focus';
import { askedAbout } from './grammar';
import { latexMode } from './latex';
import { markdownMode, seePicture, setConceal, type SeePicture } from './markdown';
import { lineNumbering } from './numbers';
import { richText } from './richtext';
import { spellcheck } from './spelling';
import { alike } from './twins';
import { onlyLines, typingKeys, typography } from './typing';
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
  /** What a note in another text says. */
  note?: boolean;
}

const numbers = new Compartment();
const focus = new Compartment();
const typewriter = new Compartment();
const band = new Compartment();
const spelling = new Compartment();
/** Settings and scripts are not spelt like anything. */
const spelt = (checker: Checker, { spell, spelllang }: Settings): Extension => spellcheck(spell ? { checker, tongue: spelllang === 'auto' ? undefined : spelllang, otherwise: language() } : undefined);

export interface EditorHooks {
  settings: () => Settings;
  checker: Checker;
  /** Keys that work in every mode, such as saving. Returns true when it was one of them. */
  key: (event: KeyboardEvent) => boolean;
  changed: (docChanged: boolean) => void;
  /** What a text without form says that it wants to show. */
  picture?: SeePicture;
  /** It shows a text that has an editor already, which knows what can be undone. */
  twin?: boolean;
}

export function createEditor(parent: HTMLElement, content: Content, hooks: EditorHooks): EditorView {
  const settings = hooks.settings();
  const rich = content.format === 'docx';
  const extensions: Extension[] = [
    Prec.highest(EditorView.domEventHandlers({ keydown: (event) => hooks.key(event) })),
    vimMode(),
    mouseModes(() => hooks.settings().clickinsert),
    hooks.twin ? [] : history({ minDepth: 1000 }),
    alike,
    drawSelection({ cursorBlinkRate: 1100 }),
    EditorState.allowMultipleSelections.of(true),
    EditorView.lineWrapping,
    indentUnit.of('  '),
    EditorState.tabSize.of(4),
    rich ? richText(content.rich ?? plain(1), content.meta!) : content.tex ? latexMode(content.hint) : content.code ? [] : markdownMode(settings.conceal),
    rich || content.code ? [] : onlyLines,
    hooks.picture ? seePicture.of(hooks.picture) : [],
    // LaTeX has ways of its own to write dashes and quotation marks.
    content.code || content.tex ? [] : typography(hooks.settings),
    placeholder(content.hint ?? ''),
    content.note ? inNote.of(true) : [],
    typingKeys,
    keymap.of([...historyKeymap, ...defaultKeymap]),
    numbers.of(lineNumbering(settings.number, settings.relativenumber)),
    focus.of(focusOn(settings.focus)),
    typewriter.of(typewriterScroll(settings.typewriter)),
    band.of(currentLine(settings.cursorline)),
    // The browser has a spelling of its own, which knows neither what is text nor what language it is in.
    EditorView.contentAttributes.of({ spellcheck: 'false', autocorrect: 'off', autocapitalize: 'off' }),
    content.code ? [] : spelling.of(spelt(hooks.checker, settings)),
    askedAbout,
    changesShown,
    EditorView.updateListener.of((update) => {
      if (update.docChanged || update.selectionSet || update.transactions.some((tr) => tr.effects.length)) hooks.changed(update.docChanged || update.transactions.some((tr) => tr.isUserEvent('format')));
    }),
  ];
  const view = new EditorView({ parent, state: EditorState.create({ doc: content.text, extensions }) });
  measureByOrdinaryLines(view);
  // The engine starts in normal mode with the cursor on the first character.
  view.focus();
  return view;
}

/**
 * The editor guesses how tall the lines are that it has not drawn, and goes by the first short
 * line that it finds on the screen. If that is a heading, every guess is far off. Then the page
 * jumps, and the numbers in the margin end up beside the wrong lines. So it gets to measure an
 * ordinary line, which it does by itself when there is no short one.
 */
function measureByOrdinaryLines(view: EditorView): void {
  const { docView } = view as unknown as { docView: { tile: object; measureTextSize: () => object } };
  const { measureTextSize } = docView;
  docView.measureTextSize = () => measureTextSize.call(Object.create(docView, { tile: { value: Object.create(docView.tile, { blockTiles: { value: () => undefined } }) } }));
}

export function applySettings(view: EditorView, settings: Settings, checker: Checker): void {
  view.dispatch({
    effects: [
      numbers.reconfigure(lineNumbering(settings.number, settings.relativenumber)),
      focus.reconfigure(focusOn(settings.focus)),
      typewriter.reconfigure(typewriterScroll(settings.typewriter)),
      band.reconfigure(currentLine(settings.cursorline)),
      ...(spelling.get(view.state) ? [spelling.reconfigure(spelt(checker, settings))] : []),
    ],
  });
  setConceal(view, settings.conceal);
  // The size of the text changes through CSS, so the editor has to measure again.
  view.requestMeasure();
}

export { redo, undo };
