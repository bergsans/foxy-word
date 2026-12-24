// How the language model reads a sentence. To have it write the sentence again takes a long time,
// and nearly all of what it writes is what was there already. So it is shown the sentence as if
// that was its own answer, and is asked after each word how it would have gone on. It only has to
// write where that is something else, and until it has come back to what is there.
import type { ChatHistoryItem, ChatWrapper, LlamaContextSequence, LlamaModel, Token } from 'node-llama-cpp';
import type { Proof } from '../shared/grammar/proof';

/** So many at a time. Each of them takes a megabyte while it is looked at. */
const PIECE = 32;
/** So many in a row that are the same, and it has come back. */
const BACK = 3;

/** What it thinks of a token, after all those before it. */
interface Thought {
  /** The one it would have had there. */
  best: Token;
  /** The logarithm of how likely the one that is there is. */
  likely: number;
}

export class Proofreader {
  private readonly history: ChatHistoryItem[];

  constructor(private readonly model: LlamaModel, private readonly sequence: LlamaContextSequence, private readonly wrapper: ChatWrapper, { system, examples }: Proof) {
    this.history = [...wrapper.generateInitialChatHistory({ systemPrompt: system }), ...examples.flatMap(([text, answer]): ChatHistoryItem[] => [{ type: 'user', text }, { type: 'model', response: [answer] }])];
  }

  /** The sentence as it would have it, which is what it says when it is left to itself. */
  async read(sentence: string): Promise<string> {
    const { model, sequence } = this;
    const start = this.before(sentence);
    const own = model.tokenize(sentence);
    const said: Token[] = [];
    const most = Math.min(own.length * 2 + 20, sequence.context.contextSize - start.length - PIECE);
    if (most <= own.length) return sentence; // It is too long to be read at all.
    for (let at = 0; said.length < most; ) {
      let next: Token | undefined;
      for (; next === undefined; at += PIECE) {
        const piece = own.slice(at, at + PIECE);
        const last = at + PIECE > own.length;
        const thoughts = await this.think([...start, ...said], last ? [...piece, this.end] : piece);
        const other = piece.findIndex((token, i) => thoughts[i].best !== token);
        said.push(...(other < 0 ? piece : piece.slice(0, other)));
        if (other >= 0) next = thoughts[other].best;
        else if (last) next = thoughts[piece.length].best;
        if (next !== undefined) {
          at += other < 0 ? piece.length : other;
          break;
        }
      }
      if (model.isEogToken(next)) break;
      // It writes by itself from here.
      said.push(next);
      let back: number | undefined;
      const all = [...start, ...said];
      for await (const token of sequence.evaluate(all.slice(await this.keep(all)), { temperature: 0 })) {
        said.push(token);
        back = this.comeBack(own, at, said);
        if (back !== undefined || said.length >= most) break;
      }
      if (back === undefined) break;
      at = back;
    }
    return model.detokenize(said);
  }

  /** How much likelier each of these is than the sentence itself, as the logarithm of that. */
  async weigh(sentence: string, versions: string[]): Promise<number[]> {
    const start = this.before(sentence);
    const own = [...this.model.tokenize(sentence), this.end];
    const likely = async (tokens: Token[], from: number) => (await this.think([...start, ...tokens.slice(0, from)], tokens.slice(from))).reduce((sum, thought) => sum + thought.likely, 0);
    const found: number[] = [];
    for (const version of versions) {
      const other = [...this.model.tokenize(version), this.end];
      let same = 0;
      while (same < own.length - 1 && own[same] === other[same]) same++;
      found.push((await likely(other, same)) - (await likely(own, same)));
    }
    return found;
  }

  private get end(): Token {
    return (this.model.tokens.eot ?? this.model.tokens.eos)!;
  }
  /** All that it is told before it answers. */
  private before(sentence: string): Token[] {
    const { contextText } = this.wrapper.generateContextState({ chatHistory: [...this.history, { type: 'user', text: sentence }, { type: 'model', response: [''] }] });
    return contextText.tokenize(this.model.tokenizer);
  }
  /** Where in the sentence it goes on, if the last words are the same as some there. */
  private comeBack(own: Token[], at: number, said: Token[]): number | undefined {
    const last = said.slice(-BACK);
    for (let i = Math.max(0, at - BACK); i + BACK <= own.length && i < at + 40; i++) if (last.every((token, j) => own[i + j] === token)) return i + BACK;
    return undefined;
  }
  /** Forgets what is not the same, and says how much is left. There is always something to go on from. */
  private async keep(tokens: Token[], most = tokens.length - 1): Promise<number> {
    const { sequence } = this;
    const known = sequence.contextTokens;
    let same = 0;
    while (same < Math.min(known.length, most) && known[same] === tokens[same]) same++;
    if (same < known.length) await sequence.eraseContextTokenRanges([{ start: same, end: known.length }]);
    return sequence.nextTokenIndex;
  }
  /** What it thinks of each of these, when they come after those. */
  private async think(before: Token[], tokens: Token[]): Promise<Thought[]> {
    const thoughts: Thought[] = [];
    const all = [...before, ...tokens];
    for (let from = before.length; from < all.length; from += PIECE) {
      const start = await this.keep(all, from - 1);
      const until = Math.min(from + PIECE, all.length);
      // The last one is only asked about, and never read.
      const results = await this.sequence.controlledEvaluate(all.slice(start, until - 1).map((token, i) => (start + i + 1 < from ? token : [token, { generateNext: { token: true, logits: { filter: { tokens: [all[start + i + 1]], includeSelected: true } }, totalLogitWeight: true } }])));
      for (let at = from; at < until; at++) {
        const { token: best, logits, totalLogitWeight } = results[at - 1 - start]!.next;
        thoughts.push({ best: best!, likely: logits!.get(all[at])! - logits!.get(best!)! - Math.log(totalLogitWeight!) });
      }
    }
    return thoughts;
  }
}
