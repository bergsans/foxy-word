// Notes in the text: putting one in, and going from its mark to what it says and back again. In
// Markdown and LaTeX the notes are a part of the text. In a Word document they have a place of
// their own, and only the mark is here.
import { isolateHistory } from '@codemirror/commands';
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { objectId } from '../formats/docx-read';
import { newNote, noteKind, noteMarks } from '../formats/notes';
import { OBJECT } from '../../shared/rich';
import { closing, isTex } from './latex';
import { metaField, paraAt, richField, setObject, withSlice } from './richtext';

/** Where somebody is, and whether there is a letter under the cursor or only a place between two. */
export interface Here {
  head: number;
  onLetter: boolean;
}

/** After the word that one is in, or after the sign that one is on. A note never ends up in the middle of a word. */
export function placeForNote({ doc }: EditorState, { head, onLetter }: Here): number {
  const { from, text } = doc.lineAt(head);
  const at = head - from;
  if (!onLetter) return head;
  const [word] = /^[\p{L}\p{N}](?:[\p{L}\p{N}]|[’'-](?=[\p{L}\p{N}]))*/u.exec(text.slice(at)) ?? [];
  if (word) return head + word.length;
  return at < text.length && /\S/.test(text[at]) ? head + String.fromCodePoint(text.codePointAt(at)!).length : head;
}

// ---------------------------------------------------------------- in the text itself

export interface Step {
  changes?: { from: number; to?: number; insert: string }[];
  /** Where to go, in the text as it is after that. */
  to: number;
  /** There is something to write there. */
  write?: boolean;
}

interface Mark {
  from: number;
  to: number;
  name: string;
}
/** The marks, and what the notes say. `said` is where that begins. */
export function notesIn(state: EditorState): { marks: Mark[]; notes: (Mark & { said: number })[] } {
  const { doc } = state;
  const marks: Mark[] = [];
  const notes: (Mark & { said: number })[] = [];
  (ensureSyntaxTree(state, doc.length, 1000) ?? syntaxTree(state)).iterate({ enter({ name, from, to, node }) {
    if (name === 'NoteReference') marks.push({ from, to, name: doc.sliceString(from + 2, to - 1) });
    if (name !== 'NoteDefinition') return;
    const label = node.getChild('NoteLabel')!;
    const said = label.to + /^[ \t]*/.exec(doc.sliceString(label.to, doc.lineAt(label.to).to))![0].length;
    notes.push({ from, to: Math.max(said, from + doc.sliceString(from, to).trimEnd().length), name: doc.sliceString(label.from + 2, label.to - 2), said });
  } });
  return { marks, notes };
}

const isNumber = (name: string): boolean => /^[1-9]\d*$/.test(name);

function inMarkdown(state: EditorState, here: Here): Step | undefined {
  const { doc } = state;
  const { head } = here;
  const { marks, notes } = notesIn(state);
  const inside = notes.find(({ from, to }) => head >= from && head <= doc.lineAt(to).to);
  if (inside) {
    // One that has no mark in the text is nowhere to go back to.
    const mark = marks.find(({ name, from }) => name === inside.name && !(from >= inside.from && from < inside.to));
    return mark && { to: mark.to };
  }
  const on = marks.find(({ from, to }) => (here.onLetter ? head >= from && head < to : head > from && head <= to));
  const known = on && notes.find(({ name }) => name === on.name);
  if (known) return { to: known.to };

  const at = on ? on.to : placeForNote(state, here);
  const before = marks.filter(({ from }) => from < at);
  const order = [...new Set(marks.map(({ name }) => name))];
  /** Where the notes are numbered in the order that they come, they go on being that. */
  const tidy = !on && order.every((name, i) => name === String(i + 1)) && notes.every(({ name }) => !isNumber(name) || order.includes(name));
  const numbers = [...marks, ...notes].map(({ name }) => name).filter(isNumber).map(Number);
  const number = tidy ? new Set(before.map(({ name }) => name)).size + 1 : Math.max(0, ...numbers) + 1;
  const name = on?.name ?? String(number);
  const changes: Required<NonNullable<Step['changes']>[number]>[] = [];
  if (tidy) for (const each of [...marks, ...notes]) if (Number(each.name) >= number) changes.push({ from: each.from + 2, to: each.from + 2 + each.name.length, insert: String(Number(each.name) + 1) });
  if (!on) changes.push({ from: at, to: at, insert: `[^${name}]` });

  // What it says goes beside what its neighbours say, or to the end of the text.
  const noteOf = (mark: Mark | undefined) => mark && notes.find((note) => note.name === mark.name);
  const above = noteOf(before.findLast((mark) => mark !== on && noteOf(mark)));
  const below = above ? undefined : noteOf(marks.find((mark) => mark.from >= at && noteOf(mark))) ?? notes[0];
  const label = `[^${name}]: `;
  const gap = notes.slice(1).map(({ from }, i) => doc.sliceString(notes[i].to, from)).find((between) => /^\s*\n\s*$/.test(between)) ?? '\n';
  let place: { from: number; to: number; insert: string; within: number };
  if (above) place = { from: above.to, to: above.to, insert: `${gap}${label}`, within: gap.length + label.length };
  else if (below) place = { from: below.from, to: below.from, insert: `${label}${gap}`, within: label.length };
  else {
    const text = doc.toString();
    const end = Math.max(text.trimEnd().length, at);
    place = { from: end, to: doc.length, insert: `\n\n${label}${text.endsWith('\n') ? '\n' : ''}`, within: 2 + label.length };
  }
  changes.push(place);
  // The mark comes first, when the two of them are put in at the same place.
  changes.sort((a, b) => a.from - b.from || Number(a === place) - Number(b === place));
  const moved = changes.slice(0, changes.indexOf(place)).reduce((sum, { from, to, insert }) => sum + insert.length - (to - from), 0);
  return { changes: changes.map(({ from, to, insert }) => ({ from, to, insert })), to: place.from + moved + place.within, write: true };
}

function inLatex(state: EditorState, here: Here): Step {
  const text = state.doc.toString();
  const { head } = here;
  for (const { index, 0: command } of text.matchAll(/\\(?:footnote|thanks|endnote)(?:\[[^\]]*\])?\{/g)) {
    const open = index + command.length - 1;
    const end = closing(text, open);
    if (end < 0 || head < index || head > end + (here.onLetter ? 0 : 1)) continue;
    // From the command into it, and from anywhere in it to what comes after.
    return head <= open || head > end ? { to: end } : { to: end + 1 };
  }
  const at = placeForNote(state, here);
  return { changes: [{ from: at, insert: '\\footnote{}' }], to: at + 10, write: true };
}

/** What there is to do: put a note in, go to the one that is there, or go back to its mark. Nothing, when there is no mark to go back to. */
export const noteStep = (state: EditorState, here: Here): Step | undefined => (isTex(state) ? inLatex(state, here) : inMarkdown(state, here));

// ---------------------------------------------------------------- in a Word document

/** The note whose mark one is on, or that one has just passed while writing. */
export function noteAt(state: EditorState, { head, onLetter }: Here): string | undefined {
  const at = onLetter ? head : head - 1;
  return noteMarks(state.field(richField).spans, state.field(metaField).objects).find(({ from }) => from === at)?.value;
}
/** Puts in the mark of a new one, and gives its name. Nothing, where there is no text for it to stand in. */
export function insertNote(view: EditorView, here: Here): string | undefined {
  const { state } = view;
  const at = placeForNote(state, here);
  const para = paraAt(state, at);
  if (/^(?:block|code)$/.test(para.style)) return undefined;
  const { objects } = state.field(metaField);
  const kinds = new Set(noteMarks(state.field(richField).spans, objects).map(({ value }) => noteKind(objects[value])));
  const id = objectId();
  view.dispatch({
    changes: { from: at, insert: OBJECT }, selection: { anchor: at + 1 },
    // Where all of the others are at the end of the text, so is this one.
    effects: setObject.of({ id, object: newNote(undefined, kinds.size === 1 && kinds.has('endnote') ? 'endnote' : 'footnote') }),
    annotations: [withSlice.of({ text: OBJECT, lines: [para], spans: [{ from: 0, to: 1, mark: 'object', value: id }] }), isolateHistory.of('full')],
    userEvent: 'input.note', scrollIntoView: true,
  });
  return id;
}
