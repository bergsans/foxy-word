// Formatted text in the editor: the state, undo, and how it is drawn.
import { invertedEffects } from '@codemirror/commands';
import { Annotation, EditorState, Facet, RangeSet, StateEffect, StateField, type Extension, type Range, type Transaction } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { t } from '../../shared/i18n';
import type { DocMeta, DocObject } from '../../shared/document';
import {
  addSpan, applyPatch, BODY, clearSpans, covered, cut, follow, inherited, isHeading, isPlain, mapPatch, marksAt, OBJECT,
  PAGE_BREAK, patchOf, plain, samePara, SOFT_BREAK, startsWithIndent, tidyPara,
  type Inserted, type Mark, type Para, type Patch, type Rich, type Slice, type Span,
} from '../../shared/rich';
import { fontStack } from '../fonts';
import { objectId } from '../formats/docx-read';
import { newNote, noteKind, noteNumbers, noteOf, noteText } from '../formats/notes';
import { addressOf, lineWidth, pictureData } from '../formats/pictures';
import { pictureDom, widthOf } from './shown';

// ---------------------------------------------------------------- state

export const patchRich = StateEffect.define<Patch>({ map: mapPatch });
export const resetRich = StateEffect.define<Rich>();
export const setMeta = StateEffect.define<Partial<DocMeta>>();
/** One of the things that stand in the text as one character: new, changed, or gone when there is none. */
export const setObject = StateEffect.define<{ id: string; object?: DocObject }>();
/** Formatting for whatever is typed next, chosen with nothing selected. */
export const setPending = StateEffect.define<readonly Pick<Span, 'mark' | 'value'>[] | null>();
/** The text this transaction inserts has formatting of its own. */
export const withSlice = Annotation.define<Slice>();
/** The text comes from one of Vim's registers. */
export const fromRegister = Annotation.define<boolean>();

/** Remembers formatting for text in the registers, which can only hold plain text. */
const remembered = new Map<string, Slice>();
/** What stands in it as one character, when that can go to another document. */
const carried = new Map<string, DocObject>();
type Belongings = Pick<DocMeta, 'objects' | 'parts'>;
/** What stands in a piece of a document as one character. The notes have everything that they say with them, and the pictures what they show. */
export function belongings({ spans }: Slice, meta: Belongings): DocMeta['objects'] {
  return Object.fromEntries(spans.flatMap(({ mark, value }) => {
    const object = mark === 'object' ? meta.objects[value] : undefined;
    const data = object?.kind === 'image' ? pictureData(meta, object) : undefined;
    if (data) return [[value, { kind: 'image', xml: '', data, label: object!.label, width: object!.width, height: object!.height }]];
    if (object?.kind !== 'note') return object ? [[value, object]] : [];
    const { text, lines, spans: looks } = noteOf(meta, object);
    return [[value, newNote({ text, lines, spans: looks.filter((span) => span.mark !== 'object' && span.mark !== 'anchor'), objects: {} }, noteKind(object))]];
  }));
}
/** A table that does not lean on the styles of its file. */
const isLoose = ({ rows, xml }: DocObject): boolean => !!rows && !/\b(?:r:(?:id|embed|link)|w:(?:tblStyle|pStyle|rStyle|numId))\b/.test(xml);
export function remember(slice: Slice, meta?: Belongings): void {
  const key = slice.text.replace(/\n$/, '');
  remembered.delete(key);
  if (isPlain(slice)) return;
  for (const [id, object] of Object.entries(meta ? belongings(slice, meta) : {})) if (object.kind === 'note' || object.data || isLoose(object)) carried.set(id, object);
  remembered.set(key, slice);
  if (remembered.size > 60) remembered.delete(remembered.keys().next().value!);
}

/** Finds the formatting for pasted text. `p` moves the line break to the front, and `3p` repeats it. */
export function recall(text: string): Slice | undefined {
  const core = text.replace(/^\n/, '').replace(/\n$/, '');
  const lead = text.startsWith('\n') && !remembered.has(text) ? 1 : 0;
  let slice = remembered.get(core);
  let times = 1;
  if (!slice) {
    for (const [key, candidate] of remembered) {
      if (!key || core.length <= key.length) continue;
      for (const joint of ['\n', '']) {
        const n = (core.length + joint.length) / (key.length + joint.length);
        if (Number.isInteger(n) && core === new Array(n).fill(key).join(joint)) [slice, times] = [candidate, n];
      }
    }
  }
  if (!slice) return undefined;
  const key = slice.text.replace(/\n$/, '');
  const keyLines = slice.lines.slice(0, key.split('\n').length);
  const joint = times > 1 && core.length === key.length * times ? '' : '\n';
  const lines: Para[] = lead ? [BODY] : [];
  const spans: Span[] = [];
  for (let i = 0; i < times; i++) {
    const offset = lead + i * (key.length + joint.length);
    spans.push(...slice.spans.map((s) => ({ ...s, from: Math.min(s.from, key.length) + offset, to: Math.min(s.to, key.length) + offset })));
    lines.push(...(joint || i === 0 ? keyLines : keyLines.slice(1)));
  }
  if (text.endsWith('\n') && text.length > lead + core.length) lines.push(BODY);
  return { text, lines, spans };
}

/**
 * A note that is put in from somewhere else comes with what it says, and a copy of one that is
 * still there becomes a note of its own. So does a picture, which can then have another size.
 * A table comes along too.
 */
export function withNotes(state: EditorState, slice: Slice): { slice: Slice; effects: StateEffect<unknown>[] } {
  const { objects } = state.field(metaField);
  const there = new Set(state.field(richField).spans.filter(({ mark }) => mark === 'object').map(({ value }) => value));
  const effects: StateEffect<unknown>[] = [];
  const spans = slice.spans.map((span) => {
    const known = objects[span.value];
    const object = span.mark === 'object' ? (known ?? carried.get(span.value)) : undefined;
    if (!object || (known && (!/^(?:note|image)$/.test(known.kind) || !there.has(span.value)))) {
      there.add(span.value);
      return span;
    }
    const id = there.has(span.value) ? objectId() : span.value;
    there.add(id);
    effects.push(setObject.of({ id, object }));
    return { ...span, value: id };
  });
  return effects.length ? { slice: { ...slice, spans }, effects } : { slice, effects };
}

/** Marks that are about looks only, and can be copied from one character to the next. */
const LOOKS: readonly Mark[] = ['bold', 'italic', 'underline', 'strike', 'code', 'highlight', 'sup', 'sub', 'font', 'size', 'color', 'rest'];

interface Pending {
  at: number;
  marks: readonly Pick<Span, 'mark' | 'value'>[];
}
const sameMarks = (a: readonly Pick<Span, 'mark' | 'value'>[], b: readonly Pick<Span, 'mark' | 'value'>[]): boolean =>
  a.length === b.length && a.every((x) => b.some((y) => x.mark === y.mark && x.value === y.value));

export const richField = StateField.define<Rich>({
  create: (state) => plain(state.doc.lines),
  update(rich, tr) {
    if (tr.docChanged) rich = follow(rich, tr.changes, tr.startState.doc, tr.newDoc, insertedBy(tr));
    for (const effect of tr.effects) {
      if (effect.is(resetRich)) rich = effect.value;
      else if (effect.is(patchRich)) rich = applyPatch(rich, effect.value, tr.newDoc);
    }
    return rich;
  },
});

function insertedBy(tr: Transaction): (text: string) => Inserted {
  const slice = tr.annotation(withSlice);
  const pasted = tr.annotation(fromRegister);
  const pending = tr.startState.field(pendingField, false);
  return (text) => {
    if (slice && slice.text === text) return { slice };
    if (pasted) return { slice: recall(text) };
    return pending ? { marks: pending.marks } : {};
  };
}

export const pendingField = StateField.define<Pending | null>({
  create: () => null,
  update(pending, tr) {
    for (const effect of tr.effects) if (effect.is(setPending)) return effect.value && { at: tr.newSelection.main.head, marks: effect.value };
    if (tr.docChanged) {
      let inserted = 0;
      let deletedAt = -1;
      tr.changes.iterChanges((fromA, toA, _fromB, _toB, text) => {
        inserted += text.length;
        if (toA > fromA) deletedAt = fromA;
      });
      if (inserted || deletedAt < 0 || tr.isUserEvent('undo') || tr.isUserEvent('redo')) return null;
      // `cw` on a bold word: what you type instead should be bold too.
      const rich = tr.startState.field(richField);
      const had = marksAt(rich.spans, deletedAt).filter((span) => LOOKS.includes(span.mark));
      const at = tr.changes.mapPos(deletedAt, -1);
      const now = inherited(tr.state.field(richField).spans, tr.newDoc, at);
      return sameMarks(had, now) ? null : { at, marks: had.map(({ mark, value }) => ({ mark, value })) };
    }
    return pending && tr.selection && tr.newSelection.main.head !== pending.at ? null : pending;
  },
});

export const metaField = StateField.define<DocMeta>({
  create: () => ({ font: 'ET Book', size: 12, paragraphs: 'indent', objects: {} }),
  update(meta, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setMeta)) meta = { ...meta, ...effect.value };
      else if (effect.is(setObject)) {
        const { id, object } = effect.value;
        const { [id]: _, ...objects } = meta.objects;
        meta = { ...meta, objects: object ? { ...objects, [id]: object } : objects };
      }
    }
    return meta;
  },
});

const undoable = invertedEffects.of((tr) => {
  const rich = tr.startState.field(richField);
  const before = tr.startState.doc;
  const effects: StateEffect<unknown>[] = [];
  tr.changes.iterChanges((fromA, toA, _fromB, _toB, text) => {
    if (toA > fromA || text.lines > 1) effects.push(patchRich.of(patchOf(rich, before, fromA, toA)));
  }, true);
  for (const effect of tr.effects) {
    if (effect.is(patchRich)) {
      const back = tr.changes.invertedDesc;
      effects.push(patchRich.of(patchOf(rich, before, back.mapPos(effect.value.from, -1), back.mapPos(effect.value.to, 1))));
    } else if (effect.is(resetRich)) {
      effects.push(resetRich.of(rich));
    } else if (effect.is(setMeta)) {
      const meta = tr.startState.field(metaField);
      effects.push(setMeta.of(Object.fromEntries(Object.keys(effect.value).map((k) => [k, meta[k as keyof DocMeta]]))));
    } else if (effect.is(setObject)) {
      effects.push(setObject.of({ id: effect.value.id, object: tr.startState.field(metaField).objects[effect.value.id] }));
    }
  }
  return effects;
});

/** Formatting of text that is about to be deleted, so that `d` followed by `p` can bring it back. */
const justDeleted: Slice[] = [];
export const takeDeleted = (text: string): Slice | undefined =>
  justDeleted.findLast((slice) => slice.text === text || `${slice.text}\n` === text || slice.text === `\n${text.replace(/\n$/, '')}`);
const watchDeletions = EditorView.updateListener.of((update) => {
  if (!update.docChanged) return;
  const rich = update.startState.field(richField);
  update.changes.iterChanges((fromA, toA) => {
    if (toA > fromA) justDeleted.push(cut(rich, update.startState.doc, fromA, toA));
  }, true);
  justDeleted.splice(0, Math.max(0, justDeleted.length - 30));
});

// ---------------------------------------------------------------- asking and changing

export const isRich = (state: EditorState): boolean => state.field(richField, false) !== undefined;

export interface TextRange {
  from: number;
  to: number;
}

/** Runs a change to the spans of each range as one undo step. */
function respan(view: EditorView, ranges: readonly TextRange[], change: (spans: readonly Span[], from: number, to: number) => Span[], event: string): void {
  const { state } = view;
  const rich = state.field(richField);
  const effects = ranges
    .filter((r) => r.to > r.from)
    .map(({ from, to }) => {
      const spans = change(rich.spans, from, to)
        .filter((s) => (s.mark === 'anchor' ? s.from >= from && s.from <= to : s.from < to && s.to > from))
        .map((s) => ({ ...s, from: Math.max(s.from, from), to: Math.min(s.to, to) }));
      return patchRich.of({ from, to, spans });
    });
  if (effects.length) view.dispatch({ effects, userEvent: event });
}

export function toggleMark(view: EditorView, ranges: readonly TextRange[], mark: Mark): void {
  const { state } = view;
  const { spans } = state.field(richField);
  if (ranges.every((r) => r.from === r.to)) {
    const pos = state.selection.main.head;
    const now = state.field(pendingField)?.marks ?? inherited(spans, state.doc, pos).map(({ mark: m, value }) => ({ mark: m, value }));
    const marks = now.some((m) => m.mark === mark) ? now.filter((m) => m.mark !== mark) : [...now, { mark, value: '' }];
    view.dispatch({ effects: setPending.of(marks) });
    return;
  }
  const on = ranges.every((r) => r.from === r.to || covered(spans, state.doc, r.from, r.to, mark));
  respan(view, ranges, (all, from, to) => (on ? clearSpans(all, from, to, mark) : addSpan(all, from, to, mark)), 'format.mark');
}

/** Sets a mark with a value, such as a typeface. An empty value removes it. */
export function setMark(view: EditorView, ranges: readonly TextRange[], mark: Mark, value: string): void {
  if (ranges.every((r) => r.from === r.to)) {
    const { state } = view;
    const now = state.field(pendingField)?.marks ?? inherited(state.field(richField).spans, state.doc, state.selection.main.head);
    const others = now.filter((m) => m.mark !== mark).map(({ mark: m, value: v }) => ({ mark: m, value: v }));
    view.dispatch({ effects: setPending.of(value ? [...others, { mark, value }] : others) });
    return;
  }
  respan(view, ranges, (all, from, to) => (value ? addSpan(all, from, to, mark, value) : clearSpans(all, from, to, mark)), 'format.mark');
}

export function clearLooks(view: EditorView, ranges: readonly TextRange[]): void {
  respan(view, ranges, (all, from, to) => clearSpans(all, from, to, LOOKS), 'format.clear');
}

/** Changes the paragraphs that the ranges touch. `more` belongs to the same change. */
export function setParas(view: EditorView, ranges: readonly TextRange[], change: (para: Para, index: number) => Para, more: readonly StateEffect<unknown>[] = []): void {
  const { state } = view;
  const rich = state.field(richField);
  const effects = ranges.map(({ from, to }) => {
    const patch = patchOf(rich, state.doc, state.doc.lineAt(from).from, state.doc.lineAt(to).to);
    return patchRich.of({ ...patch, lines: patch.lines!.map((para, i) => tidyPara({ ...change(para, i) })) });
  });
  view.dispatch({ effects: [...effects, ...more], userEvent: 'format.paragraph' });
}

export const paraAt = (state: EditorState, pos: number): Para => state.field(richField).lines[state.doc.lineAt(pos).number - 1] ?? BODY;

/** Which marks the cursor or the whole selection has, for the buttons. */
export function activeMarks(state: EditorState): Pick<Span, 'mark' | 'value'>[] {
  const { from, to, empty } = state.selection.main;
  const { spans } = state.field(richField);
  if (empty) return [...(state.field(pendingField)?.marks ?? inherited(spans, state.doc, from))];
  return spans.filter((s) => s.from < to && s.to > from && covered(spans, state.doc, from, to, s.mark, s.value));
}

// ---------------------------------------------------------------- numbering

const markerCache = new WeakMap<readonly Para[], (string | undefined)[]>();
const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const ROMAN: [number, string][] = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
const roman = (n: number): string => ROMAN.reduce((out, [value, sign]) => {
  while (n >= value) {
    out += sign;
    n -= value;
  }
  return out;
}, '');

/** The bullet or number in front of each line. */
export function markers(lines: readonly Para[]): (string | undefined)[] {
  const cached = markerCache.get(lines);
  if (cached) return cached;
  const counters: number[] = [];
  const out = lines.map((para) => {
    if (!para.list) {
      if (!para.level) counters.length = 0;
      return undefined;
    }
    const level = para.level ?? 0;
    if (para.list === 'bullet') {
      counters.length = Math.min(counters.length, level);
      return '•–◦'[level % 3];
    }
    counters.length = Math.min(counters.length, level + 1);
    while (counters.length <= level) counters.push(0);
    const n = ++counters[level];
    return `${[String(n), LETTERS[(n - 1) % 26], roman(n)][level % 3]}.`;
  });
  markerCache.set(lines, out);
  return out;
}

// ---------------------------------------------------------------- drawing

class BreakWidget extends WidgetType {
  constructor(readonly page: boolean) {
    super();
  }
  eq(other: BreakWidget): boolean {
    return other.page === this.page;
  }
  get lineBreaks(): number {
    return 1;
  }
  toDOM(): HTMLElement {
    const span = document.createElement('span');
    span.className = this.page ? 'fw-pagebreak' : 'fw-softbreak';
    if (this.page) span.title = t('bar.pageBreak');
    else span.append(document.createElement('br'));
    return span;
  }
}

class ObjectWidget extends WidgetType {
  constructor(readonly id: string, readonly object: DocObject | undefined, readonly width: string | undefined, readonly label = object?.label, readonly about = '') {
    super();
  }
  eq(other: ObjectWidget): boolean {
    return other.id === this.id && other.object === this.object && other.width === this.width && other.label === this.label;
  }
  toDOM(): HTMLElement {
    const { object } = this;
    if (object?.kind === 'image' && (object.data || object.src)) return pictureDom({ src: object.data ? addressOf(object.data) : object.src!, label: object.label ?? t('word.picture'), width: this.width, ratio: object.width && object.height && object.width / object.height, id: this.id });
    const span = document.createElement('span');
    span.className = `fw-object fw-object-${object?.kind ?? 'other'}`;
    if (!object) {
      span.textContent = '?';
    } else if (object.kind === 'table' && object.rows) {
      const table = document.createElement('table');
      for (const row of object.rows.slice(0, 30)) {
        const tr = table.insertRow();
        for (const cell of row) tr.insertCell().textContent = cell;
      }
      span.append(table);
      span.title = t('word.table');
    } else {
      span.textContent = this.label ?? t('word.object');
      span.title = object.kind === 'note' ? this.about : t('word.kept');
    }
    return span;
  }
  ignoreEvent(): boolean {
    return false;
  }
}

const markClass: Partial<Record<Mark, string>> = {
  bold: 'r-bold', italic: 'r-italic', underline: 'r-underline', strike: 'r-strike', code: 'r-code',
  highlight: 'r-highlight', sup: 'r-sup', sub: 'r-sub', link: 'r-link', ins: 'r-ins',
};
const simple = Object.fromEntries(Object.entries(markClass).map(([mark, name]) => [mark, Decoration.mark({ class: name })]));

function decorate(span: Span, meta: DocMeta): Decoration | undefined {
  switch (span.mark) {
    case 'font':
      return Decoration.mark({ attributes: { style: `font-family:${fontStack(span.value).replace(/"/g, "'")}` } });
    case 'size':
      return Decoration.mark({ attributes: { style: `font-size:calc(var(--text-size) * ${(Number(span.value) / meta.size).toFixed(3)})` } });
    case 'color':
      return Decoration.mark({ attributes: { style: `--ink:#${span.value}`, class: 'r-color' } });
    case 'link':
      return Decoration.mark({ class: 'r-link', attributes: { title: span.value } });
    case 'rest':
    case 'anchor':
    case 'object':
      return undefined;
    default:
      return simple[span.mark];
  }
}

function build(view: EditorView): DecorationSet {
  const { state } = view;
  const { doc } = state;
  const rich = state.field(richField);
  const meta = state.field(metaField);
  const numbers = markers(rich.lines);
  const notes = noteNumbers(rich.spans, meta.objects);
  const out: Range<Decoration>[] = [];
  const textSize = parseFloat(getComputedStyle(view.dom).getPropertyValue('--text-size')) || 19;
  const across = lineWidth(meta);

  for (const { from, to } of view.visibleRanges) {
    for (let pos = from; pos <= to; ) {
      const line = doc.lineAt(pos);
      const para = rich.lines[line.number - 1] ?? BODY;
      const classes = [`p-${para.style}`];
      const attributes: Record<string, string> = {};
      if (para.list) {
        classes.push('p-item', `p-${para.list}`);
        attributes['data-marker'] = numbers[line.number - 1]!;
      }
      if (para.level) attributes.style = `--level:${para.level}`;
      if (para.level && !para.list) classes.push('p-indented');
      if (para.align && para.align !== 'left') classes.push(`p-${para.align}`);
      if (startsWithIndent(rich.lines, (i) => doc.line(i + 1).length, line.number - 1, meta.paragraphs)) classes.push('p-first');
      if (meta.paragraphs === 'space' && !para.list && !isHeading(para)) classes.push('p-spaced');
      out.push(Decoration.line({ class: classes.join(' '), attributes }).range(line.from));

      for (let i = 0; i < line.text.length; i++) {
        const code = line.text.charCodeAt(i);
        if (code === 0x2028 || code === 0x0c) out.push(Decoration.replace({ widget: new BreakWidget(code === 0x0c) }).range(line.from + i, line.from + i + 1));
      }
      pos = line.to + 1;
    }
    for (const span of rich.spans) {
      if (span.from >= to || span.to <= from) continue;
      if (span.mark === 'object') {
        if (doc.sliceString(span.from, span.from + 1) !== OBJECT) continue;
        const object = meta.objects[span.value];
        const note = notes.get(span.value);
        const { width, height } = object ?? {};
        const wide = object?.kind === 'image' && width && height ? widthOf({ width, height }, across, meta.size, textSize / meta.size) : undefined;
        out.push(Decoration.replace({ widget: new ObjectWidget(span.value, object, wide, note, note && noteText(meta, object)) }).range(span.from, span.from + 1));
        continue;
      }
      const decoration = decorate(span, meta);
      if (decoration) out.push(decoration.range(Math.max(span.from, from), Math.min(span.to, to)));
    }
  }
  return RangeSet.of(out, true);
}

const drawing = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = build(view);
    }
    update(update: ViewUpdate) {
      if (
        update.docChanged || update.viewportChanged ||
        update.startState.field(richField) !== update.state.field(richField) ||
        update.startState.field(metaField) !== update.state.field(metaField)
      )
        this.decorations = build(update.view);
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

/** A picture has no letter to show the cursor on. It gets a frame when somebody is on it, or has marked it. */
const FRAMED = Decoration.mark({ class: 'is-framed', inclusive: true });
const frames = EditorView.decorations.compute(['selection', richField, metaField], (state) => {
  const { from, to, head, empty } = state.selection.main;
  const { objects } = state.field(metaField);
  return Decoration.set(state.field(richField).spans.filter((span) => span.mark === 'object' && objects[span.value]?.kind === 'image' && (empty ? span.from === head : span.from < to && span.to > from)).map((span) => FRAMED.range(span.from, span.to)), true);
});
const onPicture = EditorView.editorAttributes.compute(['selection', richField, metaField], (state): Record<string, string> => {
  const { head, from, to } = state.selection.main;
  // What is marked ends after the letter that Vim says that one is on.
  const at = head === to && from < to ? head - 1 : head;
  const { objects } = state.field(metaField);
  return state.field(richField).spans.some((span) => span.mark === 'object' && span.from === at && objects[span.value]?.kind === 'image') ? { class: 'on-picture' } : {};
});

/** The typeface and spacing of the whole document. */
const look = EditorView.contentAttributes.compute([metaField], (state) => {
  const { font } = state.field(metaField);
  return { style: `font-family:${fontStack(font)}`, 'data-paragraphs': state.field(metaField).paragraphs };
});

// ---------------------------------------------------------------- set up

export const registerFlag = Facet.define<() => boolean, () => boolean>({ combine: (values) => values[0] ?? (() => false) });
const markPastes = EditorState.transactionExtender.of((tr) => {
  // What is dragged from one place to another keeps its form, like what comes from a register.
  if (!tr.docChanged || !(tr.startState.facet(registerFlag)() || tr.isUserEvent('move.drop') || tr.isUserEvent('input.drop'))) return null;
  const texts: string[] = [];
  tr.changes.iterChanges((_fromA, _toA, _fromB, _toB, text) => void (text.length && texts.push(text.toString())), true);
  const known = texts.length === 1 && texts[0].includes(OBJECT) ? recall(texts[0]) : undefined;
  if (!known) return { annotations: fromRegister.of(true) };
  const { slice, effects } = withNotes(tr.startState, known);
  return { annotations: [fromRegister.of(true), withSlice.of(slice)], effects };
});

export function richText(rich: Rich, meta: DocMeta): Extension {
  return [
    richField.init(() => rich),
    metaField.init(() => meta),
    pendingField, undoable, watchDeletions, markPastes, drawing, frames, onPicture, look,
  ];
}

export const sameRich = (a: Rich, b: Rich): boolean =>
  a === b || (a.lines.length === b.lines.length && a.lines.every((p, i) => samePara(p, b.lines[i])) && JSON.stringify(a.spans) === JSON.stringify(b.spans));

export { SOFT_BREAK, PAGE_BREAK };
