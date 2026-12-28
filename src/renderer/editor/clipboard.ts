// Copying and pasting in a text: what is taken from it, and what is put into it, in the form that
// the text has.
import { deleteLine } from '@codemirror/commands';
import { language, syntaxTree } from '@codemirror/language';
import { ChangeSet, EditorSelection, Facet, findClusterBreak, type EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { cut, plain, without, type Slice } from '../../shared/rich';
import { pictureAddress } from '../document';
import { addressIn, alone, asForm, asMarkdown, bare, isLines, type Clip, type Form, type Place } from '../formats/clip';
import { isTex } from './latex';
import { seePicture } from './markdown';
import { notesIn } from './notes';
import { belongings, isRich, metaField, recall, remember, richField, setMark, withNotes, withSlice, type TextRange } from './richtext';
import { isChanging, modeOf, press, rest } from './vim';

/** What a note says is written here. There are no notes in a note, and no pictures. */
export const inNote = Facet.define<true>();
const isMarkdown = (state: EditorState): boolean => !isRich(state) && !isTex(state) && !!state.facet(language);
const LITERAL = /^(?:FencedCode|CodeBlock|InlineCode|HTMLBlock|HTMLTag|Comment|CommentBlock|ProcessingInstruction|ProcessingInstructionBlock|Frontmatter|URL)$/;
/** Whether the signs of Markdown mean nothing at a place, as in a piece of a program. */
function isLiteral(state: EditorState, at: number): boolean {
  for (let node = syntaxTree(state).resolveInner(at, -1); node.parent; node = node.parent)
    if (LITERAL.test(node.name) && at > node.from && (at < node.to || node.name === 'CodeBlock' || (node.name === 'FencedCode' && node.getChildren('CodeMark').length < 2))) return true;
  return false;
}

// ---------------------------------------------------------------- taking

/** A piece of formatted text as something that has been copied. */
export function clipOf(state: EditorState, slice: Slice, whole: boolean): Clip {
  const meta = state.field(metaField);
  const text = whole && slice.text.endsWith('\n') ? slice.text.slice(0, -1) : slice.text;
  const objects = { ...belongings(slice, meta) };
  // Other programs cannot come here for a picture.
  for (const [id, object] of Object.entries(objects)) if (object.kind === 'image') objects[id] = { ...object, src: pictureAddress(meta, object) ?? object.src };
  const form: Form = {
    text, objects,
    spans: slice.spans.map((span) => ({ ...span, to: Math.min(span.to, text.length) })),
    // A part of a paragraph takes after the paragraph where it ends up.
    lines: whole || text.includes('\n') ? slice.lines.slice(0, text.split('\n').length) : [],
  };
  return { text: bare(form) + (whole ? '\n' : ''), form, ...(whole && { whole }) };
}
/** Text that has been taken from `at` in a text without any form. */
export function textClip(state: EditorState, text: string, at: number, whole = false): Clip {
  const clip: Clip = { text, ...(whole && { whole }) };
  if (!isMarkdown(state) || isLiteral(state, at)) return clip;
  const line = state.doc.lineAt(at);
  return { ...clip, markdown: { midway: /\S/.test(line.text.slice(0, at - line.from)), see: state.facet(seePicture) } };
}
function clipAt(state: EditorState, from: number, to: number, whole: boolean): Clip {
  // Three clicks take the line break after the paragraph, and that makes it a whole one.
  if (!whole && to > from + 1 && state.sliceDoc(to - 1, to) === '\n') [to, whole] = [to - 1, true];
  if (isRich(state)) return clipOf(state, cut(state.field(richField), state.doc, from, to), whole);
  return textClip(state, state.sliceDoc(from, to) + (whole ? '\n' : ''), from, whole);
}

/** What is marked, or the line that one is on when nothing is. */
export function taken(view: EditorView): Clip {
  const { state } = view;
  const { ranges, main } = state.selection;
  if (ranges.length > 1 && ranges.some((range) => !range.empty)) return { text: ranges.map(({ from, to }) => state.sliceDoc(from, to)).join('\n'), block: true };
  const whole = main.empty || modeOf(view) === 'visual line';
  if (!whole) return clipAt(state, main.from, main.to, false);
  const last = state.doc.lineAt(main.to > main.from && state.sliceDoc(main.to - 1, main.to) === '\n' ? main.to - 1 : main.to);
  return clipAt(state, state.doc.lineAt(main.from).from, last.to, true);
}
/** Takes it away. Vim does it where it can, and has then been told what it was. */
export function takeAway(view: EditorView, told: (clip: Clip) => void): void {
  const { state } = view;
  if (modeOf(view) === 'normal') rest(view);
  if (!/insert|replace/.test(modeOf(view))) return press(view, modeOf(view) === 'normal' ? 'dd' : 'd');
  told(taken(view));
  if (state.selection.main.empty) deleteLine(view);
  else view.dispatch(state.replaceSelection(''), { userEvent: 'delete.cut', scrollIntoView: true });
}

// ---------------------------------------------------------------- putting

/** Where something goes. `lines`: on lines of its own, above or below the one that is there. */
export interface Spot extends TextRange {
  lines?: 'above' | 'below';
}

/** What is around it there. `instead`: it takes the place of the whole line, and is to have lines of its own there. */
function placeOf({ doc }: EditorState, { from, to, lines }: Spot, instead = false): Place {
  const [first, last] = [doc.lineAt(from), doc.lineAt(to)];
  const line = (number: number) => (number >= 1 && number <= doc.lines ? doc.line(number).text : '');
  if (instead) return { before: line(first.number - 1), after: line(last.number + 1), lines: true };
  if (lines === 'below') return { before: last.text, after: line(last.number + 1), lines: true };
  if (lines === 'above') return { before: line(first.number - 1), after: first.text, lines: true };
  return { before: first.text.slice(0, from - first.from), after: last.text.slice(to - last.from) };
}

/** What has been copied, written the way that a text without form is written. */
function written(state: EditorState, clip: Clip, spot: Spot, inside: boolean): string {
  if (!isMarkdown(state) || isLiteral(state, spot.from)) return clip.text;
  const numbers = Object.keys(clip.form?.objects ?? {}).length ? notesIn(state) : { marks: [], notes: [] };
  const highest = Math.max(0, ...[...numbers.marks, ...numbers.notes].map(({ name }) => Number(name) || 0));
  const { before, after, lines } = placeOf(state, spot);
  // Several paragraphs from another program in place of an empty line.
  if (clip.apart && !lines && !before.trim() && !after.trim()) return asMarkdown(clip, placeOf(state, spot, true), highest).replace(/\n$/, '');
  return asMarkdown(clip, { before, after, lines, inside }, highest);
}

/** What has been copied, for a place in this text. With a form, when the text is one that has it. `inside`: whole lines come without the line break after them, since there is one. */
function fitted(state: EditorState, clip: Clip, spot: Spot, inside = false): { text: string; form?: Form } {
  const rich = isRich(state) ? asForm(clip) : undefined;
  const form = rich && state.facet(inNote).length ? without(rich, (id) => /^(?:note|image)$/.test(rich.objects[id]?.kind ?? '')) : rich;
  let text = form?.text ?? written(state, clip, spot, inside);
  if (form && !spot.lines) {
    const [first, last] = alone(clip, form, { ...placeOf(state, spot), inside });
    text = `${first ? '\n' : ''}${text}${last ? '\n' : ''}`;
    if (isLines(clip) && !inside && !last) text += '\n';
  }
  if (spot.lines && !text.endsWith('\n')) text += '\n';
  return { text: inside && text === clip.text && isLines(clip) ? text.slice(0, -1) : text, form };
}

/** The text for one of Vim's registers, when it is to be put in there. Its form is remembered, since a register only holds text. */
export function forRegister(state: EditorState, clip: Clip, spot: Spot, whole: boolean): string {
  const { text, form } = fitted(state, clip, spot);
  if (isRich(state)) remember(form ?? { text, ...plain(1) }, form);
  return whole && !text.endsWith('\n') ? `${text}\n` : text;
}

/** An address that is pasted on marked words is where they lead. */
function link(view: EditorView, { from, to }: TextRange, address: string): boolean {
  const { state } = view;
  const words = state.sliceDoc(from, to);
  if (/\n/.test(words) || !words.trim() || addressIn({ text: words })) return false;
  if (isRich(state)) setMark(view, [{ from, to }], 'link', address);
  else {
    if (!isMarkdown(state) || isLiteral(state, from)) return false;
    let fits = true;
    syntaxTree(state).iterate({ from, to, enter: (node) => {
      if (node.from >= to || node.to <= from) return;
      // What begins in a link ends in it, and there is no link in a link.
      if ((node.from > from && node.to > to) || (node.from < from && node.to < to) || /^(?:Link|Image|URL|Autolink|NoteReference)$/.test(node.name)) fits = false;
    } });
    if (!fits) return false;
    view.dispatch({ changes: [{ from, insert: '[' }, { from: to, insert: `](${address})` }], userEvent: 'input.paste', scrollIntoView: true });
  }
  return true;
}

/** Puts something in the text, in place of what is marked, or where one is, or `there`. Somebody who was writing goes on writing, and nobody else begins to. */
export function put(view: EditorView, clip: Clip, there?: Spot): void {
  const { state } = view;
  const { doc, selection } = state;
  if (state.readOnly || !(clip.text || clip.form)) return;
  const writing = /insert|replace/.test(modeOf(view));
  const marked = !there && selection.ranges.some((range) => !range.empty);
  let spots: Spot[] = selection.ranges.filter((range) => !marked || !range.empty).map(({ from, to }) => ({ from, to: to > from + 1 && state.sliceDoc(to - 1, to) === '\n' ? to - 1 : to }));
  if (there) spots = [there];
  else if (!writing && !marked) {
    const { head } = selection.main;
    const line = doc.lineAt(head);
    // On the last letter of a line there is no way to stand after it, but that is where one wants to go on.
    const atEnd = head < line.to && line.from + findClusterBreak(line.text, head - line.from) === line.to;
    const at = atEnd ? line.to : head;
    spots = [{ from: at, to: at }];
    if (line.length && (isLines(clip) || clip.apart)) spots = atEnd ? [{ from: line.to, to: line.to, lines: 'below' }] : [{ from: line.from, to: line.from, lines: 'above' }];
  }
  if (!writing) rest(view);
  const address = marked && spots.length === 1 && addressIn(clip);
  if (address && link(view, spots[0], address)) return;

  const pieces = spots.map((spot) => {
    const { text, form } = fitted(state, clip, spot, !spot.lines && (marked || !writing));
    return { form, text: spot.lines === 'below' ? `\n${text.slice(0, -1)}` : text };
  });
  const [{ form, text }] = pieces;
  if (form) remember(form, form);
  const known = form && recall(text);
  const { slice, effects } = known ? withNotes(state, known) : { slice: undefined, effects: [] };
  // Several lines cannot stand beside each other in the rows of a rectangle.
  const several = marked && text.includes('\n');
  const changes = ChangeSet.of(spots.map(({ from, to }, i) => ({ from, to, insert: i && several ? '' : pieces[i].text })), doc.length);
  const after = changes.apply(doc);
  const ends = spots.map(({ to }) => {
    const at = changes.mapPos(to, 1);
    const line = after.lineAt(at);
    return EditorSelection.cursor(!writing && at === line.to && at > line.from ? line.from + findClusterBreak(line.text, at - line.from, false) : at);
  });
  view.dispatch({
    changes, effects, selection: writing ? EditorSelection.create(ends) : EditorSelection.create([ends[0]]),
    annotations: slice ? withSlice.of(slice) : [],
    // `ciw` and a paste are one thing to take back.
    userEvent: isChanging(view) ? 'input.type.compose' : 'input.paste', scrollIntoView: true,
  });
}
