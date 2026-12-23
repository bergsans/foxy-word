// The words in a line of text, and which of them it makes sense to look up.

export interface Token {
  from: number;
  to: number;
  word: string;
  /** It has a capital letter, though it is in the middle of a sentence. */
  name: boolean;
  /** Which of the sentences in the line it belongs to. */
  sentence: number;
}

const WORDS = /[\p{L}\p{M}\p{N}\u00ad]+(?:[-'’:\u2011][\p{L}\p{M}\p{N}\u00ad]+)*/gu;
/** Addresses, files, tags and abbreviations are spelt in their own way. */
const OTHERS = new RegExp([
  /(?:https?|ftp|file|mailto):\S+|www\.\S+/u, /[^\s@<>(]+@[^\s@]+\.\p{L}+/u, /(?<![\p{L}\p{N}])[~.]{0,2}[\\/][\p{L}\p{N}._~\-]+(?:[\\/]\S*)?/u, /[@#][\p{L}\p{N}_]+/u, /\\\p{L}+/u,
  /[\p{L}\p{N}_\-]+\.(?:md|docx?|rtf|tex|pdf|txt|html?|css|js|ts|json|sh|py|png|jpe?g|gif|svg|zip|com|se|org|net|io|dev|uk|nu|eu|no|dk|fi|de)(?![\p{L}\p{N}])\S*/u,
  /(?<!\p{L})\p{L}{1,4}(?:\.\p{L}{1,4})+(?!\p{L})/u,
].map(({ source }) => source).join('|'), 'giu');

export function tokensIn(text: string): Token[] {
  const others = [...text.matchAll(OTHERS)].map(({ index, 0: match }) => [index, index + match.length]);
  const tokens: Token[] = [];
  let last = -1;
  let sentence = 0;
  let next = 0;
  for (const { index: from, 0: word } of text.matchAll(WORDS)) {
    const to = from + word.length;
    const between = text.slice(Math.max(0, last), from);
    if (/[.!?…]/.test(between)) sentence++;
    const name = /^\p{Lu}/u.test(word) && last >= 0 && /^[\s,;&/()*_~'’-]+$/.test(between);
    last = to;
    while (next < others.length && others[next][1] <= from) next++;
    if (next < others.length && others[next][0] < to) continue;
    // Half a word: the other half has another form in Markdown.
    if (/[*_~]/.test(text[from - 1] ?? '') && /[\p{L}]/u.test(text[from - 2] ?? '')) continue;
    if (/[*_~]/.test(text[to] ?? '') && /[\p{L}]/u.test(text.slice(to).replace(/^[*_~]+/, '')[0] ?? '')) continue;
    tokens.push({ from, to, word, name, sentence });
  }
  return tokens;
}
