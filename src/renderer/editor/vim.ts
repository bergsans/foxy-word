// Vim. The engine is @replit/codemirror-vim; this file teaches it about writing:
// formatting operators, paragraphs, Swedish keys, scripts, and our own commands.
import { CodeMirror, getCM, Vim, vim } from '@replit/codemirror-vim';
import { redo, undo } from '@codemirror/commands';
import { EditorSelection, EditorState, findClusterBreak, Prec, Transaction, type Extension } from '@codemirror/state';
import { EditorView, ViewPlugin } from '@codemirror/view';
import type { Mapping } from '../../shared/foxyrc';
import { anyQuotes } from '../../shared/grep';
import { t } from '../../shared/i18n';
import type { Settings } from '../../shared/options';
import { cut, OBJECT, type Slice } from '../../shared/rich';
import { noteNumbers } from '../formats/notes';
import { changesIn } from './changes';
import type { Spot } from './clipboard';
import { margins, paragraphLines } from './focus';
import { formatterFor, type InlineStyle } from './format';
import { isTex, nextItem } from './latex';
import { insertNewlineContinueMarkup } from './markdown';
import { noteAt } from './notes';
import { headingsOf } from './outline';
import { isRich, metaField, registerFlag, remember, richField, takeDeleted } from './richtext';
import { ownerOf } from './twins';
import { nextWrong } from './spelling';
import { useEngine } from './typing';

export type Mode = 'normal' | 'insert' | 'visual' | 'visual line' | 'visual block' | 'replace';

/** What the commands need from the rest of the program. */
export interface VimHost {
  settings(): Settings;
  /** Runs something from the menu, by its id. */
  act(id: string): void;
  command: {
    write(name: string, force: boolean): Promise<boolean>;
    writeAll(): Promise<boolean>;
    /** `all`: every file that is open, and the window with them. */
    quit(force: boolean, all?: boolean): void;
    edit(name: string, force: boolean): void;
    fresh(): void;
    /** To another file: so many steps to the right, or `at` a place in the row, counted from 0, or from the end when it is negative. */
    turn(by: number, at?: number): void;
    /** To the file with this name or number. */
    buffer(name: string): void;
    /** Shows what is open. */
    list(): void;
    close(name: string, force: boolean): void;
    closeOthers(force: boolean): void;
    /** Another text beside this one. Without a name it is the same one once more, and `fresh` is one that is new. */
    split(name: string, fresh?: boolean): void;
    /** What is beside the text goes away, and if there is nothing there, the other files that are open. */
    only(force: boolean): void;
    /** To a place in another text. */
    jump(view: EditorView, at: number): void;
    read(name: string): void;
    /** Puts in a picture from a file, or one that somebody chooses when there is no name. `50%` is how wide the one at the cursor is to be. */
    picture(name: string): void;
    set(args: string): void;
    /** Lines are counted from 1. Without lines the command stands on its own. */
    shell(command: string, use: 'replace' | 'show' | 'insert', lines?: { first: number; last: number }): void;
    script(name: string, lines?: { first: number; last: number }): void;
    export(name: string, force: boolean): void;
    make(): void;
    ask(question: string): void;
    say(message: string): void;
    /** Goes through the grammar, of these lines or of everything. `again`: also what somebody has said no to. */
    grammar(lines: { first: number; last: number } | undefined, again: boolean): void;
    /** Searches every text in the folder, and goes between the places that were found. */
    grep(line: string): void;
    hits: { show(): void; step(by: number): void; go(at: number): void };
    /** The paragraph changes places with the ones after it, or before it when it is negative. */
    move(steps: number): void;
    /** There is no misspelt word to go to. */
    nothingWrong(): void;
    /** Suggestions for the word at the cursor, or one of them at once, counted from 1. */
    correct(which?: number): void;
    /** The word at the cursor is right, wrong, or up to the lists again. */
    learn(as: 'right' | 'wrong', back: boolean): void;
  };
  /** Tab on the command line, or Shift+Tab, and nothing when somebody has done something else. */
  complete(input: HTMLInputElement, by?: 1 | -1): void;
  /** Something has been copied, cut or taken away. */
  copied(what: Taken): void;
  /**
   * Something is about to be put in from Vim's first register, or from the computer's clipboard. They
   * get what they are to hold for that. `spot`: where it goes. `lines`: where whole lines go.
   */
  provide(view: EditorView, computers: boolean, spot: Spot, lines?: Spot): void;
  /** Vim's first register has something of its own now. */
  aside(): void;
  changed(): void;
  /** Which version of the program this is. */
  version(): string;
}

/** What Vim has copied or cut. */
export interface Taken {
  view: EditorView | undefined;
  text: string;
  /** The same with its form, in a Word document. */
  slice?: Slice;
  whole: boolean;
  block: boolean;
  /** It was copied, and not only taken away. */
  kept: boolean;
  /** Only Vim is to have it. */
  aside: boolean;
}

type Cm = NonNullable<ReturnType<typeof getCM>>;
type Engine = Record<string, (...args: unknown[]) => unknown>;
interface Pos {
  line: number;
  ch: number;
}

let host: VimHost;
let pasting = 0;
const viewOf = (cm: unknown): EditorView => (cm as Cm).cm6;
const offset = (view: EditorView, pos: Pos): number => {
  const line = view.state.doc.line(Math.max(1, Math.min(view.state.doc.lines, pos.line + 1)));
  return pos.line + 1 > view.state.doc.lines ? view.state.doc.length : Math.min(line.from + pos.ch, line.to);
};
const state = (view: EditorView) => getCM(view)?.state.vim;

export function modeOf(view: EditorView): Mode {
  const vimState = state(view);
  if (!vimState) return 'insert';
  if (vimState.insertMode) return getCM(view)!.state.overwrite ? 'replace' : 'insert';
  if (vimState.visualMode) return vimState.visualLine ? 'visual line' : vimState.visualBlock ? 'visual block' : 'visual';
  return 'normal';
}
/** The formatting operator that waits for something to work on, such as `bold`. */
export const pendingOperator = (view: EditorView): string | undefined => {
  const operator = state(view)?.inputState.operator;
  return operator?.startsWith('fox-') ? operator.slice(4) : undefined;
};
/** Keys that have been pressed but are not a whole command yet. */
export const pendingKeys = (view: EditorView): string => {
  const input = state(view)?.inputState;
  if (!input) return '';
  return [input.prefixRepeat.join(''), input.operator ? (input.operatorShortcut ?? '') : '', input.motionRepeat.join(''), input.keyBuffer.join('')].join('');
};
export const press = (view: EditorView, keys: string): void => {
  const cm = getCM(view);
  if (cm) for (const key of keys.match(/<[^>]+>|./gsu) ?? []) Vim.handleKey(cm, key, 'user');
};
export const leaveInsert = (view: EditorView): void => {
  const cm = getCM(view);
  if (cm?.state.vim?.insertMode) Vim.exitInsertMode(cm as never);
};
export const enterInsert = (view: EditorView): void => {
  if (modeOf(view) === 'normal') press(view, 'i');
};
/** Back to normal mode, with nothing half done. */
export const rest = (view: EditorView): void => {
  leaveInsert(view);
  if (modeOf(view) !== 'normal' || pendingKeys(view)) press(view, '<Esc>');
};
/** The engine has something left to do when a command is done, so another text has to wait for that. */
const afterwards = (run: () => void): void => queueMicrotask(run);

/** Keys that mean nothing where they are pressed, such as another space after the first one. The engine lets go of them, and they would end up in the text. */
const nothing = EditorView.domEventHandlers({
  keydown: ({ key, metaKey, ctrlKey, altKey }, view) => !metaKey && !ctrlKey && !altKey && [' ', 'Enter', 'Backspace', 'Delete'].includes(key) && !/insert|replace/.test(modeOf(view)),
});

/**
 * A click means that you want to write there, and a selection that you want to do something
 * with it. So the mouse leads to insert mode and visual mode, whatever mode you were in.
 */
export const mouseModes = (clickInserts: () => boolean): Extension => {
  let down: { x: number; y: number } | undefined;
  const release = (view: EditorView, event: MouseEvent) => {
    const from = down;
    down = undefined;
    const cm = getCM(view);
    if (!from || !cm || event.button !== 0) return;
    const { main } = view.state.selection;
    if (!main.empty) {
      if (cm.state.vim?.insertMode) {
        Vim.exitInsertMode(cm as never);
        // Leaving insert mode moves the cursor, so the selection has to be put back.
        view.dispatch({ selection: { anchor: main.anchor, head: main.head }, userEvent: 'select.pointer' });
      }
      return;
    }
    const moved = Math.abs(event.clientX - from.x) + Math.abs(event.clientY - from.y) > 5;
    if (moved || event.detail > 1 || event.shiftKey || event.altKey || event.metaKey || event.ctrlKey || !clickInserts()) return;
    const at = view.posAtCoords({ x: event.clientX, y: event.clientY }, false);
    // Nobody can write in a picture, so a click on one marks it, with its line when there is nothing else on that.
    const picture = isRich(view.state) ? (event.target as Element).closest?.('.fw-object-image') : null;
    if (picture) {
      const start = view.posAtDOM(picture);
      rest(view);
      view.dispatch({ selection: { anchor: start }, userEvent: 'select.pointer' });
      return press(view, view.state.doc.lineAt(start).length === 1 ? 'V' : 'v');
    }
    if (modeOf(view) !== 'normal' && modeOf(view) !== 'insert') press(view, '<Esc>');
    enterInsert(view);
    // In normal mode the cursor cannot stand after the last character of a line. Now it can.
    view.dispatch({ selection: { anchor: at }, userEvent: 'select.pointer' });
  };
  return EditorView.domEventHandlers({
    mousedown(event, view) {
      if (event.button !== 0) return false;
      down = { x: event.clientX, y: event.clientY };
      window.addEventListener('mouseup', (up) => setTimeout(() => release(view, up)), { once: true });
      return false;
    },
  });
};
/** Opens the command line with something already typed. */
export function commandLine(view: EditorView, text = ''): void {
  if (modeOf(view) !== 'normal') press(view, '<Esc>');
  press(view, ':');
  const input = getCM(view)?.state.dialog?.querySelector('input');
  if (input) {
    input.value = text;
    input.setSelectionRange(text.length, text.length);
  }
}

// ---------------------------------------------------------------- operators

/** The text an operator works on. Whole lines arrive with the line break after them. */
function operated(view: EditorView, ranges: { anchor: Pos; head: Pos }[], linewise?: boolean) {
  return ranges.map(({ anchor, head }) => {
    let [from, to] = [offset(view, anchor), offset(view, head)].sort((a, b) => a - b);
    if (linewise && to > from && view.state.doc.lineAt(to).from === to) to--;
    return { from, to };
  });
}
const startOf = (ranges: { anchor: Pos; head: Pos }[]): Pos => {
  const all = ranges.flatMap((r) => [r.anchor, r.head]);
  return all.reduce((a, b) => (b.line < a.line || (b.line === a.line && b.ch < a.ch) ? b : a));
};

function operators(): void {
  const INLINE: [string, InlineStyle][] = [['b', 'bold'], ['i', 'italic'], ['u', 'underline'], ['s', 'strike'], ['h', 'highlight'], ['c', 'code']];
  for (const [key, style] of INLINE) {
    Vim.defineOperator(`fox-${style}`, (cm, args, ranges, oldAnchor) => {
      const view = viewOf(cm);
      const before = view.state.doc.length;
      formatterFor(view.state).inline(view, operated(view, ranges, args.linewise), style);
      // In Markdown the text has grown to the left of the cursor.
      const added = view.state.doc.length !== before && !cm.state.vim.visualMode && !args.linewise;
      return added ? startOf(ranges) : (cm.state.vim.visualMode ? startOf(ranges) : oldAnchor);
    });
    Vim.mapCommand(`<Space>${key}`, 'operator', `fox-${style}`, {}, { isEdit: true });
  }

  // The last lines of a text have no line break after them, so they take the one before them along. The
  // engine does so with one line only, and then there is a line break too many in what was cut.
  Vim.defineOperator('delete', (cm, args, ranges) => {
    const view = viewOf(cm);
    const vimState = cm.state.vim;
    const { anchor, head } = ranges[0];
    let text: string;
    let to: Pos = startOf(ranges.slice(0, 1));
    if (vimState.visualBlock) {
      text = cm.getSelection();
      cm.replaceSelections(ranges.map(() => ''));
    } else {
      let from = offset(view, anchor);
      text = view.state.sliceDoc(from, offset(view, head));
      if (args.linewise && head.line > cm.lastLine() && from > 0) from--;
      cm.replaceRange('', cm.posFromIndex(from), head);
      if (args.linewise) {
        const line = Math.min(anchor.line, cm.lastLine());
        to = { line, ch: /^\s*/.exec(cm.getLine(line))![0].length };
      }
    }
    Vim.getRegisterController().pushText(args.registerName as string, 'delete', text, args.linewise, vimState.visualBlock);
    const left = cm.getLine(to.line);
    return { line: to.line, ch: Math.min(to.ch, vimState.visualMode ? left.length : findClusterBreak(left, left.length, false)) };
  });

  // Indenting in DOC changes the level of the paragraph instead of adding spaces.
  Vim.defineOperator('fox-indent', function (this: Engine, cm, args, ranges, oldAnchor, newHead) {
    const view = viewOf(cm);
    if (!isRich(view.state)) return this.indent(cm, args, ranges, oldAnchor, newHead) as Pos;
    formatterFor(view.state).indent(view, operated(view, ranges, args.linewise), args.indentRight ? 1 : -1);
    return cm.state.vim.visualMode ? startOf(ranges) : oldAnchor;
  });
  Vim.mapCommand('>', 'operator', 'fox-indent', { indentRight: true }, {});
  Vim.mapCommand('<', 'operator', 'fox-indent', { indentRight: false }, {});

  // `!` waits for a motion and then for a command, as in Vim.
  Vim.defineOperator('fox-filter', (cm, args, ranges) => {
    const view = viewOf(cm);
    const [{ from, to }] = operated(view, ranges, args.linewise);
    const [first, last] = [view.state.doc.lineAt(from).number, view.state.doc.lineAt(to).number];
    const range = cm.state.vim.visualMode ? "'<,'>" : first === last ? '.' : `.,.+${last - first}`;
    // As soon as the operator is done, so that no key gets there first.
    queueMicrotask(() => commandLine(view, `${range}!`));
    return startOf(ranges);
  });
  Vim.mapCommand('!', 'operator', 'fox-filter', { linewise: true }, {});

  Vim.defineOperator('fox-reflow', function (this: Engine, cm, args, ranges, oldAnchor, newHead) {
    const view = viewOf(cm);
    const program = host.settings().formatprg;
    const [{ from, to }] = operated(view, ranges, args.linewise);
    const lines = { first: view.state.doc.lineAt(from).number, last: view.state.doc.lineAt(to).number };
    if (program) host.command.shell(program, 'replace', lines);
    else if (isRich(view.state)) host.command.say(t('vim.wrapsItself'));
    else return this.hardWrap(cm, args, ranges, oldAnchor, newHead) as Pos;
    return startOf(ranges);
  });
  Vim.mapCommand('gq', 'operator', 'fox-reflow', { linewise: true }, {});
}

// ---------------------------------------------------------------- motions

function motions(): void {
  /**
   * Up and down among the rows on the screen, for j and k, gj and gk, and half pages. Where a
   * long line is divided, the end of one row and the beginning of the next are the same place in
   * the text. The engine takes that for the next row, and then it never gets any further up.
   */
  Vim.defineMotion('moveByDisplayLines', function (this: Engine, cm, head, args, vimState) {
    const view = viewOf(cm);
    const { doc } = view.state;
    const from = offset(view, head);
    let at = from;
    const goesOn = [this.moveByDisplayLines, this.moveByScroll, this.moveByLines, this.moveToColumn, this.moveToEol].includes(vimState.lastMotion as never);
    if (!goesOn) vimState.lastHSPos = (view.coordsAtPos(at, 1)?.left ?? 0) - view.contentDOM.getBoundingClientRect().left;
    for (let i = Math.round(args.repeat || 1); i > 0; i--) {
      const next = view.moveVertically(EditorSelection.cursor(at, 1, undefined, vimState.lastHSPos), !!args.forward);
      const line = doc.lineAt(next.head);
      // The last letter of the row, and not the first one of the row below.
      const to = next.assoc < 0 && next.head > line.from && next.head < line.to ? line.from + findClusterBreak(line.text, next.head - line.from, false) : next.head;
      if (to === at || (args.forward ? to < at : to > at)) break;
      at = to;
    }
    const line = doc.lineAt(at);
    if (at !== from) vimState.lastHPos = at - line.from;
    return at === from ? head : ({ line: line.number - 1, ch: at - line.from } as Pos);
  });
  /** Without a count j and k go one row on the screen, with a count they go whole lines. */
  let counted = false;
  Vim.defineMotion('fox-lines', function (this: Engine, cm, head, args, vimState, input) {
    const rows = host.settings().displaylines && !input.operator && !vimState.visualLine && !vimState.visualBlock;
    const visible = rows && !args.repeat;
    const again = (vimState.lastMotion as unknown) === this['fox-lines'];
    // The engine remembers the column only between its own motions.
    if (again) vimState.lastMotion = this.moveByLines as never;
    if (rows && !visible && !(again && counted) && (vimState.lastMotion as unknown) !== this.moveToEol) {
      // A number stands beside the first row of a line, so that is where one should end up, however far down in a long paragraph one comes from.
      const view = viewOf(cm);
      const at = offset(view, head);
      head = { line: head.line, ch: at - view.moveToLineBoundary(EditorSelection.cursor(at), false).head } as Pos;
      vimState.lastMotion = undefined as never;
    }
    counted = rows && !visible;
    args.repeat ||= 1;
    args.linewise = !visible;
    return this[visible ? 'moveByDisplayLines' : 'moveByLines'](cm, head, args, vimState) as Pos;
  });
  Vim.mapCommand('j', 'motion', 'fox-lines', { forward: true, explicitRepeat: true }, {});
  Vim.mapCommand('k', 'motion', 'fox-lines', { forward: false, explicitRepeat: true }, {});

  /** To the first row on the screen, the middle one and the last, as far as one can go without anything moving. */
  for (const [key, part] of [['H', 0], ['M', 0.5], ['L', 1]] as const) {
    Vim.defineMotion(`fox-row-${key}`, (cm, _head, args) => {
      const view = viewOf(cm);
      const { top, bottom, left } = view.scrollDOM.getBoundingClientRect();
      const away = margins(view);
      const row = view.defaultLineHeight;
      const [first, last] = [top + away.top + row / 2, bottom - away.bottom - row / 2];
      const count = ((args.repeat || 1) - 1) * row * (part ? -1 : 1);
      const y = Math.max(first, Math.min(last, first + (last - first) * part + (part === 0.5 ? 0 : count)));
      const at = view.posAtCoords({ x: view.contentDOM.getBoundingClientRect().left + 1 || left, y }, false);
      const line = view.state.doc.lineAt(at);
      return { line: line.number - 1, ch: at - line.from };
    });
    Vim.mapCommand(key, 'motion', `fox-row-${key}`, { linewise: true, toJumplist: true }, {});
  }

  /** { and } go between paragraphs. In DOC every line is one. */
  Vim.defineMotion('fox-paragraph', function (this: Engine, cm, head, args, vimState) {
    const view = viewOf(cm);
    if (!isRich(view.state)) return this.moveByParagraph(cm, head, args, vimState) as Pos;
    const { doc } = view.state;
    let line = head.line;
    for (let i = 0; i < args.repeat; i++) {
      if (!args.forward && head.ch > 0 && i === 0) continue;
      do line += args.forward ? 1 : -1;
      while (line > 0 && line < doc.lines - 1 && doc.line(line + 1).length === 0);
    }
    if (line >= doc.lines) return { line: doc.lines - 1, ch: doc.line(doc.lines).length };
    return { line: Math.max(0, line), ch: 0 };
  });
  Vim.mapCommand('{', 'motion', 'fox-paragraph', { forward: false, toJumplist: true }, {});
  Vim.mapCommand('}', 'motion', 'fox-paragraph', { forward: true, toJumplist: true }, {});

  /** ip and ap. */
  Vim.defineMotion('fox-a-paragraph', function (this: Engine, cm, head, args, vimState, input) {
    const view = viewOf(cm);
    if (!isRich(view.state)) {
      args.selectedCharacter = 'p';
      // The engine reads the operator from the state, which has been cleared by now.
      vimState.inputState.operatorArgs = input.operatorArgs;
      return this.textObjectManipulation(cm, head, args, vimState) as [Pos, Pos];
    }
    const { doc } = view.state;
    let { first, last } = paragraphLines(view.state, offset(view, head));
    last = Math.min(doc.lines, last + args.repeat - 1);
    if (!args.textObjectInner) {
      if (last < doc.lines && doc.line(last + 1).length === 0) last++;
      else if (first > 1 && doc.line(first - 1).length === 0) first--;
    }
    args.linewise = true;
    if (vimState.visualMode) vimState.visualLine = true;
    return [{ line: first - 1, ch: 0 }, { line: last - 1, ch: doc.line(last).length }];
  });
  /** To the next misspelt word, and to the one before. */
  Vim.defineMotion('fox-misspelt', (cm, head, args) => {
    const view = viewOf(cm);
    let at = offset(view, head);
    for (let i = 0; i < (args.repeat || 1); i++) {
      const next = nextWrong(view, at, !!args.forward);
      if (!next) {
        host.command.nothingWrong();
        break;
      }
      at = next.from;
    }
    const line = view.state.doc.lineAt(at);
    return { line: line.number - 1, ch: at - line.from };
  });
  Vim.mapCommand(']s', 'motion', 'fox-misspelt', { forward: true, toJumplist: true }, {});
  Vim.mapCommand('[s', 'motion', 'fox-misspelt', { forward: false, toJumplist: true }, {});

  /** To the next heading, and to the one before. After an operator, everything to the end will do. */
  Vim.defineMotion('fox-heading', (cm, head, args, _vim, input) => {
    const view = viewOf(cm);
    const { doc } = view.state;
    const from = offset(view, head);
    const all = headingsOf(view.state).map(({ at }) => at).filter((at) => (args.forward ? at > from : at < from));
    if (!args.forward) all.reverse();
    let at = all[(args.repeat || 1) - 1];
    if (at === undefined) {
      if (input.operator) at = args.forward ? doc.length : 0;
      else host.command.say(t(headingsOf(view.state).length ? 'headings.last' : 'headings.none'));
    }
    const line = doc.lineAt(at ?? from);
    return { line: line.number - 1, ch: (at ?? from) - line.from };
  });
  Vim.mapCommand(']]', 'motion', 'fox-heading', { forward: true, toJumplist: true }, {});
  Vim.mapCommand('[[', 'motion', 'fox-heading', { forward: false, toJumplist: true }, {});

  /** Between the changes, when they show. */
  Vim.defineMotion('fox-change', (cm, head, args) => {
    const view = viewOf(cm);
    const from = offset(view, head);
    const all = changesIn(view.state)?.map(({ at }) => at).filter((at) => (args.forward ? at > from : at < from));
    if (!args.forward) all?.reverse();
    const at = all?.[(args.repeat || 1) - 1];
    if (at === undefined) host.command.say(t(all ? 'changes.last' : 'changes.first'));
    const line = view.state.doc.lineAt(at ?? from);
    return { line: line.number - 1, ch: (at ?? from) - line.from };
  });
  Vim.mapCommand(']c', 'motion', 'fox-change', { forward: true, toJumplist: true }, {});
  Vim.mapCommand('[c', 'motion', 'fox-change', { forward: false, toJumplist: true }, {});

  for (const context of ['visual', 'operatorPending']) {
    Vim.mapCommand('ip', 'motion', 'fox-a-paragraph', { textObjectInner: true }, { context });
    Vim.mapCommand('ap', 'motion', 'fox-a-paragraph', {}, { context });
  }
}

// ---------------------------------------------------------------- from one file to another

/** Where one has been. The engine has a list of its own, but only for one text, and in Vim Ctrl-O goes back through all of them. */
class Jumps {
  /** The engine keeps something here. */
  cachedCursor: Pos | undefined;
  private marks: ReturnType<Cm['setBookmark']>[] = [];
  private at = -1;

  /** `other` is the text that `to` is in, when that is another one. */
  add(cm: Cm, from: Pos, to: Pos, other = cm): void {
    // What was further on is forgotten when one goes another way.
    for (const mark of this.marks.splice(this.at + 1)) mark.clear();
    const last = this.marks[this.at];
    const there = last?.cm === cm && last.find();
    if (!there || there.line !== from.line || there.ch !== from.ch) this.marks.push(cm.setBookmark(from));
    this.marks.push(other.setBookmark(to));
    if (this.marks.length > 100) for (const mark of this.marks.splice(0, 2)) mark.clear();
    this.at = this.marks.length - 1;
  }
  /** The last jump ends here instead, if it ended where one is now. */
  goFurther(cm: Cm, from: Pos, to: Pos): boolean {
    const last = this.marks[this.at];
    const there = last?.cm === cm && this.marks[this.at - 1]?.cm !== cm && last.find();
    if (!there || there.line !== from.line || there.ch !== from.ch) return false;
    last.clear();
    this.marks[this.at] = cm.setBookmark(to);
    return true;
  }
  /** So many steps back or forth, past what is no longer there. */
  walk(cm: Cm, steps: number): { cm: Cm; pos: Pos } | undefined {
    const here = cm.getCursor();
    let found: { cm: Cm; pos: Pos } | undefined;
    for (let i = this.at + Math.sign(steps), left = Math.abs(steps); left && this.marks[i]; i += Math.sign(steps)) {
      const mark = this.marks[i];
      const pos = mark.find();
      if (!pos || (mark.cm === cm && pos.line === here.line && pos.ch === here.ch)) continue;
      found = { cm: mark.cm, pos };
      this.at = i;
      left--;
    }
    return found;
  }
  /** For '' and ``, which stay in the text. */
  find(cm: Cm, steps: number): Pos | undefined {
    for (let i = this.at + steps; this.marks[i]; i += Math.sign(steps)) {
      const pos = this.marks[i].cm === cm && this.marks[i].find();
      if (pos) return pos;
    }
    return undefined;
  }
  forget(cm: Cm): void {
    this.at -= this.marks.slice(0, this.at + 1).filter((mark) => mark.cm === cm).length;
    this.marks = this.marks.filter((mark) => mark.cm !== cm);
  }
}
const jumps = new Jumps();
let walking = false;

/** To another place in the text, with what is there in the middle of the page or at the top of it. Ctrl-O comes back. `further`: one has only just come to this text, on the way there. */
export function leap(view: EditorView, at: number, y: 'center' | 'start' = 'center', further = false): void {
  const cm = getCM(view);
  const from = cm?.getCursor();
  view.dispatch({ selection: { anchor: at }, effects: EditorView.scrollIntoView(at, { y }) });
  if (!cm || !from) return;
  if (!further || !jumps.goFurther(cm, from, cm.getCursor())) jumps.add(cm, from, cm.getCursor());
}
/** Another text has come to the page, or another place where the engine is wanted. `aside`: that is not a place to come back to. Gives the one that it was in before. */
export function turnVim(view: EditorView | undefined, aside = false): EditorView | undefined {
  const before = current;
  const [from, to] = [before && getCM(before), view && getCM(view)];
  if (from && to && from !== to && !walking && !aside) jumps.add(from, from.getCursor(), to.getCursor(), to);
  current = view;
  (to?.state.vimPlugin as { updateStatus?: () => void } | undefined)?.updateStatus?.(); // There may be a command at the bottom that nobody finished.
  return before;
}
/** A text has been closed. */
export function dropVim(view: EditorView): void {
  const cm = getCM(view);
  if (cm) jumps.forget(cm);
  if (current === view) current = undefined;
}

function files(): void {
  Vim.getVimGlobalState_().jumpList = jumps as never;
  Vim.defineAction('jumpListWalk', (cm, args, vimState) => {
    const place = vimState.visualMode ? undefined : jumps.walk(cm as Cm, (args.repeat || 1) * (args.forward ? 1 : -1));
    if (!place) return;
    if (place.cm === cm) return cm.setCursor(place.pos);
    afterwards(() => {
      walking = true;
      try {
        host.command.jump(place.cm.cm6, offset(place.cm.cm6, place.pos));
      } finally {
        walking = false;
      }
    });
  });

  // With a number, gt goes to that file, and gT so many files back.
  Vim.defineAction('fox-next-file', (_cm, args) => afterwards(() => host.command.turn(1, args.repeatIsExplicit ? args.repeat! - 1 : undefined)));
  Vim.defineAction('fox-previous-file', (_cm, args) => afterwards(() => host.command.turn(-(args.repeat || 1))));
  Vim.defineAction('fox-other-file', (_cm, args) => afterwards(() => (args.repeatIsExplicit ? host.command.turn(1, args.repeat! - 1) : host.act('other'))));
  Vim.mapCommand('gt', 'action', 'fox-next-file', {}, {});
  Vim.mapCommand('gT', 'action', 'fox-previous-file', {}, {});
  for (const key of ['<C-6>', '<C-^>', '<C-S-^>', '<C-S-6>']) Vim.mapCommand(key, 'action', 'fox-other-file', {}, { context: 'normal' });
}

// ---------------------------------------------------------------- registers

/** `d` on the last line takes the line break before it. What is left is a line all the same. */
const asLine = ({ text, lines, spans }: Slice): Slice =>
  text.startsWith('\n') ? { text: text.slice(1), lines: lines.slice(1), spans: spans.map((span) => ({ ...span, from: Math.max(0, span.from - 1), to: span.to - 1 })) } : { text, lines, spans };
/** A single letter, which nobody wants to paste somewhere else. */
const isLetter = (text: string): boolean => findClusterBreak(text, 0) >= text.length;

interface PasteArgs {
  registerName?: string;
  selectedCharacter?: string;
  after?: boolean;
  /** `:put` always gives lines of their own. */
  lineWise?: boolean;
  linewise?: boolean;
}

function registers(): void {
  const controller = Vim.getRegisterController();
  const isComputers = (name: string | undefined) => name === '+' || name === '*';
  const isFirst = (name: string | undefined) => !name || name === '"';
  /** Text put back from a register gets the form it had when it was taken. */
  const flagged = (run: () => void) => {
    pasting++;
    try {
      run();
    } finally {
      pasting--;
    }
  };
  Vim.defineAction('paste', function (this: Engine, cm: unknown, args: PasteArgs, vimState: { visualMode: boolean }) {
    const view = viewOf(cm);
    const { registerName: name, after, lineWise } = args;
    const marked = vimState.visualMode;
    if (isComputers(name) || isFirst(name)) {
      const { doc, selection: { main: { from, to, head } } } = view.state;
      const at = after ? Math.min(head + 1, doc.lineAt(head).to) : head;
      const lines: Spot = { from: head, to: head, lines: after ? 'below' : 'above' };
      host.provide(view, isComputers(name), marked ? { from, to } : lineWise ? lines : { from: at, to: at }, marked ? undefined : lines);
    }
    const register = controller.getRegister(isComputers(name) ? '+' : name);
    const { unnamedRegister: first } = controller;
    const [kept, linewise, blockwise] = [first.toString(), first.linewise, first.blockwise];
    const text = register.toString();
    flagged(() => this.continuePaste(cm, lineWise ? { ...args, linewise: true } : args, vimState, lineWise && !text.endsWith('\n') ? `${text}\n` : text, register));
    // What was marked has taken the place in the first register, except after P.
    if (!marked) return;
    if (after) host.aside();
    else first.setText(kept, linewise, blockwise);
  } as never);
  Vim.defineAction('insertRegister', function (cm: Cm, { selectedCharacter: name }: PasteArgs) {
    const { main } = viewOf(cm).state.selection;
    if (isComputers(name) || isFirst(name)) host.provide(viewOf(cm), isComputers(name), { from: main.from, to: main.to });
    const text = controller.getRegister(isComputers(name) ? '+' : name).toString();
    if (text) flagged(() => cm.replaceSelection(text));
  } as never);

  const prototype = Object.getPrototypeOf(controller) as typeof controller;
  const original = prototype.pushText;
  prototype.pushText = function (name, operator, text, linewise, blockwise) {
    // The last line of a text has no line break after it, but it is a line like the others.
    if (linewise && !text.endsWith('\n')) text += '\n';
    let slice: Slice | undefined;
    const view = current;
    if (view && isRich(view.state) && !blockwise) {
      const { from, to } = view.state.selection.main;
      const found = operator === 'yank' ? cut(view.state.field(richField), view.state.doc, from, to) : takeDeleted(text);
      slice = found && (text.startsWith('\n') ? found : asLine(found));
      if (slice?.text.replace(/\n$/, '') !== text.replace(/\n$/, '')) slice = undefined;
      // A part of a paragraph takes after the paragraph where it ends up.
      else if (slice && !/\n/.test(text)) slice = { ...slice, lines: [] };
      if (slice) remember(slice, view.state.field(metaField));
    }
    // `:yank` calls the first one by another name. The engine's own way to the computer's clipboard is closed here.
    const first = isFirst(name ?? undefined) || (name === '0' && operator === 'yank');
    original.call(this, isComputers(name ?? undefined) || first ? undefined : name, operator, text, linewise, blockwise);
    if (name === '_') return;
    if (!first && !isComputers(name ?? undefined)) return host.aside();
    // What is changed or crossed out letter by letter is in the way for nobody else.
    const small = operator === 'change' || (operator === 'delete' && !linewise && !blockwise && !(view && state(view)?.visualMode) && isLetter(text));
    host.copied({ view, text, slice, whole: !!linewise, block: !!blockwise, kept: operator === 'yank', aside: first && (small || host.settings().clipboard !== 'unnamed') });
  };
}

/** Puts something where `p` finds it, or where `"+p` does. */
export function fillRegister(text: string, { computers = false, whole = false, block = false } = {}): void {
  const controller = Vim.getRegisterController();
  (computers ? controller.getRegister('+') : controller.unnamedRegister).setText(text, whole, block);
}
export const registerText = (): string => Vim.getRegisterController().unnamedRegister.toString();

// ---------------------------------------------------------------- menu keys and commands

export interface MenuKey {
  id: string;
  key: string;
}
function menu(keys: MenuKey[]): void {
  Vim.unmap('<Space>', undefined as never); // The space bar would otherwise be `l`.
  for (const { id, key } of keys) {
    Vim.defineAction(`fox-menu-${id}`, () => (/^(?:other|new|grammar|headings|grep|changes|note|picture|split)$/.test(id) ? afterwards(() => host.act(id)) : host.act(id)));
    Vim.mapCommand(`<Space>${key}`, 'action', `fox-menu-${id}`, {}, { isEdit: /^(h[1-3]|body|quote|bullet|number|align-\w+)$/.test(id) });
  }
  // What is marked can be made bold with B and italic with I, and stays marked for the next
  // thing. In a marked column, I still writes in front of it, and in normal mode both of them
  // do what they always do.
  const format = (style: InlineStyle) => function (this: Engine, cm: Cm, args: Record<string, unknown>, vimState: { visualBlock?: boolean }) {
    if (vimState.visualBlock && style === 'italic') return void this.enterInsertMode(cm, { ...args, insertAt: 'startOfSelectedArea' }, vimState);
    host.act(style);
  };
  Vim.defineAction('fox-visual-bold', format('bold') as never);
  Vim.defineAction('fox-visual-italic', format('italic') as never);
  Vim.mapCommand('B', 'action', 'fox-visual-bold', {}, { context: 'visual', isEdit: true });
  Vim.mapCommand('I', 'action', 'fox-visual-italic', {}, { context: 'visual', isEdit: true });
  Vim.defineAction('fox-larger', () => host.act('larger'));
  Vim.defineAction('fox-smaller', () => host.act('smaller'));
  Vim.mapCommand('+', 'action', 'fox-larger', {}, {});
  Vim.mapCommand('-', 'action', 'fox-smaller', {}, {});
  // A paragraph up or down. The engine has to be done with the keys before the text moves under it.
  Vim.defineAction('fox-move', (_cm, args) => afterwards(() => host.command.move(((args as { down?: boolean }).down ? 1 : -1) * (args.repeat || 1))));
  Vim.mapCommand(']e', 'action', 'fox-move', { down: true } as never, { isEdit: true });
  Vim.mapCommand('[e', 'action', 'fox-move', { down: false } as never, { isEdit: true });
  Vim.defineAction('fox-hit', (_cm, args) => afterwards(() => host.command.hits.step(((args as { down?: boolean }).down ? 1 : -1) * (args.repeat || 1))));
  Vim.mapCommand(']q', 'action', 'fox-hit', { down: true } as never, {});
  Vim.mapCommand('[q', 'action', 'fox-hit', { down: false } as never, {});
  Vim.defineAction('fox-headings', () => afterwards(() => host.act('headings')));
  Vim.mapCommand('gO', 'action', 'fox-headings', {}, {});
  Vim.defineAction('fox-count', () => host.act('count'));
  Vim.mapCommand('g<C-g>', 'action', 'fox-count', {}, {});
  // The row that one is on, and not the beginning of its paragraph.
  for (const [key, y] of [['z', 'center'], ['t', 'start'], ['b', 'end']] as const) {
    Vim.defineAction(`fox-scroll-${y}`, (cm) => viewOf(cm).dispatch({ effects: EditorView.scrollIntoView(viewOf(cm).state.selection.main.head, { y }) }));
    Vim.mapCommand(`z${key}`, 'action', `fox-scroll-${y}`, {}, {});
  }
  Vim.defineAction('fox-look-up', () => afterwards(() => host.act('look-up')));
  Vim.mapCommand('K', 'action', 'fox-look-up', {}, {});
  Vim.defineAction('fox-correct', (_cm, args) => host.command.correct(args.repeatIsExplicit ? args.repeat : undefined));
  Vim.mapCommand('z=', 'action', 'fox-correct', {}, {});
  for (const [keys, as, back] of [['zg', 'right', false], ['zug', 'right', true], ['zw', 'wrong', false], ['zuw', 'wrong', true]] as const) {
    Vim.defineAction(`fox-${keys}`, () => host.command.learn(as, back));
    Vim.mapCommand(keys, 'action', `fox-${keys}`, {}, {});
  }
  Vim.defineAction('fox-write-quit', () => host.act('write-quit'));
  Vim.mapCommand('ZZ', 'action', 'fox-write-quit', {}, {});
  Vim.defineAction('fox-quit', () => host.command.quit(true));
  Vim.mapCommand('ZQ', 'action', 'fox-quit', {}, {});
  Vim.defineAction('fox-nothing', () => {});
  // As with windows in Vim. The engine has put Ctrl-W aside.
  Vim.unmap('<C-w>', 'normal' as never);
  const windows: [string, string[]][] = [
    ['to-left', ['h', '<C-h>', '<Left>']], ['to-right', ['l', '<C-l>', '<Right>']], ['to-next', ['w', 'p', '<C-w>', '<C-p>']], ['to-above', ['k', '<C-k>', '<Up>']],
    ['double', ['v', '<C-v>', 's', '<C-s>']], ['quit', ['c', 'q', '<C-c>', '<C-q>']], ['one-half', ['o', '<C-o>']],
  ];
  for (const [id, keys] of windows) {
    Vim.defineAction(`fox-window-${id}`, () => afterwards(() => host.act(id)));
    for (const key of keys) Vim.mapCommand(`<C-w>${key}`, 'action', `fox-window-${id}`, {}, { context: 'normal' });
  }
}

function commands(): void {
  const { command } = host;
  type Params = { argString?: string; line?: number; lineEnd?: number; args?: string[] };
  /** `!` right after a command name means "do it anyway". */
  const read = (params: Params) => {
    const text = params.argString ?? '';
    const force = /^!(?!\s*\S*!)/.test(text) || text === '!';
    return { force, rest: (force ? text.slice(1) : text).trim() };
  };
  const lines = (params: Params, cm: unknown, whole = false) => {
    const { doc } = viewOf(cm).state;
    if (params.line === undefined) return whole ? { first: 1, last: doc.lines } : undefined;
    const first = Math.max(0, params.line) + 1;
    return { first, last: Math.min(doc.lines, Math.max(first, (params.lineEnd ?? params.line) + 1)) };
  };
  const define = (name: string, short: string, run: (cm: unknown, params: Params) => void) => Vim.defineEx(name, short, run as never);

  define('write', 'w', (cm, params) => {
    const piped = /^\s+!(.+)$/s.exec(params.argString ?? '');
    if (piped) return command.shell(piped[1].trim(), 'show', lines(params, cm, true));
    const { force, rest } = read(params);
    void command.write(rest, force);
  });
  define('update', 'up', (_cm, params) => void command.write(read(params).rest, read(params).force));
  define('saveas', 'sav', (_cm, params) => void command.write(read(params).rest || '?', read(params).force));
  const writeAndQuit = (_cm: unknown, params: Params) => {
    const { force, rest } = read(params);
    void command.write(rest, force).then((ok) => ok && command.quit(false));
  };
  define('wq', 'wq', writeAndQuit);
  define('xit', 'x', writeAndQuit);
  define('exit', 'exi', writeAndQuit);
  define('quit', 'q', (_cm, params) => afterwards(() => command.quit(read(params).force)));
  define('close', 'clo', (_cm, params) => afterwards(() => command.quit(read(params).force)));
  const edit = (name: string, force: boolean) => afterwards(() => (name === '#' ? host.act('other') : command.edit(name, force)));
  define('edit', 'e', (_cm, params) => edit(read(params).rest, read(params).force));
  define('enew', 'ene', () => afterwards(() => command.fresh()));
  define('new', 'new', () => afterwards(() => host.act('new')));

  // Every file that is open has its name at the top, so buffers and tabs are the same thing here.
  const turn = (by: number, at?: number) => afterwards(() => command.turn(by, at));
  for (const [name, short] of [['bnext', 'bn'], ['tabnext', 'tabn']]) define(name, short, (_cm, params) => turn(1, Number.parseInt(read(params).rest) - 1 || undefined));
  for (const [name, short] of [['bprevious', 'bp'], ['bNext', 'bN'], ['tabprevious', 'tabp'], ['tabNext', 'tabN']]) define(name, short, () => turn(-1));
  for (const [name, short] of [['bfirst', 'bf'], ['brewind', 'br'], ['tabfirst', 'tabfir'], ['tabrewind', 'tabr']]) define(name, short, () => turn(0, 0));
  for (const [name, short] of [['blast', 'bl'], ['tablast', 'tabl']]) define(name, short, () => turn(0, -1));
  const buffer = (name: string) => afterwards(() => (name === '#' ? host.act('other') : command.buffer(name)));
  define('buffer', 'b', (_cm, params) => buffer(read(params).rest));
  for (let n = 1; n < 100; n++) define(`b${n}`, `b${n}`, () => buffer(String(n))); // The engine takes the number for a part of the name.
  for (const name of ['ls', 'buffers', 'files', 'tabs']) define(name, name, () => afterwards(() => command.list()));
  for (const [name, short] of [['bdelete', 'bd'], ['bwipeout', 'bw'], ['tabclose', 'tabc']]) define(name, short, (_cm, params) => afterwards(() => command.close(read(params).rest, read(params).force)));
  define('only', 'on', (_cm, params) => afterwards(() => command.only(read(params).force)));
  define('tabonly', 'tabo', (_cm, params) => afterwards(() => command.closeOthers(read(params).force)));
  // Two texts are always beside each other, whichever way somebody asks for it.
  for (const [name, short] of [['vsplit', 'vs'], ['split', 'sp']]) define(name, short, (_cm, params) => afterwards(() => command.split(read(params).rest)));
  define('vnew', 'vne', (_cm, params) => afterwards(() => command.split(read(params).rest, true)));
  for (const [name, short] of [['tabedit', 'tabe'], ['tabnew', 'tabnew']]) define(name, short, (_cm, params) => (read(params).rest ? edit(read(params).rest, false) : afterwards(() => command.fresh())));
  define('wall', 'wa', () => void command.writeAll());
  for (const [name, short] of [['wqall', 'wqa'], ['xall', 'xa']]) define(name, short, () => void command.writeAll().then((ok) => ok && command.quit(false, true)));
  for (const [name, short] of [['qall', 'qa'], ['quitall', 'quita']]) define(name, short, (_cm, params) => afterwards(() => command.quit(read(params).force, true)));
  define('note', 'note', () => afterwards(() => host.act('note')));
  define('picture', 'pic', (_cm, params) => afterwards(() => command.picture((params.argString ?? '').trim())));
  define('read', 'r', (cm, params) => {
    const { doc, selection } = viewOf(cm).state;
    const at = lines(params, cm)?.last ?? doc.lineAt(selection.main.head).number;
    const piped = /^\s*!(.+)$/s.exec(params.argString ?? '');
    if (piped) command.shell(piped[1].trim(), 'insert', { first: at, last: at });
    else command.read((params.argString ?? '').trim());
  });
  define('!', '!', (cm, params) => {
    const range = lines(params, cm);
    command.shell((params.argString ?? '').trim(), range ? 'replace' : 'show', range);
  });
  define('script', 'scr', (cm, params) => command.script((params.argString ?? '').trim(), lines(params, cm)));
  define('export', 'exp', (_cm, params) => command.export(read(params).rest, read(params).force));
  define('make', 'mak', () => command.make());
  define('set', 'se', (_cm, params) => command.set((params.argString ?? '').trim()));
  define('setlocal', 'setl', (_cm, params) => command.set((params.argString ?? '').trim()));
  define('colorscheme', 'colo', (_cm, params) => command.set(`theme=${(params.argString ?? '').trim()}`));
  define('help', 'h', (_cm, params) => command.ask((params.argString ?? '').trim()));
  define('fox', 'fox', (_cm, params) => command.ask((params.argString ?? '').trim()));
  define('grammar', 'gra', (cm, params) => afterwards(() => command.grammar(lines(params, cm), read(params).force)));
  for (const [name, short] of [['grep', 'gr'], ['rg', 'rg'], ['Rg', 'Rg']]) define(name, short, (_cm, params) => afterwards(() => command.grep(read(params).rest)));
  const counted = (params: Params) => Number.parseInt(read(params).rest) || 1;
  for (const [name, short] of [['copen', 'cope'], ['cwindow', 'cw'], ['clist', 'cl']]) define(name, short, () => afterwards(() => command.hits.show()));
  define('cnext', 'cn', (_cm, params) => afterwards(() => command.hits.step(counted(params))));
  for (const [name, short] of [['cprevious', 'cp'], ['cNext', 'cN']]) define(name, short, (_cm, params) => afterwards(() => command.hits.step(-counted(params))));
  define('cc', 'cc', (_cm, params) => afterwards(() => command.hits.go(counted(params) - 1)));
  for (const [name, short] of [['cfirst', 'cfir'], ['crewind', 'cr']]) define(name, short, () => afterwards(() => command.hits.go(0)));
  define('clast', 'cla', () => afterwards(() => command.hits.go(-1)));
  define('settings', 'setti', () => host.act('settings'));
  define('fonts', 'fon', () => host.act('font'));
  for (const [name, short] of [['DiffOrig', 'Diff'], ['difforig', 'diff']]) define(name, short, () => afterwards(() => host.act('changes')));
  define('diffoff', 'diffo', () => afterwards(() => host.act('no-changes')));
  define('toc', 'toc', () => afterwards(() => host.act('headings')));
  define('open', 'op', () => host.act('open'));
}

/** Keys that are hard to reach on a Swedish keyboard. */
const SWEDISH: [string, string][] = [['ö', '{'], ['ä', '}'], ['Ö', '('], ['Ä', ')'], ['gö', '[['], ['gä', ']]'], ['å', ']s'], ['Å', '[s'], ['¤', '$'], ['€', '$'], ['§', '`']];
const LOOSE = ['ö', 'ä', 'å', 'Ö', 'Ä', 'Å', '§', '½', '°', '¤', '€'];
function swedish(on: boolean): void {
  for (const [from] of SWEDISH) Vim.unmap(from, undefined as never);
  if (on) for (const [from, to] of SWEDISH) Vim.map(from, to, undefined as never);
}

// ---------------------------------------------------------------- set up

let current: EditorView | undefined;
let ready = false;

export function setUpVim(theHost: VimHost, keys: MenuKey[]): void {
  host = theHost;
  if (ready) return;
  ready = true;
  Vim.suppressErrorLogging = true;
  // The engine guesses at unknown letters from where they sit on the keyboard, so
  // that ö would be `n`. These do nothing until they are given something to do.
  for (const key of LOOSE) Vim.mapCommand(key, 'action', 'fox-nothing', {}, { context: 'normal' });
  operators();
  motions();
  files();
  registers();
  menu(keys);
  commands();
  CodeMirror.commands.newlineAndIndentContinueComment = (cm: Cm) => {
    // `o` in a list gives the next item.
    const view = cm.cm6;
    const listed = !isRich(view.state) && (isTex(view.state) ? nextItem(view) : insertNewlineContinueMarkup(view));
    if (!listed) CodeMirror.commands.newlineAndIndent(cm);
  };
  // What can be undone belongs to the text, and not to each of the places where it shows.
  const through = (run: typeof undo) => (cm: Cm) => {
    const operation = () => cm.curOp as { $changeStart?: number } | null;
    if (operation()) operation()!.$changeStart = undefined;
    run(ownerOf(cm.cm6));
    const at = operation()?.$changeStart;
    if (at !== undefined) cm.cm6.dispatch({ selection: { anchor: at } });
  };
  Object.assign(CodeMirror.commands, { undo: through(undo), redo: through(redo) });
  useEngine((view) => getCM(view)?.state.vim?.insertMode ?? true, retype);
}

export function applyVimSettings(settings: Settings): void {
  swedish(settings.swedishkeys);
  Vim.setOption('ignorecase', settings.ignorecase);
  Vim.setOption('smartcase', settings.smartcase);
}

const mapped: Mapping[] = [];
/** The user's own keys, from foxyrc. Called again when the file changes. */
export function applyMappings(mappings: Mapping[], unmappings: { mode: Mapping['mode']; from: string }[], engine: string[]): string[] {
  const problems: string[] = [];
  for (const { from, mode } of mapped.splice(0)) Vim.unmap(from, mode as never);
  for (const { from, to, mode, noremap } of mappings) {
    try {
      (noremap ? Vim.noremap : Vim.map)(from, to, mode as never);
      mapped.push({ from, to, mode, noremap });
    } catch {
      problems.push(from);
    }
  }
  for (const { from, mode } of unmappings) Vim.unmap(from, mode as never);
  for (const arg of engine) {
    const [, no, name, value] = /^(no)?([a-z]+)(?:=(.*))?$/i.exec(arg) ?? [];
    if (!name || Vim.setOption(name, value === undefined ? !no : /^\d+$/.test(value) ? Number(value) : value) instanceof Error) problems.push(arg);
  }
  return problems;
}

export const setEngineOption = (arg: string): string | undefined => {
  const [, no, name, value] = /^(no)?([a-z]+)(?:=(.*))?$/i.exec(arg) ?? [];
  const result = name ? Vim.setOption(name, value === undefined ? !no : /^\d+$/.test(value) ? Number(value) : value) : new Error();
  return result instanceof Error ? t('set.unknown', { name: arg }) : undefined;
};

/** The engine keeps everything that is typed, for the full stop. That should repeat a dash, and not the hyphens that it was made of. */
function retype(gone: number, come?: string): void {
  const changes = Vim.getVimGlobalState_().macroModeState.lastInsertModeChanges.changes as (string | { keyName?: string })[];
  while (gone > 0) {
    const last = changes.at(-1);
    // A letter that was taken back is still there, with the key after it.
    if (typeof last === 'object' && last.keyName === 'Backspace') gone++;
    else if (typeof last !== 'string') break;
    else gone -= last.length;
    changes.pop();
    if (gone < 0) changes.push((last as string).slice(0, gone));
  }
  if (come) changes.push(come);
}

/**
 * The mark of a note, or a picture, is one strange letter to the engine, and that is what it puts
 * in the cursor. This comes after it, and puts the number of the note there, or nothing.
 */
const underCursor = ViewPlugin.fromClass(class {
  constructor(private readonly view: EditorView) {
    this.look();
  }
  update(): void {
    this.look();
  }
  private look(): void {
    const { view } = this;
    if (isRich(view.state)) view.requestMeasure({ key: this, read: () => {}, write: () => {
      for (const cursor of view.scrollDOM.querySelectorAll('.cm-fat-cursor')) {
        if (cursor.textContent !== OBJECT) continue;
        const { anchor, head } = view.state.selection.main;
        const id = noteAt(view.state, { head: anchor < head ? head - 1 : head, onLetter: true });
        cursor.textContent = (id && noteNumbers(view.state.field(richField).spans, view.state.field(metaField).objects).get(id)) || '\u00a0';
      }
    } });
  }
});

/** Where a command such as `ciw` or `o` has changed something, and nothing has been written yet of what goes there. */
let begun: EditorView | undefined;
/** What a command takes away and what is written in its place are one thing to undo, as in Vim. The history always puts together what has this name. */
const together = [
  EditorState.transactionFilter.of((tr) => (begun?.state === tr.startState && tr.docChanged && tr.annotation(Transaction.userEvent) === 'input.type'
    ? { changes: tr.changes, selection: tr.selection, effects: tr.effects, scrollIntoView: tr.scrollIntoView, annotations: Transaction.userEvent.of('input.type.compose') } : tr)),
  EditorView.updateListener.of(({ view, docChanged, selectionSet }) => {
    if (view === begun && (docChanged || selectionSet) && !getCM(view)?.curOp?.isVimOp) begun = undefined;
  }),
];

/** Whether what comes now is written in the place of something that a command has just taken away. */
export const isChanging = (view: EditorView): boolean => begun === view;

/** The engine takes a step back when somebody stops writing, and the last letter may be one that takes two steps, as an emoji does. */
const onLetters = EditorState.transactionFilter.of((tr) => {
  const { selection } = tr;
  if (!selection?.main.empty || selection.ranges.length > 1) return tr;
  const { head } = selection.main;
  if (!head || !/^[\ud800-\udbff][\udc00-\udfff]$/.test(tr.newDoc.sliceString(head - 1, head + 1))) return tr;
  return [tr, { selection: { anchor: head - 1 }, sequential: true }];
});

export function vimMode(): Extension {
  return [Prec.highest([vim(), nothing]), underCursor, together, onLetters, registerFlag.of(() => pasting > 0)];
}

/** Connects a new editor: messages, the command line and changes of mode go to the host. `closed`: the command line has gone. */
export function attachVim(view: EditorView, bar: HTMLElement, say: (message: string, lasting: boolean) => void, closed?: () => void): void {
  const cm = getCM(view)! as Cm & { openNotification: unknown };
  cm.state.statusbar = bar;
  (cm.state.vimPlugin as { updateStatus: () => void }).updateStatus = () => {
    if (current !== view) return; // The line at the bottom belongs to the text on the page.
    const { dialog } = cm.state;
    // Putting it in again would take the focus from it, and then it would close.
    const had = !!bar.firstChild;
    if (dialog ? dialog.parentElement !== bar : had) bar.replaceChildren(...(dialog ? [dialog] : []));
    if (had && !dialog) closed?.();
    host.changed();
  };
  cm.openNotification = (node: Node, options?: { duration?: number }) => {
    const text = translate(node.textContent ?? '');
    if (text) say(text, options?.duration === 0);
    return () => {};
  };
  const { openDialog, getSearchCursor, addOverlay } = cm;
  cm.openDialog = (prompt, ...rest) => openDialog.call(cm, asked(prompt), ...rest);
  cm.getSearchCursor = (query, pos) => getSearchCursor.call(cm, lenient(query), pos);
  cm.addOverlay = ({ query }) => addOverlay.call(cm, { query: lenient(query) });
  cm.on('vim-mode-change', ({ mode }: { mode: string }) => {
    begun = mode === 'insert' && cm.curOp?.lastChange ? view : undefined;
    host.changed();
  });
  cm.on('vim-keypress', () => {
    // An operator typed twice means the whole line, but in `iiw` the second i belongs to the target.
    const { inputState } = cm.state.vim!;
    if (inputState.operator === 'fox-italic' && inputState.operatorShortcut?.endsWith('i')) inputState.operatorShortcut += ' ';
    host.changed();
  });
  view.scrollDOM.classList.add('cm-vimMode');
}

/**
 * In Vim, any sign may have a backslash in front of it, and a bracket by itself is only a bracket.
 * Here neither is a pattern at all: `\-`, which the engine writes itself for `*` on a dash, and
 * the end of `](address)`.
 */
const lenient = (query: RegExp): RegExp => new RegExp(anyQuotes(query.source).replace(
  /\[(?:\\.|[^\]\\])*\]|\\([^\p{L}\p{N}^$\\.*+?()[\]{}|/])|\\.|(?<=[^(|])\{\d+(?:,\d*)?\}|([\]{}])/gsu,
  (all, sign?: string, bracket?: string) => sign ?? (bracket ? `\\${bracket}` : all),
), query.flags);

/** What it asks on the command line. Its note about regular expressions is left out, and Tab does not leave it: there it fills in what a command wants. */
function asked(prompt: Element): Element {
  const input = prompt.querySelector('input');
  const command = prompt.textContent?.trimStart().startsWith(':');
  prompt.addEventListener('keydown', (event) => {
    const { key, shiftKey } = event as KeyboardEvent;
    if (key !== 'Tab') return;
    event.preventDefault();
    if (command && input) host.complete(input, shiftKey ? -1 : 1);
  });
  for (const event of ['input', 'blur']) input?.addEventListener(event, () => host.complete(input));
  prompt.querySelectorAll(':scope > span + span').forEach((note) => note.remove());
  const word = prompt.querySelector('strong');
  if (word) word.parentElement!.textContent = `${t('vim.replaceWith', { new: word.textContent ?? '' })} `;
  return prompt;
}

/** The engine speaks English, and in its own way. */
function translate(message: string): string | undefined {
  const text = message.replace(/^Error: |Press ENTER or type command to continue$/g, '').trim();
  const rules: [RegExp, (m: RegExpExecArray) => string | undefined][] = [
    [/^(\d+) lines yanked/, (m) => (Number(m[1]) > 2 ? t('vim.copied', { count: Number(m[1]) }) : undefined)],
    [/^Not an editor command "?:?(.*?)"?$/, (m) => t('vim.noCommand', { name: m[1] })],
    [/^(No match(es)? |Pattern not )found|^No matches for /, () => t('vim.noMatch')],
    [/^Found (\d+) matches for pattern/, (m) => t('vim.matches', { count: Number(m[1]) })],
    [/^Unknown option: (.*)$/, (m) => t('set.unknown', { name: m[1] })],
    [/^No such mapping: (.*)$/, (m) => t('vim.notMapped', { keys: m[1] })],
    [/^Invalid mapping: (.*)$/, (m) => t('vim.cannotMap', { keys: m[1] })],
    [/^Invalid regex: (.*)$/i, (m) => t('vim.badPattern', { pattern: m[1] })],
    [/^No previous (substitute )?regular expression/, () => t('vim.noSearch')],
    [/^Mark not set/, () => t('vim.noMark')],
    [/^No word under cursor/, () => t('vim.noWord')],
    [/^Argument (is )?required|^Regular Expression missing/, () => t('vim.incomplete')],
    [/^Substitutions should be/, () => t('vim.substitute')],
    [/^(?:Invalid argument|Trailing characters): (.*)$/, (m) => t('vim.cannotUse', { what: m[1] })],
    [/^-+Registers-+\s*(.*)$/s, (m) => t('vim.registers', { list: m[1].trim().replace(/\s*\n\s*/g, '   ') || t('vim.none') })],
    [/^-+Marks-+\s*mark\tline\tcol\s*(.*)$/s, (m) => t('vim.marks', { list: m[1].trim().replace(/\t(\d+)\t(\d+)/g, (_, line, column) => ` ${Number(line) + 1}, ${column}`).replace(/\n/g, '   ') || t('vim.none') })],
    [/^Codemirror-vim version.*/, () => t('vim.version', { version: host.version() })],
  ];
  for (const [pattern, say] of rules) {
    const match = pattern.exec(text);
    if (match) return say(match);
  }
  return text;
}
