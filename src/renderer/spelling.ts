// The word lists, and the words that somebody has added to them. The lists lie beside the
// program, so nothing is sent anywhere, and they are read the first time that they are wanted.
import { WordGraph } from '../shared/spelling/graph';
import { changeOwn, isIn, readOwn, type OwnWords } from '../shared/spelling/own';
import { otherOf, Speller, type Tongue } from '../shared/spelling/speller';
import { tokensIn } from '../shared/spelling/text';
import { tongueIn } from '../shared/tongue';

const list = async (tongue: Tongue): Promise<WordGraph> => new WordGraph(await (await fetch(new URL(`./words/${tongue}.words`, document.baseURI))).arrayBuffer());

export class Checker {
  private speller?: Speller;
  private waking?: Promise<void>;
  private text = '';
  private own: OwnWords = readOwn('');
  /** What has been looked up already, for each of the languages. */
  private readonly known: Record<Tongue, Map<string, boolean>> = { sv: new Map(), en: new Map() };

  /** `changed`: something that was right may be wrong now, or the other way around. */
  constructor(private readonly changed: () => void) {}

  wake(): Promise<void> {
    return (this.waking ??= Promise.all([list('sv'), list('en')]).then(([sv, en]) => {
      this.speller = new Speller({ sv, en });
      this.changed();
    }));
  }
  get isAwake(): boolean {
    return !!this.speller;
  }

  get words(): string {
    return this.text;
  }
  set words(text: string) {
    if (text === this.text) return;
    this.text = text;
    this.own = readOwn(text);
    this.changed();
  }
  learn(word: string, to?: 'right' | 'wrong'): void {
    this.words = changeOwn(this.text, word, to);
  }
  has(word: string): 'right' | 'wrong' | undefined {
    return this.own.wrong.has(word) ? 'wrong' : this.own.right.has(word) ? 'right' : undefined;
  }

  /** `name`: it has a capital letter, though it is in the middle of a sentence. */
  isWrong(word: string, name: boolean, main: Tongue): boolean {
    if (isIn(this.own.wrong, word)) return true;
    if (!this.speller || isIn(this.own.right, word)) return false;
    const known = this.known[main];
    const key = name ? `=${word}` : word;
    let right = known.get(key);
    if (right === undefined) {
      right = this.speller.knows(word, main) || (name && this.speller.isName(word));
      if (known.size > 200_000) known.clear();
      known.set(key, right);
    }
    return !right;
  }

  suggest(word: string, main: Tongue, near = main): string[] {
    return this.speller?.suggest(word, main, near) ?? [];
  }

  /** The language of a text, or nothing if it is neither of ours. A short text is weighed word by word. */
  tongueOf(text: string, otherwise: Tongue): Tongue | undefined {
    const found = tongueIn(text)?.locale;
    if (found) return found === 'sv-SE' ? 'sv' : found === 'en-GB' ? 'en' : undefined;
    return this.leaning(text) ?? otherwise;
  }
  /** The language of one word, in a text that is in `main`. */
  tongueOfWord(word: string, main: Tongue): Tongue {
    return this.speller?.tongueOf(word, main) ?? main;
  }
  /** Which of the two languages these words belong to, when they are not in both. */
  leaning(text: string): Tongue | undefined {
    if (!this.speller) return undefined;
    let sum = 0;
    for (const { word } of tokensIn(text)) sum += Number(this.speller.belongs(word, 'sv')) - Number(this.speller.belongs(word, 'en'));
    return sum > 0 ? 'sv' : sum < 0 ? 'en' : undefined;
  }
}
export { otherOf, type Tongue };
