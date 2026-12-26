import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { undo, history } from '@codemirror/commands';
import { describe, expect, it } from 'vitest';
import { latexMode } from '../src/renderer/editor/latex';
import { markdownMode } from '../src/renderer/editor/markdown';
import { insertNote, noteAt, noteStep, notesIn } from '../src/renderer/editor/notes';
import { metaField, recall, remember, richField, richText, setObject, withNotes } from '../src/renderer/editor/richtext';
import { insertSlice, selectedSlice } from '../src/renderer/editor/clipboard';
import { newNote, noteMarks, noteNumbers, noteText } from '../src/renderer/formats/notes';
import { countWords } from '../src/renderer/document';
import { newMeta } from '../src/shared/document';
import { BODY, OBJECT, plain } from '../src/shared/rich';

/** The bar is where the cursor is, before and after. */
const step = (text: string, { onLetter = false, tex = false } = {}) => {
  const head = text.indexOf('|');
  const state = EditorState.create({ doc: text.replace('|', ''), extensions: tex ? latexMode() : markdownMode(true) });
  const next = noteStep(state, { head, onLetter });
  if (!next) return undefined;
  const after = next.changes ? state.update({ changes: next.changes }).state.doc.toString() : state.doc.toString();
  return `${after.slice(0, next.to)}|${after.slice(next.to)}`;
};

describe('a note in Markdown', () => {
  it('has its mark in the text, and is written at the end', () => {
    expect(step('Räven hade en hatt.| Den var liten.\n')).toBe('Räven hade en hatt.[^1] Den var liten.\n\n[^1]: |\n');
    expect(step('Räven hade en hatt.|')).toBe('Räven hade en hatt.[^1]\n\n[^1]: |');
    expect(step('|')).toBe('[^1]\n\n[^1]: |');
    expect(step('Hatt.| \n\n\n')).toBe('Hatt.[^1]\n\n[^1]: |\n');
  });
  it('comes after the word, or after the sign, that one is on', () => {
    const at = (text: string) => step(text, { onLetter: true })!.split('\n')[0];
    expect(at('Rä|ven sade.')).toBe('Räven[^1] sade.');
    expect(at('Räven sade|.')).toBe('Räven sade.[^1]');
    expect(at('Räven| sade.')).toBe('Räven[^1] sade.');
    expect(at('Rä|vens bäst-före-datum')).toBe('Rävens[^1] bäst-före-datum');
    expect(at('Rävens |bäst-före-datum')).toBe('Rävens bäst-före-datum[^1]');
  });
  it('gets its number from its place, and the ones after it get new ones', () => {
    expect(step('A.[^1] B.| C.[^2]\n\n[^1]: Ett.\n[^2]: Två.\n')).toBe('A.[^1] B.[^2] C.[^3]\n\n[^1]: Ett.\n[^2]: |\n[^3]: Två.\n');
    expect(step('A.| B.[^1] C.[^2]\n\n[^1]: Ett.\n\n[^2]: Två.\n')).toBe('A.[^1] B.[^2] C.[^3]\n\n[^1]: |\n\n[^2]: Ett.\n\n[^3]: Två.\n');
    expect(step('A.[^1] B.[^2] C.|\n\n[^1]: Ett.\n[^2]: Två.\n\n    Mer om två.\n')).toBe('A.[^1] B.[^2] C.[^3]\n\n[^1]: Ett.\n[^2]: Två.\n\n    Mer om två.\n[^3]: |\n');
  });
  it('leaves names that somebody has thought of alone', () => {
    expect(step('A.[^hatt] B.|\n\n[^hatt]: En hatt.\n')).toBe('A.[^hatt] B.[^1]\n\n[^hatt]: En hatt.\n[^1]: |\n');
    expect(step('A.[^2] B.| C.[^1]\n\n[^2]: Två.\n[^1]: Ett.\n')).toBe('A.[^2] B.[^3] C.[^1]\n\n[^2]: Två.\n[^3]: |\n[^1]: Ett.\n');
  });
  it('is gone to from its mark, and back from there', () => {
    const text = 'A.[^1] B.[^2] C.\n\n[^1]: Ett.\n[^2]: Två.\n';
    expect(step(text.replace('B.[^2]', 'B.[^|2]'), { onLetter: true })).toBe(text.replace('Två.', 'Två.|'));
    expect(step(text.replace('B.[^2]', 'B.[^2]|'))).toBe(text.replace('Två.', 'Två.|'));
    expect(step(text.replace('Två.', 'T|vå.'))).toBe(text.replace('B.[^2]', 'B.[^2]|'));
    expect(step(text.replace('[^1]: Ett.', '|[^1]: Ett.'))).toBe(text.replace('A.[^1]', 'A.[^1]|'));
    expect(step('A.\n\n[^1]: Ingens.|')).toBeUndefined();
  });
  it('gets what it says, if it only has a mark', () => {
    expect(step('A.[^1|] B.', { onLetter: true })).toBe('A.[^1] B.\n\n[^1]: |');
  });
  it('is not a note in code', () => {
    const state = EditorState.create({ doc: '`[^1]` [^2]\n\n```\n[^3]: x\n```\n', extensions: markdownMode(true) });
    expect(notesIn(state)).toMatchObject({ marks: [{ name: '2' }], notes: [] });
  });
});

describe('a note in LaTeX', () => {
  it('is written where it stands', () => {
    expect(step('He had a h|at. It was small.', { tex: true, onLetter: true })).toBe('He had a hat\\footnote{|}. It was small.');
    expect(step('A hat.\\footnote{Bou|ght \\emph{at} an auction.} It', { tex: true })).toBe('A hat.\\footnote{Bought \\emph{at} an auction.}| It');
    expect(step('A hat.\\foot|note{Bought.} It', { tex: true, onLetter: true })).toBe('A hat.\\footnote{Bought.|} It');
    expect(step('A hat.\\footnote{Bought.}| It', { tex: true })).toBe('A hat.\\footnote{Bought.|} It');
  });
});

describe('a note in a Word document', () => {
  const editor = (text: string) => new EditorView({ state: EditorState.create({ doc: text, extensions: [history(), richText(plain(text.split('\n').length), newMeta('ET Book', 'indent'))] }) });
  const said = ({ state }: EditorView) => noteMarks(state.field(richField).spans, state.field(metaField).objects).map(({ value }) => noteText(state.field(metaField), state.field(metaField).objects[value]));
  const write = (view: EditorView, id: string, text: string) => view.dispatch({ effects: setObject.of({ id, object: newNote({ text, lines: [BODY], spans: [], objects: {} }) }) });

  it('is one character in the text, and can be undone', () => {
    const view = editor('En hatt. En pipa.');
    const id = insertNote(view, { head: 4, onLetter: true })!;
    expect(view.state.doc.toString()).toBe(`En hatt${OBJECT}. En pipa.`);
    expect(noteAt(view.state, { head: 7, onLetter: true })).toBe(id);
    expect(noteAt(view.state, { head: 8, onLetter: false })).toBe(id);
    write(view, id, 'Liten.');
    expect(said(view)).toEqual(['Liten.']);
    undo(view);
    expect(said(view)).toEqual(['']);
    undo(view);
    expect(view.state.doc.toString()).toBe('En hatt. En pipa.');
    expect(said(view)).toEqual([]);
  });
  it('becomes two when it is copied, and stays one when it is moved', () => {
    const view = editor('En hatt.\nSlut.');
    write(view, insertNote(view, { head: 8, onLetter: false })!, 'Liten.');
    view.dispatch({ selection: { anchor: 0, head: 9 } });
    const slice = selectedSlice(view);
    insertSlice(view, slice, view.state.doc.lineAt(view.state.doc.length));
    expect(said(view)).toEqual(['Liten.', 'Liten.']);
    expect([...noteNumbers(view.state.field(richField).spans, view.state.field(metaField).objects).values()]).toEqual(['1', '2']);
    view.dispatch({ changes: { from: 0, to: 9 } });
    expect(said(view)).toEqual(['Liten.']);
    insertSlice(view, slice, { from: 0, to: 0 });
    expect(said(view)).toEqual(['Liten.', 'Liten.']);
  });
  it('goes along to another document', () => {
    const [one, other] = [editor('En hatt.'), editor('Något annat.')];
    write(one, insertNote(one, { head: 8, onLetter: false })!, 'Liten.');
    one.dispatch({ selection: { anchor: 0, head: 9 } });
    remember(selectedSlice(one), one.state.field(metaField));
    const { slice, effects } = withNotes(other.state, recall(`En hatt.${OBJECT}`)!);
    expect(effects).toHaveLength(1);
    insertSlice(other, slice, { from: 0, to: 0 });
    expect(said(other)).toEqual(['Liten.']);
  });
});

describe('counting words', () => {
  it('leaves out what a note is called, but not what it says', () => {
    expect(countWords('Hatten[^1] var ny.\n\n[^1]: På auktion.')).toBe(5);
    expect(countWords('Hatten [^var] ny.')).toBe(2);
  });
});
