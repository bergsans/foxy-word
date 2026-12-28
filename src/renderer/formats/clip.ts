// What has been copied or cut, in the form that is wanted where it is pasted. A Word document wants
// formatted text, Markdown wants its signs, a program wants nothing but the letters, and most other
// programs take HTML.
import { newMeta, type DocMeta } from '../../shared/document';
import { BODY, isPlain, OBJECT, PAGE_BREAK, samePara, SOFT_BREAK, without, type Slice } from '../../shared/rich';
import { fromHtml, toHtml, type FindPicture } from './html';
import { fromMarkdown, toMarkdown } from './markdown';

/** What a program puts on the computer's clipboard. */
export interface Content {
  text: string;
  html?: string;
  /** When there is a picture and no text. */
  picture?: Uint8Array;
  /** Written beside a picture that is copied here, so that it is known when it comes back. */
  id?: string;
}

/** Formatted text. A part of a paragraph has no `lines`, and takes after the paragraph that it ends up in. */
export interface Form extends Slice {
  objects: DocMeta['objects'];
}

export interface Clip {
  /** Nothing but the text. Whole lines have the line break after them. */
  text: string;
  /** The same with its form, and without that line break. */
  form?: Form;
  /** The text is Markdown. `midway`: it begins in the middle of a line, where the signs that begin a line mean nothing. `see`: how the pictures are found that it says where they are. */
  markdown?: { midway: boolean; see?: FindPicture };
  /** The text does as it is in Markdown too, since there is nothing about it but the words. */
  ready?: boolean;
  /** A rectangle. */
  block?: boolean;
  /** Whole lines, even if there is nothing on them but a line break or a picture. */
  whole?: boolean;
  /** Several lines from another program. Vim would put them into the middle of a word, where nobody wants them. */
  apart?: boolean;
  /** A picture and nothing else, from another program. */
  picture?: Uint8Array;
}

/** Where something is put in: what stands before it and after it on the same line. */
export interface Place {
  before: string;
  after: string;
  /** It gets lines of its own, and these are the lines above and below. */
  lines?: boolean;
  /** It takes the place of something that was marked, so there are no line breaks to bring. */
  inside?: boolean;
}

const withObjects = (objects: DocMeta['objects']): DocMeta => ({ ...newMeta('', 'space'), objects });
const paragraph = (form: Form): Form['lines'] => (form.lines.length ? form.lines : [BODY]);
const edge = (text: string): string => /[ \u00a0]*$/.exec(text)![0];
export const isLines = ({ text, block, whole }: Clip): boolean => !block && text.endsWith('\n') && (whole || text.length > 1);
/** The picture, when it is that and nothing else. */
export function pictureIn({ text, picture, form }: Clip): Uint8Array | undefined {
  if (picture || text.trim() || form?.text !== OBJECT) return picture;
  const [object] = Object.values(form.objects);
  return object?.kind === 'image' ? object.data : undefined;
}
/** When it is an address and nothing else. */
export const addressIn = ({ text }: Clip): string | undefined => /^\s*((?:https?:\/\/|mailto:)\S+)\s*$/i.exec(text)?.[1];

/** Formatted text as nothing but text. */
export function bare({ text, spans, objects }: Form): string {
  const tables = new Map(spans.filter(({ mark }) => mark === 'object').map(({ from, value }) => [from, objects[value]?.rows]));
  return text
    .replace(new RegExp(OBJECT, 'g'), (_, at: number) => tables.get(at)?.map((row) => row.join('\t')).join('\n') ?? '')
    .replace(new RegExp(`[${SOFT_BREAK}${PAGE_BREAK}]`, 'g'), '\n');
}

// ---------------------------------------------------------------- from other programs

/** Written beside Markdown that is copied here, so that it is known when it comes back. */
const OURS = '<meta name="generator" content="Foxy Word, Markdown">';
const PROGRAMMERS = /mono|menlo|monaco|consolas|courier|\bhack\b|iosevka|meslo|inconsolata|\bcode\b|terminus/i;

/** A piece of a program. What it looks like means nothing there, and every space means something. */
function isProgram(html: string, text: string): boolean {
  // An editor for programs puts it in a box, with a typeface where all letters are as wide.
  const [box = ''] = /<(?:div|span|code)\b[^>]*>/i.exec(html) ?? [];
  if (/white-space:\s*pre\s*[;"']/i.test(box) && PROGRAMMERS.test(box)) return true;
  // What comes from a terminal is made into HTML by the Mac. Its lines are short, unlike those of a novel in Courier.
  const fonts = [...html.matchAll(/^\s*p\.p\d+\s*\{[^}]*\bfont:\s*([^;}]+)/gim)].map(([, font]) => font);
  return fonts.length > 0 && fonts.every((font) => PROGRAMMERS.test(font)) && !text.split('\n').some((line) => line.length > 140);
}

export function clipFrom({ text, html, picture }: Content): Clip {
  if (picture && !text.trim()) return { text: '', picture };
  // Programs end their lines in many ways, and leave signs in the text that nobody sees.
  const said = text.replace(/\r\n?|[\v\f\u2028\u2029]/g, '\n').replace(/[\u00ad\u200b\ufeff\ufffc]/g, '');
  const apart = said.trim().includes('\n');
  const bareText: Clip = { text: said, ...(apart && { apart }) };
  if (!html || !/<\w/.test(html) || html.trim() === text.trim()) return bareText;
  if (html.includes(OURS)) return { ...bareText, markdown: { midway: false } };
  const { text: words, lines, spans, objects } = isProgram(html, said) ? { text: '', lines: [], spans: [], objects: {} } : fromHtml(html);
  if (!words.trim()) return bareText;
  // Three clicks on a paragraph in a browser take the line breaks after it too.
  const marked = said.replace(/\n+$/, '') || words;
  const plain = isPlain({ lines, spans });
  if (words.includes('\n')) {
    // Long lines without empty ones between them are paragraphs, and those run together in Markdown.
    const ready = plain && (/\n\s*\n/.test(marked) || !marked.split('\n').some((line) => line.length > 90));
    return { text: marked, form: { text: words, lines, spans, objects }, ready, apart: true };
  }
  if (plain) return { text: marked };
  // A space at the end of what was marked belongs to it as much as the words do.
  const [before, after] = [/^[ \u00a0]?/.exec(marked)![0], edge(marked).slice(0, 1)];
  const moved = spans.map((span) => ({ ...span, from: span.from + before.length, to: span.to + before.length }));
  return { text: marked, form: { text: before + words + after, lines: samePara(lines[0], BODY) ? [] : lines, spans: moved, objects } };
}

// ---------------------------------------------------------------- to the texts here

const forms = new WeakMap<Clip, Form>();
/** What it looks like. For Markdown that is what its signs say. */
function formOf(clip: Clip): Form | undefined {
  if (!clip.markdown) return clip.form;
  const known = forms.get(clip);
  if (known) return known;
  // With something in front of it, a number or a dash does not begin a list.
  const lead = clip.markdown.midway ? '.' : '';
  const { text, lines, spans, meta: { objects } } = fromMarkdown(lead + clip.text.replace(/\n+$/, ''), withObjects({}), clip.markdown.see);
  const form: Form = {
    text: text.slice(lead.length), objects,
    lines: lines.length === 1 && !isLines(clip) && samePara(lines[0], BODY) ? [] : lines,
    spans: lead ? spans.map((span) => ({ ...span, from: Math.max(0, span.from - 1), to: span.to - 1 })).filter(({ from, to }) => to > from) : spans,
  };
  forms.set(clip, form);
  return form;
}

/** For a Word document. Nothing, when there is no more to it than the text. */
export function asForm(clip: Clip): Form | undefined {
  const all = clip.block ? undefined : formOf(clip);
  // There is no way to fetch a picture that is somewhere else.
  const form = all && without(all, (id) => all.objects[id]?.kind === 'image' && !all.objects[id].data);
  return form && isPlain(form) && form.text === clip.text.replace(/\n$/, '') ? undefined : form;
}
/** Whether it has to begin on a line of its own, and whether what comes after it has to. A heading and a list do, when it is more than some words from one. */
export function alone(clip: Clip, form: Form, { before, after, inside }: Place): [boolean, boolean] {
  const whole = isLines(clip) && !inside;
  if (!whole && !form.text.includes('\n')) return [false, false];
  const plainly = (at: number) => samePara(form.lines.at(at) ?? BODY, BODY) && form.text !== OBJECT;
  return [/\S/.test(before) && !plainly(0), /\S/.test(after) && (whole || !plainly(-1))];
}

/** Formatted text as a part of a line in Markdown. */
function within(form: Form): string {
  const { text, spans, objects } = without(form, (id) => !form.objects[id]?.address);
  // A sign that begins a line is looked at more closely than the others, so something stands before it for a while.
  const moved = spans.map((span) => ({ ...span, from: span.from + 1, to: span.to + 1 }));
  return toMarkdown({ text: `.${text}`, lines: [BODY], spans: moved, meta: withObjects(objects) }).text.trimEnd().slice(1) + edge(text);
}

/** For Markdown. `taken`: the highest number that a note has there already. */
export function asMarkdown(clip: Clip, place: Place, taken = 0): string {
  const { before, after, lines, inside } = place;
  const { form, text } = clip;
  const [above, below] = [/\S/.test(before), /\S/.test(after)];
  /** Paragraphs have empty lines between them, and their neighbours want that too. */
  const between = (said: string) => `${above ? '\n' : ''}${said}\n${below ? '\n' : ''}`;
  // An address is one everywhere, and a program is not to be interpreted.
  if (clip.markdown || clip.block || clip.ready || !form || addressIn(clip) || (form.lines.length && form.lines.every(({ style }) => style === 'code')))
    return lines && clip.apart && !clip.markdown && /\S[^\S\n]*\n\s*\n/.test(text.trimEnd()) ? between(text.trimEnd()) : text;
  const single = !form.text.includes('\n');
  if (single && !lines && (above || below) && (inside || !isLines(clip))) return within(form);
  const whole = toMarkdown({ ...form, lines: paragraph(form), meta: withObjects(form.objects) }).text.trimEnd();
  const said = taken ? whole.replace(/(?<!\\)\[\^(\d+)\]/g, (_, number) => `[^${Number(number) + taken}]`) : whole;
  if (lines) return between(said);
  const [first, last] = alone(clip, form, place);
  return `${first ? '\n\n' : ''}${said}${last ? '\n\n' : single ? edge(form.text) : ''}`;
}

// ---------------------------------------------------------------- to other programs

/** What another program gets: always the text, and HTML when there is a form to speak of. A picture by itself is only a picture. */
export function forOthers(clip: Clip): Content {
  const picture = pictureIn(clip);
  if (picture) return { text: clip.text, picture };
  const form = clip.block ? undefined : formOf(clip);
  if (!form?.text || (isPlain(form) && !form.text.includes('\n'))) return { text: clip.text };
  let html = toHtml({ ...form, lines: paragraph(form) }, withObjects(form.objects));
  // A part of a paragraph goes into the paragraph where it is put.
  if (!form.lines.length) html = html.replace(/^<p>([\s\S]*?)<\/p>/, '$1');
  html = html.replaceAll('<span class="tab">', '<span class="Apple-tab-span" style="white-space:pre">').replaceAll('<span class="page-break"></span>', '');
  return { text: clip.text, html: (clip.markdown ? OURS : '') + html };
}
