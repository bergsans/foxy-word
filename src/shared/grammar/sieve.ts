// What a language model may do with somebody's sentence, which is very little: change the form of
// a word, move it, and put in or take out the smallest words. It answers with a whole sentence,
// and this is where that is taken apart, word by word. Commas, dashes, quotation marks and
// capital letters never come through, nor does a word that means something else.
import type { Tongue } from '../spelling/speller';
import { isSame, isTaste, isTense, plain } from './forms';

interface Edit {
  from: number;
  to: number;
  insert: string;
}
/** Something to say yes or no to. */
export interface Change {
  /** Whole words, so that it can be told what it is about. */
  from: number;
  to: number;
  /** What would stand there. */
  now: string;
  /** The same as little as possible, so that the text keeps its form. */
  edits: Edit[];
}

const list = (words: string) => new Set(words.split(' '));
const PREPOSITIONS: Record<Tongue, ReadonlySet<string>> = {
  en: list('about above across after against along among around as at before behind below beneath beside between beyond by despite down during except for from in inside into like near of off on onto out outside over past since through throughout to toward towards under until up upon with within without'),
  sv: list('i på av för med till från om under över vid hos mot mellan genom efter före innan utan inom utom bland kring runt längs ur åt enligt trots per'),
};
/** Small words that may be missing, or be there once too often. */
const SMALL: Record<Tongue, ReadonlySet<string>> = {
  en: list('a an the be am is are was were been being have has had having do does did it there to than who which'),
  sv: list('en ett den det de är var vara varit har hade haft ha att som sig'),
};
const NOT = /^(?:not|no|never|none|nothing|nobody|nowhere|neither|without|cannot|inte|icke|ej|aldrig|ingen|inget|inga|ingenting|varken|utan)$/;
/** Where these stand decides what they are about, so they stay there. */
const POINTERS = list('only even just also too still already always never often almost really actually perhaps bara endast enbart även också just till och med ens nästan redan kanske');
/** Something in the sentence that it can be before or after. */
const TIMES = /(?<!\p{L})(?:when|after|before|since|if|while|until|once|yesterday|tomorrow|ago|last|när|efter|innan|sedan|sen|om|medan|då|tills|igår|imorgon|förra|nyss)(?!\p{L})/iu;
/** When one of these stands before a verb, its form is not a matter of time: `has came`, `did he went`. */
const HELPS = /(?<![\p{L}'])(?:be|am|is|are|was|were|been|being|have|has|had|having|do|does|did|gets?|got|to|can|could|will|would|shall|should|may|might|must|cannot)(?!\p{L})|n't(?!\p{L})|'(?:s|re|ve|m|d|ll)(?!\p{L})/u;
const BE = /^(?:is|are|was|were|be|är|var|vara)$/;
/** After these, `att` is up to whoever writes. */
const WITHOUT_ATT = /^(?:försök|börja|slut|behöv|bruka|tänk|hoppa|lova|våga|orka|vägra|planera|fortsätt)/;

/** `i dag` and `idag`: written apart or together, as one likes. */
const APART = /^(?:i(?:dag|går|morgon|övermorgon|förrgår|kväll|natt|morse|fjol|stället|allafall|väg|gång|land|ordning|från|fråga|fred|fatt|akt|förväg)|överhuvudtaget|tvärtom|till(?:godo|rätta|vara|väga|känna|freds|handa|mötes|baka)|varsin|varsitt|varsina|awhile|alright|anymore|anytime|anyway|everyday|forever|onto|someday|sometime|underway)$/;
/** `more better`, `mest bäst`. */
const TWICE_MORE = /^(?:more|most|mer|mera|mest)$/;
const MORE = /(?:er|est|are|ast|re|st)$|^(?:worse|bäst|bättre)$/;

interface Word {
  text: string;
  from: number;
  to: number;
}
const wordsOf = (text: string): Word[] => [...text.matchAll(/[\p{L}\p{M}\p{N}\u00ad]+(?:[-'’\u2011][\p{L}\p{M}\p{N}\u00ad]+)*/gu)].map(({ index, 0: word }) => ({ text: word, from: index, to: index + word.length }));
/** Where the two part ways: words a to b here, and words c to d there. */
interface Hunk {
  a: number;
  b: number;
  c: number;
  d: number;
}

function hunks(old: Word[], now: Word[]): Hunk[] {
  const [n, m] = [old.length, now.length];
  const same = (i: number, j: number) => plain(old[i].text) === plain(now[j].text);
  const longest = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) longest[i][j] = same(i, j) ? longest[i + 1][j + 1] + 1 : Math.max(longest[i + 1][j], longest[i][j + 1]);
  const found: Hunk[] = [];
  for (let i = 0, j = 0; i < n || j < m; ) {
    if (i < n && j < m && same(i, j)) {
      i++;
      j++;
      continue;
    }
    const [a, c] = [i, j];
    while ((i < n || j < m) && !(i < n && j < m && same(i, j))) if (j >= m || (i < n && longest[i + 1][j] >= longest[i][j + 1])) i++;
    else j++;
    found.push({ a, b: i, c, d: j });
  }
  return found;
}

/** `don’t` is `do not`, and `it’s` is `it is` or `it has`. */
const spoken = (words: string[], is = 'is', had = 'had'): string =>
  words.map(plain).join(' ').replace(/\bwon't\b/g, 'will not').replace(/\bcan't\b|\bcannot\b/g, 'can not').replace(/n't\b/g, ' not').replace(/'re\b/g, ' are').replace(/'ve\b/g, ' have').replace(/'ll\b/g, ' will').replace(/'m\b/g, ' am').replace(/'d\b/g, ` ${had}`).replace(/'s\b/g, ` ${is}`);
const soundsTheSame = (one: string[], other: string[]): boolean =>
  ['is', 'has'].some((is) => ['had', 'would'].some((had) => spoken(one, is, had) === spoken(other, is, had)));

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) row = row.reduce<number[]>((next, up, j) => (j ? [...next, Math.min(up + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))] : [i]), []);
  return row[b.length];
}

/** `right`: it can be offered. `taste`: it is no better than it was. `other`: one word for another. `more`: it is another sentence. */
type Verdict = 'right' | 'taste' | 'other' | 'more';

export type IsWrong = (word: string) => boolean;

interface Around {
  sentence: string;
  /** The words before and after it, in the sentence as it was. */
  before: string;
  after: string;
  /** Some more of what stands before it. */
  led: string;
  /** What comes after a word in the new one. */
  next: (word: string) => string;
}

function judge(gone: string[], come: string[], { sentence, before, after, led, next }: Around, tongue: Tongue, isWrong: IsWrong): Verdict {
  let [was, is] = [[...gone], [...come]];
  const letters = (words: string[]) => words.map(plain).join('').replace(/[^\p{L}\p{N}]/gu, '');
  // `1800 talet`.
  if (was.length === 2 && is.length === 1 && /^\p{N}+$/u.test(was[0]) && letters(was) === letters(is)) return 'right';
  if (was.map(plain).join(' ') !== is.map(plain).join(' ') && soundsTheSame(was, is)) return 'taste';
  // `didn’t went` and `did not go`.
  if (tongue === 'en' && was.length !== is.length && [...was, ...is].some((word) => /n['’]t$/.test(word))) [was, is] = [spoken(was).split(' '), spoken(is).split(' ')];
  const count = (words: string[]) => spoken(words).split(' ').filter((word) => NOT.test(word)).length;
  if (count(was) !== count(is) || was.concat(is).some((word) => /\p{N}/u.test(word) && !(was.includes(word) && is.includes(word)))) return 'more';

  let verdict: Verdict = 'right';
  const take = (from: string[], word: string) => void from.splice(from.indexOf(word), 1);
  // Moved.
  const moved = is.filter((word) => was.some((other) => plain(other) === plain(word)));
  for (const word of moved) {
    const other = was.find((each) => plain(each) === plain(word));
    if (other === undefined) continue;
    take(is, word);
    take(was, other);
    if (POINTERS.has(plain(word)) || (tongue === 'en' && /ly$/.test(word))) verdict = 'taste';
  }
  if (moved.length > 3) return 'more';
  // Written apart, or together.
  if (was.length > 1 && is.length === 1 && letters(was) === letters(is)) return isWrong(is[0]) || APART.test(plain(is[0])) || is[0].includes('-') || was.some((word) => word.includes('-')) ? 'taste' : verdict;
  if (was.length === 1 && is.length > 1 && letters(was) === letters(is)) return isWrong(was[0]) && !was[0].includes('-') ? verdict : 'taste';
  // Another form of the same word, or another small word of the same kind. Not of a word in a sentence that has been turned around.
  if (moved.length && was.length && is.length && [...was, ...is].some((word) => word.length > 4)) return 'more';
  if (!moved.length && was.length === 1 && is.length === 1 && isTense(was[0], is[0], tongue) && !TIMES.test(sentence) && !(tongue === 'en' && HELPS.test(led))) return 'taste';
  // `It was not me`, said the fox, and had no wish to say `I`.
  if (tongue === 'en' && was.length === 1 && is.length === 1 && plain(was[0]) === 'me' && plain(is[0]) === 'i' && /^(?:is|was|not|be|been)$|'s$|n't$/.test(plain(before))) return 'taste';
  for (const word of [...was]) {
    const small = plain(word);
    const both = /(?<!\p{L})(?:både|varken)(?!\p{L})/iu.test(sentence) && /^(?:och|eller)$/.test(small) ? is.find((other) => /^(?:och|eller)$/i.test(other)) : undefined;
    const pair = both ?? is.find((other) => isTaste(word, other, tongue)) ?? is.find((other) => isSame(word, other, tongue)) ?? is.find((other) => PREPOSITIONS[tongue].has(small) && PREPOSITIONS[tongue].has(plain(other)))
      ?? is.find((other) => isWrong(word) && !isWrong(other) && distance(small, plain(other)) <= Math.max(1, Math.min(2, small.length / 3)));
    if (pair === undefined) continue;
    if (isTaste(word, pair, tongue)) verdict = 'taste';
    else if (isWrong(pair) && !isWrong(word)) return 'other';
    take(was, word);
    take(is, pair);
  }
  // What is left has been put in, or taken out. When a sentence has been turned around as well, it says something else.
  if (moved.length && was.length && !is.length) return 'more';
  const small = (word: string) => SMALL[tongue].has(plain(word)) || PREPOSITIONS[tongue].has(plain(word));
  const twice = (word: string) => plain(word) === plain(before) || plain(word) === plain(after);
  const turned = gone.length > was.length; // Some of the words have only changed form.
  const needless = (word: string) => small(word) || twice(word) || (TWICE_MORE.test(plain(word)) && MORE.test(plain(after || come[come.length - 1]))) || (turned && /^(?:will|would)$/.test(plain(word)));
  const [out, put] = [was.filter((word) => !needless(word)), is.filter((word) => !small(word))];
  if (out.length || put.length) return out.length === 1 && put.length === 1 ? 'other' : 'more';
  if (was.length > 2 || is.length > 2) return 'more';
  // `As old as Word 97, or older` and `if possible`: what everybody understands does not have to be there.
  if (!was.length && is.length && BE.test(plain(is[is.length - 1])) && (is.length === 2 || /^(?:and|or|but|nor|och|eller|men)$/.test(plain(before)))) return 'taste';
  // `Fylls i av`: the first one belongs to the verb.
  if (tongue === 'sv' && !is.length && was.length === 1 && PREPOSITIONS.sv.has(plain(was[0])) && !twice(was[0]) && [before, after].some((word) => PREPOSITIONS.sv.has(plain(word)))) return 'taste';
  if (tongue === 'sv' && !was.length && is.length === 1 && plain(is[0]) === 'att' && !/as?$|^(?:gå|stå|få|se|be|ge|le|dö|bo|tro|må|bli|ha|ta|dra|slå)$/.test(plain(next(is[0])))) return 'taste';
  if (tongue === 'sv' && !is.length && was.length === 1 && plain(was[0]) === 'att' && WITHOUT_ATT.test(plain(before))) return 'taste';
  return verdict;
}

/** The words of two versions of the same thing: those that are in both, those that have come, and those that are gone. */
export function compared(old: string, now: string): { text: string; is: 'there' | 'new' | 'gone' }[] {
  const [before, after] = [old.split(/\s+/), now.split(/\s+/)].map((words) => words.filter(Boolean).map((text) => ({ text, from: 0, to: 0 })));
  const found: { text: string; is: 'there' | 'new' | 'gone' }[] = [];
  let [i, j] = [0, 0];
  for (const { a, b, c, d } of [...hunks(before, after), { a: before.length, b: before.length, c: after.length, d: after.length }]) {
    while (i < a && j < c) found.push({ text: after[j++].text, is: 'there' }), i++;
    found.push(...before.slice(a, b).map(({ text }) => ({ text, is: 'gone' as const })), ...after.slice(c, d).map(({ text }) => ({ text, is: 'new' as const })));
    [i, j] = [b, d];
  }
  return found;
}

/** What can be offered of what a model has made of a sentence, from the beginning to the end. */
export function sift(sentence: string, answer: string, tongue: Tongue, isWrong: IsWrong): Change[] {
  const [old, now] = [wordsOf(sentence), wordsOf(answer)];
  if (!old.length || !now.length || now.length > old.length * 1.5 + 3) return [];
  const all = hunks(old, now);

  // A word that is gone from one place and has come to another ties the two together, with all that is between them.
  const groups: Hunk[][] = [];
  for (const [i, hunk] of all.entries()) {
    const words = (each: Hunk, side: 'gone' | 'come') => (side === 'gone' ? old.slice(each.a, each.b) : now.slice(each.c, each.d)).map(({ text }) => plain(text));
    const first = all.findIndex((other, j) => j < i && hunk.a - other.b < 7 && (words(other, 'gone').some((word) => words(hunk, 'come').includes(word)) || words(other, 'come').some((word) => words(hunk, 'gone').includes(word))));
    if (first < 0) {
      groups.push([hunk]);
      continue;
    }
    const at = groups.findIndex((group) => group.includes(all[first]));
    groups.splice(at, groups.length - at, [...groups.slice(at).flat(), hunk]);
  }

  const changes: Change[] = [];
  let others = 0;
  for (const group of groups) {
    const [start, end] = [group[0], group[group.length - 1]];
    const words = (pick: (hunk: Hunk) => Word[]) => group.flatMap(pick).map(({ text }) => text);
    const next = (word: string) => now[now.findIndex(({ text }, i) => i >= start.c && text === word) + 1]?.text ?? '';
    const verdict = judge(words(({ a, b }) => old.slice(a, b)), words(({ c, d }) => now.slice(c, d)), { sentence, before: old[start.a - 1]?.text ?? '', after: old[end.b]?.text ?? '', led: old.slice(Math.max(0, start.a - 4), start.a).map(({ text }) => plain(text)).join(' '), next }, tongue, isWrong);
    if (verdict === 'more' || (verdict === 'other' && ++others > 1)) return [];
    if (verdict !== 'right') continue;
    const edits = group.flatMap((hunk) => editsOf(sentence, answer, old, now, hunk));
    if (edits.some((each) => !each)) continue;
    const change = whole(sentence, old, group, edits as Edit[]);
    if (change) changes.push(change);
  }
  return changes;
}

/** Word for word if there are as many of them as before, so that a comma between two of them stays. */
const editsOf = (sentence: string, answer: string, old: Word[], now: Word[], { a, b, c, d }: Hunk): (Edit | undefined)[] =>
  b - a === d - c ? old.slice(a, b).map(({ text, from, to }, i) => ({ from, to, insert: now[c + i].text, text })).filter(({ text, insert }) => plain(text) !== plain(insert)).map(({ from, to, insert }) => ({ from, to, insert })) : [edit(sentence, answer, old, now, { a, b, c, d })];

/** One hunk as a change in the text. The signs between the words stay where they are. */
function edit(sentence: string, answer: string, old: Word[], now: Word[], { a, b, c, d }: Hunk): Edit | undefined {
  const insert = now.slice(c, d).map(({ text }) => text).join(' ');
  if (b > a) {
    const [from, to] = [old[a].from, old[b - 1].to];
    if (/[^\s]/.test(old.slice(a, b - 1).map((word, i) => sentence.slice(word.to, old[a + i + 1].from)).join(''))) return undefined;
    if (insert) return { from, to, insert };
    // The space goes with the word.
    if (old[b] && /^\s+$/.test(sentence.slice(to, old[b].from))) return { from, to: old[b].from, insert };
    if (old[a - 1] && /^\s+$/.test(sentence.slice(old[a - 1].to, from))) return { from: old[a - 1].to, to, insert };
    return undefined;
  }
  // It goes with the word after it, unless there is a comma between them in the answer.
  if (old[a] && now[d] && /^\s+$/.test(answer.slice(now[d - 1].to, now[d].from))) return { from: old[a].from, to: old[a].from, insert: `${insert} ` };
  if (old[a - 1] && now[c - 1] && /^\s+$/.test(answer.slice(now[c - 1].to, now[c].from))) return { from: old[a - 1].to, to: old[a - 1].to, insert: ` ${insert}` };
  return undefined;
}

/** The change with the words around it that it takes to understand it. */
function whole(sentence: string, old: Word[], group: Hunk[], edits: Edit[]): Change | undefined {
  let [a, b] = [group[0].a, group[group.length - 1].b];
  // Something that is only put in or taken out is shown with the word that it goes with.
  if (group.some((hunk) => hunk.a === hunk.b || hunk.c === hunk.d)) {
    if (old[b] && /^\s+$/.test(sentence.slice(old[Math.max(a, b - 1)].from === old[b].from ? old[b].from - 1 : old[b - 1].to, old[b].from))) b++;
    else a = Math.max(0, a - 1);
  }
  let from = Math.min(old[a]?.from ?? sentence.length, ...edits.map((each) => each.from));
  let to = Math.max(old[b - 1]?.to ?? 0, ...edits.map((each) => each.to));
  let text = sentence.slice(from, to);
  for (const { from: start, to: end, insert } of [...edits].reverse()) text = text.slice(0, start - from) + insert + text.slice(end - from);
  // A sentence begins with the same kind of letter as before.
  const first = old[0].from;
  if (from <= first && /^\p{Lu}/u.test(sentence.slice(first)) && /^\p{Ll}/u.test(text.slice(first - from))) {
    const at = first - from;
    text = text.slice(0, at) + text[at].toUpperCase() + text.slice(at + 1);
    edits = [{ from, to, insert: text }];
  }
  while (/^\s/.test(text) && /\s/.test(sentence[from])) [from, text] = [from + 1, text.slice(1)];
  while (/\s$/.test(text) && /\s/.test(sentence[to - 1])) [to, text] = [to - 1, text.slice(0, -1)];
  return text === sentence.slice(from, to) ? undefined : { from, to, now: text, edits };
}
