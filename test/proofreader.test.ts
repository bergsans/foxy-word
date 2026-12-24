import type { ChatWrapper, LlamaContextSequence, LlamaModel, Token } from 'node-llama-cpp';
import { describe, expect, it } from 'vitest';
import { Proofreader } from '../src/main/proofreader';
import { PROOF } from '../src/shared/grammar/proof';

/** A model that has an answer to each sentence, and to all the others that they are right. A token is a word, with the space before it. */
function pretend(answers: Record<string, string>) {
  const words: string[] = ['<end>', '<ask>', '<answer>'];
  const [END, ASK, ANSWER] = [0, 1, 2] as Token[];
  const code = (word: string) => (words.includes(word) || words.push(word), words.indexOf(word) as Token);
  const tokenize = (text: string): Token[] => (text.match(/\s*[^\s.,]+|[.,]/g) ?? []).map(code);
  const detokenize = (tokens: readonly Token[]) => tokens.map((token) => words[token]).join('');
  const count = { written: 0, read: 0 };
  let memory: Token[] = [];
  /** What it would say next. */
  const next = (): Token => {
    const [asked, at] = [memory.lastIndexOf(ASK), memory.lastIndexOf(ANSWER)];
    const sentence = detokenize(memory.slice(asked + 1, at));
    const [said, answer] = [memory.slice(at + 1), tokenize(answers[sentence] ?? sentence)];
    if (said.every((token, i) => token === answer[i])) return answer[said.length] ?? END;
    return code(' whatever');
  };
  const sequence = {
    context: { contextSize: 400 },
    get contextTokens() { return memory.slice(); },
    get nextTokenIndex() { return memory.length; },
    async eraseContextTokenRanges([{ start }]: { start: number }[]) { memory = memory.slice(0, start); },
    async controlledEvaluate(items: (Token | [Token, { generateNext: { logits: { filter: { tokens: Token[] } } } }])[]) {
      return items.map((item) => {
        count.read++;
        memory.push(Array.isArray(item) ? item[0] : item);
        if (!Array.isArray(item)) return undefined;
        const best = next();
        return { next: { token: best, logits: new Map([[item[1].generateNext.logits.filter.tokens[0], -3], [best, 0]]), totalLogitWeight: 1 } };
      });
    },
    async *evaluate(tokens: Token[]) {
      memory.push(...tokens);
      for (let token = next(); token !== END; token = next()) {
        count.written++;
        yield token;
        memory.push(token);
      }
    },
  };
  const model = { tokenize, detokenize, tokenizer: tokenize, tokens: { eot: END }, isEogToken: (token: Token) => token === END };
  const wrapper = {
    generateInitialChatHistory: () => [],
    generateContextState: ({ chatHistory }: { chatHistory: { type: string; text?: string }[] }) => ({ contextText: { tokenize: () => [ASK, ...tokenize(chatHistory.at(-2)!.text!), ANSWER] } }),
  };
  return { reader: new Proofreader(model as unknown as LlamaModel, sequence as unknown as LlamaContextSequence, wrapper as unknown as ChatWrapper, PROOF.en), count };
}
const LONG = `${Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ')}.`;

describe('how the model reads', () => {
  it('writes nothing when there is nothing to say', async () => {
    const { reader, count } = pretend({});
    for (const sentence of ['The fox has a hat.', LONG, 'One two three four five six seven eight nine ten.']) expect(await reader.read(sentence)).toBe(sentence);
    expect(count.written).toBe(0);
  });
  it('writes only until it has come back to what is there', async () => {
    const answers: Record<string, string> = {
      [LONG]: LONG.replace('word10 word11', 'word10 other').replace('word50', 'new word50'),
      'The the fox have a hat.': 'The fox has a hat.',
      'A fox have a hat, and he wear it.': 'A fox has a hat, and he wears it.',
      'Hat the fox has.': 'The fox has a hat.',
      'He is a fox is he.': 'He is a fox.',
      'It rains': 'It rains.',
    };
    const { reader, count } = pretend(answers);
    for (const [sentence, answer] of Object.entries(answers)) expect(await reader.read(sentence), sentence).toBe(answer);
    count.written = 0;
    await reader.read(LONG);
    expect(count.written).toBeLessThan(10);
  });
  it('does not go on for ever', async () => {
    const { reader } = pretend({ 'The fox has a hat.': `The fox ${'and so on '.repeat(500)}` });
    expect((await reader.read('The fox has a hat.')).length).toBeLessThan(300);
    // One that there is no room for is left as it is.
    const long = `${'and so on '.repeat(200)}.`;
    expect(await reader.read(long)).toBe(long);
  });
  it('says how much rather it would have it in another way', async () => {
    const { reader } = pretend({ 'The fox have a hat.': 'The fox has a hat.' });
    const [right, wrong] = await reader.weigh('The fox have a hat.', ['The fox has a hat.', 'The fox had a hat.']);
    expect(right).toBeGreaterThan(5);
    expect(wrong).toBeLessThanOrEqual(0);
  });
});
