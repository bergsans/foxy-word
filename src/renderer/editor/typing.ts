// What happens while you type: typographic signs, shortcuts at the start of a
// paragraph, and Enter, Tab and Backspace in lists.
import { insertNewlineAndIndent } from '@codemirror/commands';
import { syntaxTree } from '@codemirror/language';
import { EditorSelection, EditorState, StateEffect, StateField, type ChangeSpec, type Extension } from '@codemirror/state';
import { EditorView, keymap, type Command, type KeyBinding } from '@codemirror/view';
import { language, type Language } from '../../shared/i18n';
import { tongueIn } from '../../shared/tongue';
import { BODY, SOFT_BREAK, type Para } from '../../shared/rich';
import type { Settings } from '../../shared/options';
import { isTex, nextItem } from './latex';
import { insertNewlineContinueMarkup } from './markdown';
import { isRich, paraAt, patchRich, setParas } from './richtext';

/** True while the engine is in insert mode. Set from vim.ts. */
let inserting: (view: EditorView) => boolean = () => true;
/** What the engine keeps of what is typed, for the full stop: takes away the last letters, and adds others. Set from vim.ts. */
let retype: (gone: number, come?: string) => void = () => {};
export const useEngine = (check: typeof inserting, write: typeof retype): void => void ([inserting, retype] = [check, write]);
export const isInserting = (view: EditorView): boolean => inserting(view);

// ---------------------------------------------------------------- typographic signs

interface Improved {
  /** Where the improved sign ends, and what was really typed. */
  at: number;
  nice: string;
  typed: string;
}
const improved = StateEffect.define<Improved>();
/** The last improvement, for as long as the cursor stays right after it. */
const lastImproved = StateField.define<Improved | null>({
  create: () => null,
  update(value, tr) {
    for (const effect of tr.effects) if (effect.is(improved)) return effect.value;
    return tr.docChanged || tr.selection ? null : value;
  },
});

function inCode(state: EditorState, pos: number): boolean {
  if (isRich(state)) return paraAt(state, pos).style === 'code';
  for (let node = syntaxTree(state).resolveInner(pos, -1); node.parent; node = node.parent)
    if (/Code|HTML|URL|Frontmatter|LinkMark|Comment/.test(node.name)) return true;
  return false;
}

/** Decides what a typed character should become, given what stands before it. */
export function improve(before: string, typed: string, quotes: Language, markdown: boolean): { remove: number; insert: string } | undefined {
  const opening = !before || /[\s([{–—“‘/-]$/.test(before);
  if (typed === '"') return { remove: 0, insert: quotes === 'sv' ? '”' : opening ? '“' : '”' };
  if (typed === "'") return { remove: 0, insert: quotes === 'sv' ? '’' : opening ? '‘' : '’' };
  if (typed === '.' && /(?:^|[^.])\.\.$/.test(before)) return { remove: 2, insert: '…' };
  // In Markdown a line of hyphens is a rule, or a part of a table, so there have to be words before them.
  if (typed === '-' && /[^-]-$/.test(before) && (!markdown || /[^\s|:-]/.test(before))) return { remove: 1, insert: '–' };
  if (typed === '-' && /–$/.test(before)) return { remove: 1, insert: '—' };
  return undefined;
}

/** The language of the text, or that of the program while there is hardly any text. */
const tongueOf = (state: EditorState): Language => ({ 'sv-SE': 'sv', 'en-GB': 'en' } as Record<string, Language>)[tongueIn(state.sliceDoc(0, 5000), 2)?.locale ?? ''] ?? language();

export function typography(settings: () => Settings): Extension {
  return [
    lastImproved,
    EditorView.inputHandler.of((view, from, to, text) => {
      const { typography: on, quotes } = settings();
      if (!on || text.length !== 1 || !inserting(view) || view.composing || view.state.selection.ranges.length > 1) return false;
      if (inCode(view.state, from)) return false;
      const line = view.state.doc.lineAt(from);
      const better = improve(line.text.slice(0, from - line.from), text, quotes === 'auto' ? tongueOf(view.state) : quotes, !isRich(view.state));
      if (!better) return false;
      const start = from - better.remove;
      const at = start + better.insert.length;
      retype(better.remove);
      view.dispatch({
        changes: { from: start, to, insert: better.insert },
        selection: { anchor: at },
        effects: improved.of({ at, nice: better.insert, typed: view.state.sliceDoc(start, from) + text }),
        userEvent: 'input.type',
        scrollIntoView: true,
      });
      return true;
    }),
  ];
}

/** Backspace right after an improvement gives back what was typed. */
const unimprove: Command = (view) => {
  const last = view.state.field(lastImproved, false);
  if (!last || !inserting(view) || view.state.selection.main.head !== last.at || !view.state.selection.main.empty) return false;
  const from = last.at - last.nice.length;
  retype(last.nice.length);
  view.dispatch({
    changes: { from, to: last.at, insert: last.typed },
    selection: { anchor: from + last.typed.length },
    userEvent: 'input.type',
  });
  // The engine keeps the key as well, and that takes a letter away when it is repeated.
  retype(0, ' ');
  return true;
};

// ---------------------------------------------------------------- shortcuts in DOC

const SHORTCUTS: [RegExp, (match: RegExpExecArray) => Para][] = [
  [/^(#{1,3})$/, (m) => ({ style: `h${m[1].length}` as Para['style'] })],
  [/^>$/, () => ({ style: 'quote' })],
  [/^[-*]$/, () => ({ style: 'body', list: 'bullet' })],
  [/^1[.)]$/, () => ({ style: 'body', list: 'number' })],
];

/** `# ` and `- ` at the start of a paragraph do in DOC what they mean in Markdown. */
const paragraphShortcuts = EditorView.inputHandler.of((view, from, to, text) => {
  if (text !== ' ' || from !== to || !inserting(view) || !isRich(view.state)) return false;
  const line = view.state.doc.lineAt(from);
  if (paraAt(view.state, from) !== BODY) return false;
  const typed = line.text.slice(0, from - line.from);
  for (const [pattern, make] of SHORTCUTS) {
    const match = pattern.exec(typed);
    if (!match) continue;
    retype(typed.length);
    view.dispatch({
      changes: { from: line.from, to: from },
      selection: { anchor: line.from },
      effects: patchRich.of({ from: line.from, to: line.from, spans: [], lines: [make(match)] }),
      userEvent: 'format.paragraph',
    });
    return true;
  }
  return false;
});

// ---------------------------------------------------------------- Enter, Tab, Backspace

const here = (view: EditorView) => {
  const { main } = view.state.selection;
  const line = view.state.doc.lineAt(main.head);
  return { line, para: paraAt(view.state, main.head), ranges: [{ from: main.from, to: main.to }], atStart: main.empty && main.head === line.from };
};

const enter: Command = (view) => {
  if (!inserting(view)) return false;
  if (!isRich(view.state)) return (isTex(view.state) ? nextItem(view) : insertNewlineContinueMarkup(view)) || insertNewlineAndIndent(view);
  const { line, para, ranges } = here(view);
  if (!line.length && (para.list || para.style !== 'body' || para.level)) {
    // Enter on an empty item steps out of the list, one level at a time.
    setParas(view, ranges, (p) => (p.list && p.level ? { ...p, level: p.level - 1 } : BODY));
    return true;
  }
  view.dispatch(view.state.replaceSelection('\n'), { scrollIntoView: true, userEvent: 'input.type' });
  return true;
};

/** A line break inside a paragraph. There are no empty rows in one: after such a row a new paragraph begins. */
const softBreak: Command = (view) => {
  if (!inserting(view)) return false;
  const { state } = view;
  let again = false;
  const change = state.changeByRange(({ from, to }) => {
    const before = state.sliceDoc(state.doc.lineAt(from).from, from);
    const empty = !before || before.endsWith(SOFT_BREAK);
    const soft = isRich(state) && (!empty || !!paraAt(state, from).list);
    // The line break that is there already becomes a real one too.
    const twice = isRich(state) && !soft && !!before;
    const [start, insert] = [twice ? from - 1 : from, soft ? SOFT_BREAK : twice ? '\n\n' : '\n'];
    again ||= twice;
    return { changes: { from: start, to, insert }, range: EditorSelection.cursor(start + insert.length) };
  });
  if (again) retype(1);
  view.dispatch(change, { scrollIntoView: true, userEvent: 'input.type' });
  return true;
};

/**
 * A text without form has nothing but lines. What is a line break inside a paragraph in a Word
 * document, or in another program, ends a line there. Otherwise it only looks like several.
 */
export const onlyLines = EditorState.transactionFilter.of((tr) => {
  if (!tr.docChanged) return tr;
  const found: ChangeSpec[] = [];
  tr.changes.iterChanges((_from, _to, at, _end, inserted) => {
    for (const { index } of inserted.toString().matchAll(/[\u2028\u2029]/g)) found.push({ from: at + index, to: at + index + 1, insert: '\n' });
  });
  return found.length ? [tr, { changes: found, sequential: true }] : tr;
});

const shiftLevel = (by: 1 | -1): Command => (view) => {
  if (!inserting(view)) return false;
  const { state } = view;
  if (isRich(state)) {
    const { para, ranges, atStart } = here(view);
    if (para.list || atStart || (by < 0 && para.level)) {
      setParas(view, ranges, (p) => ({ ...p, level: Math.max(0, Math.min(8, (p.level ?? 0) + by)), numId: undefined }));
      return true;
    }
    if (by > 0) view.dispatch(state.replaceSelection('\t'), { userEvent: 'input.type' });
    return true;
  }
  const line = state.doc.lineAt(state.selection.main.head);
  if (/^\s*([-*+]|\d+[.)])\s/.test(line.text)) {
    if (by > 0) view.dispatch({ changes: { from: line.from, insert: '  ' }, userEvent: 'input.indent' });
    else view.dispatch({ changes: { from: line.from, to: line.from + /^( {0,2}|\t)/.exec(line.text)![0].length }, userEvent: 'delete.dedent' });
    return true;
  }
  if (by > 0) view.dispatch(state.replaceSelection('  '), { userEvent: 'input.type' });
  return true;
};

const backspace: Command = (view) => {
  if (unimprove(view)) return true;
  if (!inserting(view) || !isRich(view.state)) return false;
  const { para, ranges, atStart } = here(view);
  if (!atStart || para === BODY || (para.style === 'body' && !para.list && !para.level)) return false;
  // First take away what the paragraph is, and only then join it with the one above.
  setParas(view, ranges, (p) => (p.level ? { ...p, level: p.level - 1 } : p.list ? { ...p, list: undefined, numId: undefined, styleId: undefined } : { ...p, style: 'body', styleId: undefined }));
  return true;
};

const keys: KeyBinding[] = [
  { key: 'Enter', run: enter, shift: softBreak },
  { key: 'Tab', run: shiftLevel(1), shift: shiftLevel(-1) },
  { key: 'Backspace', run: backspace },
];

export const typingKeys: Extension = [paragraphShortcuts, keymap.of(keys)];
export { setParas };
