// What language a text is in. Its smallest words tell, since every sentence has some of them.

interface Tongue {
  /** What it is called in Word, and in LaTeX. */
  locale: string;
  babel: string;
  words: RegExp;
}
const tongue = (locale: string, babel: string, words: string): Tongue => ({ locale, babel, words: new RegExp(`(?<!\\p{L})(?:${words.replaceAll(' ', '|')})(?!\\p{L})`, 'giu') });
const TONGUES = [
  tongue('sv-SE', 'swedish', 'och att det som inte är för på med till av den jag har ett en om men var ska'),
  tongue('en-GB', 'english', 'the and of to in is that for with as was are this it not have be you on'),
  tongue('da-DK', 'danish', 'og at det som ikke er til på med af den jeg har et en om men blev hvad'),
  tongue('nb-NO', 'norsk', 'og å det som ikke er til på med av den jeg har et en om men ble hva'),
  tongue('de-DE', 'ngerman', 'und der die das nicht ist zu mit von den ein eine auf für sich dem es ich'),
  tongue('fr-FR', 'french', 'et le la les des est dans pour que une un sur pas avec du qui ce il'),
  tongue('es-ES', 'spanish', 'y el la los las que en es para una un con del por no se su lo'),
  tongue('fi-FI', 'finnish', 'ja on ei se että oli hän mutta kun ovat joka tai myös niin'),
];

/** The language, if there is enough of the text to tell. */
export function tongueIn(text: string, least = 4): Pick<Tongue, 'locale' | 'babel'> | undefined {
  const some = text.slice(0, 30000);
  const [best] = TONGUES.map((each) => ({ ...each, hits: some.match(each.words)?.length ?? 0 })).sort((a, b) => b.hits - a.hits);
  return best.hits >= least ? best : undefined;
}
