// Pictures in the text. In a Word document they are in the document itself, as one character on a line
// of its own. In Markdown and LaTeX the text only says where they are.
import type { ChangeSpec, EditorState, Line } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import type { DocObject } from '../../shared/document';
import { isHeading, nextPara, OBJECT, tidyPara, type Para, type Slice } from '../../shared/rich';
import { objectId } from '../formats/docx-read';
import { sizedTo } from '../formats/html';
import { pictureLatex } from '../formats/latex-write';
import { fitting, grounded, LINE, lineWidth, resized, type Size } from '../formats/pictures';
import { isTex } from './latex';
import { mentionedIn, seePicture } from './markdown';
import { isRich, metaField, paraAt, richField, setObject, withSlice, type TextRange } from './richtext';
import { modeOf } from './vim';

/** One that is to be put into the text. */
export interface Putting extends Size {
  data: Uint8Array;
  /** What it shows, in words. */
  label: string;
  /** Where it is, seen from a text that does not hold it. */
  address?: string;
  /** How much of the width of the lines it takes, in percent, when somebody has decided that. */
  share?: number;
}
/** Where: at a line, and above or below what is there. Otherwise where somebody is. */
export interface Where {
  at: number;
  above?: boolean;
}

const ofLine = (points: number): number => Math.min(100, (points / LINE) * 100);
/** An address as it can stand in Markdown. Letters stay as they are, so that it can be read. */
const written = (address: string): string => address.replace(/[\s()<>%#?\\"]/g, (sign) => `%${sign.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);
const quoted = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
/** Markdown has no words for how large it is, but HTML has. */
const markdownFor = ({ address = '', label, share }: Pick<Putting, 'address' | 'label' | 'share'>): string =>
  share === undefined ? `![${label.replace(/[[\]\\]/g, '\\$&')}](${written(address)})` : `<img src="${quoted(address)}" alt="${quoted(label)}" width="${Math.round(share)}%">`;

/** Each of them gets a line of its own. Whoever was writing goes on below them, and otherwise one is on the last of them. `instead`: something has just been taken away to make room for them. */
export function insertPictures(view: EditorView, pictures: readonly Putting[], where?: Where, instead = false): void {
  if (!pictures.length) return;
  const { state } = view;
  const writing = !where && /insert|replace/.test(modeOf(view));
  const at = where?.at ?? state.selection.main.head;
  // The history puts together what has this name with what came before it.
  const userEvent = instead ? 'input.type.compose' : 'input.picture';
  if (isRich(state)) intoRich(view, pictures, at, !!where?.above, writing, userEvent);
  else intoText(view, pictures, at, !!where?.above, writing, userEvent);
}

function intoRich(view: EditorView, pictures: readonly Putting[], at: number, above: boolean, writing: boolean, userEvent: string): void {
  const { state } = view;
  const { doc } = state;
  const line = doc.lineAt(at);
  const para = paraAt(state, line.from);
  const across = lineWidth(state.field(metaField));
  const objects = pictures.map(({ data, label, ...size }) => ({ id: objectId(), object: { kind: 'image', xml: '', data, label, ...fitting(size, across) } as DocObject }));
  // It does not begin further in, as a paragraph would that comes after another one.
  const next = para.list ? tidyPara({ style: 'body', level: (para.level ?? 0) + 1 }) : nextPara(para);
  const own: Para[] = pictures.map(() => tidyPara({ ...next, first: false }));
  const empty = !line.length;
  if (empty) own[0] = isHeading(para) ? own[0] : tidyPara({ ...para, first: para.list ? undefined : false });
  const body = pictures.map(() => OBJECT).join('\n');
  // Somebody who writes needs an empty line to go on with.
  const more = writing && (line.number === doc.lines || doc.line(line.number + 1).length > 0);
  const lead = empty || above ? '' : '\n';
  const tail = !empty && above ? '\n' : more ? '\n' : '';
  const slice: Slice = {
    text: lead + body + tail,
    lines: [...(lead ? [para] : []), ...own, ...(tail ? [above && !empty ? para : nextPara({ ...next, align: undefined })] : [])],
    spans: objects.map(({ id }, i) => ({ from: lead.length + i * 2, to: lead.length + i * 2 + 1, mark: 'object', value: id })),
  };
  const from = empty || above ? line.from : line.to;
  const last = from + lead.length + body.length - 1;
  view.dispatch({
    changes: { from, insert: slice.text }, annotations: withSlice.of(slice), effects: objects.map((each) => setObject.of(each)),
    selection: { anchor: writing ? last + 2 : last }, scrollIntoView: true, userEvent,
  });
}

const isWritten = (state: EditorState, n: number): boolean => {
  const { text } = state.doc.line(n);
  return /\S/.test(text) && !(isTex(state) && /^\s*\\(?:begin|end)\{document\}/.test(text));
};
/** A paragraph can be several lines, and nothing is put into the middle of it. This is its last line, or its first one for what goes above it. */
export function edgeOf(state: EditorState, at: number, above = false): Line {
  const { doc } = state;
  let line = doc.lineAt(at);
  const step = above ? -1 : 1;
  if (isWritten(state, line.number)) while (line.number + step >= 1 && line.number + step <= doc.lines && isWritten(state, line.number + step)) line = doc.line(line.number + step);
  return line;
}

function intoText(view: EditorView, pictures: readonly Putting[], at: number, above: boolean, writing: boolean, userEvent: string): void {
  const { state } = view;
  const { doc } = state;
  const tex = isTex(state);
  const said = pictures.map((each) => (tex ? pictureLatex(each.address ?? '', (each.share ?? ofLine(each.width)) / 100) : markdownFor(each)));
  const whole = tex ? doc.toString() : '';
  const begins = whole.indexOf('\\begin{document}');
  if (begins >= 0 && at <= begins + 16) [at, above] = [begins + 16, false];
  const isText = (n: number) => n >= 1 && n <= doc.lines && isWritten(state, n);
  const line = edgeOf(state, at, above);
  const empty = !line.text.trim();
  const below = !empty && !above;
  const lead = below ? '\n\n' : isText(line.number - 1) ? '\n' : '';
  let tail = !empty && above ? '\n\n' : isText(line.number + 1) ? '\n' : '';
  const body = said.join('\n\n');
  if (writing) tail = `\n\n${tail}`;
  const [from, to] = empty ? [line.from, line.to] : below ? [line.to, line.to] : [line.from, line.from];
  const changes: ChangeSpec[] = [{ from, to, insert: lead + body + tail }];
  let moved = 0;
  if (tex && begins >= 0 && !/\\usepackage(?:\[[^\]]*\])?\{[^}]*\bgraphicx\b/.test(whole.slice(0, begins))) {
    const insert = '\\usepackage{graphicx}\n';
    changes.unshift({ from: begins, insert });
    moved = insert.length;
  }
  const start = from + moved + lead.length;
  view.dispatch({ changes, selection: { anchor: writing ? start + body.length + 2 : start + body.length - said[said.length - 1].length }, scrollIntoView: true, userEvent });
}

// ---------------------------------------------------------------- larger and smaller

/** The picture that somebody is on, or the only one that is marked. */
export function pictureAt(state: EditorState): { id: string; object: DocObject } | undefined {
  if (!isRich(state)) return undefined;
  const { from, to, head, empty } = state.selection.main;
  const { objects } = state.field(metaField);
  const found = state.field(richField).spans.filter((span) => span.mark === 'object' && objects[span.value]?.kind === 'image' && (empty ? span.from === head || span.to === head : span.from < to && span.to > from));
  const one = found.find((span) => span.from === head) ?? found[0];
  return one && (empty || found.length === 1) ? { id: one.value, object: objects[one.value] } : undefined;
}

/** One that the text only says where it is. */
interface Said extends TextRange {
  /** How much of the lines it takes, in percent, and how much it would take if nobody had said anything about it. */
  share: number;
  own?: number;
  written(share: number): string;
}
function saidAt(state: EditorState): Said | undefined {
  const { head } = state.selection.main;
  const line = state.doc.lineAt(head);
  const all = isTex(state) ? saidInLatex(line) : saidInMarkdown(state, line);
  return all.find(({ from, to }) => head >= from && head <= to) ?? (all.length === 1 ? all[0] : undefined);
}
const saidInLatex = ({ text, from: start }: { text: string; from: number }): Said[] =>
  [...text.matchAll(/\\includegraphics\s*(?:\[([^\]]*)\])?(\{[^}]*\})/g)].map(({ index, 0: whole, 1: options = '', 2: name }) => {
    const [, share] = /\bwidth\s*=\s*([\d.]*)\s*\\(?:line|text|column)width/.exec(options) ?? [];
    const others = options.split(',').filter((option) => option.trim() && !/^\s*(?:width|height|scale)\s*=/.test(option));
    return {
      from: start + index, to: start + index + whole.length, share: share === undefined ? 100 : Number(share || 1) * 100,
      written: (next) => `\\includegraphics[${[`width=${(next / 100).toFixed(2)}\\linewidth`, ...others].join(',')}]${name}`,
    };
  });
function saidInMarkdown(state: EditorState, { from: start, to: end }: TextRange): Said[] {
  return mentionedIn(state, start, end).filter(({ from, to }) => from >= start && to <= end).map(({ from, to, address, label, width }) => {
    const seen = state.facet(seePicture)(address);
    const own = seen && ofLine(seen.width);
    const now = seen && width ? ofLine(sizedTo(seen, width).width) : /%\s*$/.test(width ?? '') ? Number.parseFloat(width!) : own;
    const source = state.sliceDoc(from, to);
    return {
      from, to, own, share: now ?? 100,
      written: (share) => {
        const tag = source.startsWith('<') ? source.replace(/\s(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '') : '';
        // Markdown says it better, when there is nothing to say about the size.
        const usual = own !== undefined && Math.abs(share - own) < 0.5;
        if (!tag || (usual && /^<img\s+src="[^"]*"\s+alt="[^"]*"\s*\/?>$/i.test(tag))) return markdownFor({ address, label, share: usual ? undefined : share });
        return tag.replace(/\s*(\/?>)$/, ` width="${Math.round(share)}%"$1`);
      },
    };
  });
}
/** Whether `+` and `-` are about a picture. */
export const onPicture = (state: EditorState): boolean => !!(isRich(state) ? pictureAt(state) : saidAt(state));

/** Shares of the width of the lines that a picture can have. */
const STEPS = [5, 8, 10, 15, 20, 25, 30, 33, 40, 50, 60, 67, 75, 80, 90, 100];
const nextShare = (now: number, to: 1 | -1 | { share: number }): number =>
  typeof to === 'object' ? Math.max(1, Math.min(100, to.share)) : to > 0 ? (STEPS.find((step) => step > now + 0.5) ?? 100) : (STEPS.findLast((step) => step < now - 0.5) ?? now);
/** One step larger or smaller, or just so much. Gives the share that it has now, or nothing when it is of a kind that cannot be changed. `id`: another one than the one that somebody is on. */
export function resizePicture(view: EditorView, to: 1 | -1 | { share: number }, id?: string): number | undefined {
  const { state } = view;
  if (!isRich(state)) {
    const said = saidAt(state);
    if (!said) return undefined;
    const next = nextShare(said.share, to);
    const insert = said.written(next);
    if (insert !== state.sliceDoc(said.from, said.to)) view.dispatch({ changes: { from: said.from, to: said.to, insert }, selection: { anchor: said.from }, userEvent: 'format.picture' });
    return Math.round(next);
  }
  const found = id ? { id, object: state.field(metaField).objects[id] } : pictureAt(state);
  if (!found?.object?.width) return undefined;
  const across = lineWidth(state.field(metaField));
  const now = (found.object.width / across) * 100;
  const next = nextShare(now, to);
  const object = resized(found.object, (across * next) / 100);
  if (!object) return undefined;
  if (Math.abs(next - now) > 0.01) view.dispatch({ effects: setObject.of({ id: found.id, object }), userEvent: 'format.picture' });
  return Math.round(next);
}

/** Pictures that float beside the text and are alone in their paragraphs go into them, so that they stand where the paragraphs do. */
export function ground({ state }: EditorView, ranges: readonly TextRange[]): ReturnType<typeof setObject.of>[] {
  const { objects } = state.field(metaField);
  const lines = ranges.flatMap(({ from, to }) => {
    const first = state.doc.lineAt(from).number;
    return Array.from({ length: state.doc.lineAt(to).number - first + 1 }, (_, i) => state.doc.line(first + i));
  }).filter(({ text }) => text.trim() === OBJECT);
  return lines.flatMap((line) => {
    const id = state.field(richField).spans.find((span) => span.mark === 'object' && span.from >= line.from && span.to <= line.to)?.value;
    const object = id && objects[id]?.kind === 'image' ? grounded(objects[id]) : undefined;
    return object ? [setObject.of({ id: id!, object })] : [];
  });
}
