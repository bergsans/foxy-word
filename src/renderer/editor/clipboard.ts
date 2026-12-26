// Formatted text to and from other programs, as HTML.
import { EditorView } from '@codemirror/view';
import type { Extension } from '@codemirror/state';
import { cut, isPlain, plain, type Slice } from '../../shared/rich';
import { fromHtml, toHtml } from '../formats/html';
import { isRich, metaField, recall, richField, withNotes, withSlice } from './richtext';

export function selectedSlice(view: EditorView): Slice {
  const { state } = view;
  const { from, to } = state.selection.main;
  if (isRich(state)) return cut(state.field(richField), state.doc, from, to);
  const text = state.sliceDoc(from, to);
  return { text, ...plain(text.split('\n').length) };
}

/** Puts formatted text in the document, in place of the selection. */
export function insertSlice(view: EditorView, brought: Slice, at: { from: number; to: number } = view.state.selection.main): void {
  const { slice, effects } = withNotes(view.state, brought);
  view.dispatch({
    changes: { from: at.from, to: at.to, insert: slice.text },
    selection: { anchor: at.from + slice.text.length },
    annotations: withSlice.of(slice), effects,
    userEvent: 'input.paste',
    scrollIntoView: true,
  });
}

export const richClipboard: Extension = EditorView.domEventHandlers({
  copy(event, view) {
    if (view.state.selection.main.empty || !isRich(view.state)) return false;
    const slice = selectedSlice(view);
    event.clipboardData?.setData('text/plain', slice.text);
    if (!isPlain(slice)) event.clipboardData?.setData('text/html', toHtml(slice, view.state.field(metaField)));
    event.preventDefault();
    return false;
  },
  cut(event, view) {
    if (view.state.selection.main.empty || !isRich(view.state)) return false;
    const slice = selectedSlice(view);
    event.clipboardData?.setData('text/plain', slice.text);
    if (!isPlain(slice)) event.clipboardData?.setData('text/html', toHtml(slice, view.state.field(metaField)));
    event.preventDefault();
    view.dispatch(view.state.replaceSelection(''), { userEvent: 'delete.cut' });
    return true;
  },
  paste(event, view) {
    if (!isRich(view.state)) return false;
    const html = event.clipboardData?.getData('text/html');
    if (!html) return false;
    // What was copied here is known with everything that is in it, notes included.
    const text = event.clipboardData!.getData('text/plain').replace(/\r\n?/g, '\n');
    const slice = (text && recall(text)) || fromHtml(html);
    if (!slice.text || isPlain(slice)) return false;
    event.preventDefault();
    // The engine moves to insert mode when something is pasted; wait for that.
    setTimeout(() => insertSlice(view, slice));
    return true;
  },
});
