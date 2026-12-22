// Every word that the program says is in locales/, in one file for each language. The files are
// in the format of i18next: {{holes}} to fill in, and _one and _other where a number decides.
//
// Another language: copy one of the files, translate it, and add it here in three places.
import en from '../../locales/en.json';
import sv from '../../locales/sv.json';

const LANGUAGES = { en, sv };
export type Language = keyof typeof LANGUAGES;
export const LANGUAGE_NAMES = Object.keys(LANGUAGES) as Language[];
/** For numbers, dates and the order of the alphabet. */
const LOCALES: Record<Language, string> = { en: 'en-GB', sv: 'sv-SE' };

type Paths<T> = { [K in keyof T & string]: T[K] extends string | string[] ? K : `${K}.${Paths<T[K]>}` }[keyof T & string];
type Whole<K> = K extends `${infer Name}_one` | `${infer Name}_other` ? Name : K;
/** The name of a phrase, such as `start.title`. */
export type Phrase = Whole<Paths<typeof en>>;

type Phrases = Map<string, string | string[]>;
interface Branch {
  [name: string]: string | string[] | Branch;
}
function flatten(branch: Branch, at = '', into: Phrases = new Map()): Phrases {
  for (const [name, value] of Object.entries(branch)) {
    if (typeof value === 'string' || Array.isArray(value)) into.set(at + name, value);
    else flatten(value, `${at}${name}.`, into);
  }
  return into;
}
export const phrasesOf = (name: Language): Phrases => flatten(LANGUAGES[name] as Branch);

let current: Language = 'en';
let phrases = phrasesOf(current);
export function setLanguage(name: Language): void {
  current = name;
  phrases = phrasesOf(name);
}
export const language = (): Language => current;
export const locale = (): string => LOCALES[current];
/** `auto` is the language of the computer, or English if we do not have that one. */
export const languageOf = (setting: 'auto' | Language, system: string): Language =>
  setting !== 'auto' ? setting : (LANGUAGE_NAMES.find((name) => name === system.toLowerCase().split(/[-_]/)[0]) ?? 'en');

type Holes = Record<string, string | number>;
const fill = (phrase: string, holes: Holes): string =>
  phrase.replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
    const value = holes[name] ?? '';
    return typeof value === 'number' ? value.toLocaleString(locale()) : value;
  });

/** A phrase, if there is one with that name. */
export function find(key: string, holes: Holes = {}): string | undefined {
  const { count } = holes;
  const phrase = (typeof count === 'number' ? (phrases.get(`${key}_${new Intl.PluralRules(locale()).select(count)}`) ?? phrases.get(`${key}_other`)) : undefined) ?? phrases.get(key);
  return typeof phrase === 'string' ? fill(phrase, holes) : undefined;
}
/** `t('say.saved', { name: 'chapter.md', count: 134 })` */
export const t = (key: Phrase, holes?: Holes): string => find(key, holes) ?? key;
/** Where there are several ways to say it. */
export const several = (key: Phrase): string[] => {
  const phrase = phrases.get(key);
  return Array.isArray(phrase) ? phrase : [t(key)];
};
