// One text in two places at once, for whoever wants to see the beginning while writing the end. It
// belongs to the first of the two editors, which has everything that can be undone. The other one
// only shows it, and what happens in either of them happens in both.
import { isolateHistory, redo, undo } from '@codemirror/commands';
import { Annotation, Transaction, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { metaField, patchRich, resetRich, richField, setMeta, setObject } from './richtext';

const owners = new WeakMap<EditorView, EditorView>();
const twins = new WeakMap<EditorView, EditorView>();
/** It has happened in the other one already. */
const echo = Annotation.define<true>();

export const ownerOf = (view: EditorView): EditorView => owners.get(view) ?? view;
export function join(owner: EditorView, twin: EditorView): void {
  owners.set(twin, owner);
  twins.set(owner, twin);
}
export function part(twin: EditorView): void {
  twins.delete(ownerOf(twin));
  owners.delete(twin);
}

export const alike: Extension = EditorView.updateListener.of(({ view, transactions }) => {
  const other = owners.get(view) ?? twins.get(view);
  if (!other) return;
  for (const tr of transactions) {
    const formed = tr.effects.some((effect) => effect.is(patchRich) || effect.is(resetRich) || effect.is(setMeta) || effect.is(setObject));
    if (tr.annotation(echo) || !(tr.docChanged || formed)) continue;
    const rich = tr.state.field(richField, false);
    const [event, isolated] = [tr.annotation(Transaction.userEvent), tr.annotation(isolateHistory)];
    other.dispatch({
      changes: tr.changes, effects: rich ? [resetRich.of(rich), setMeta.of(tr.state.field(metaField))] : [],
      annotations: [echo.of(true), Transaction.addToHistory.of(owners.has(view) && tr.annotation(Transaction.addToHistory) !== false), ...(event ? [Transaction.userEvent.of(event)] : []), ...(isolated ? [isolateHistory.of(isolated)] : [])],
    });
  }
});

/** `u` and `Ctrl-R`, wherever somebody is. */
export function undoIn(view: EditorView, forth = false): boolean {
  const owner = ownerOf(view);
  const done = (forth ? redo : undo)(owner);
  if (done && owner !== view) view.dispatch({ selection: owner.state.selection, scrollIntoView: true });
  return done;
}
