// Where the language model runs: a process of its own, so that a model that takes all the
// memory, or falls over, never takes the text with it.
import { getLlama, LlamaChatSession, resolveChatWrapper, type ChatHistoryItem, type LlamaGrammar } from 'node-llama-cpp';
import type { ANSWER_SCHEMA } from '../shared/fox-brain';

type Message = { type: 'wake'; path: string; system: string; schema: typeof ANSWER_SCHEMA } | { type: 'ask'; id: number; question: string };
const port = process.parentPort;

let session: LlamaChatSession;
let grammar: LlamaGrammar;
let start: ChatHistoryItem[];

async function wake(path: string, system: string, schema: typeof ANSWER_SCHEMA): Promise<void> {
  // Never build anything on somebody else's computer: use what came with the program.
  const llama = await getLlama({ build: 'never', logLevel: 'error' as never, progressLogs: false });
  const model = await llama.loadModel({ modelPath: path });
  const context = await model.createContext({ contextSize: { min: 4096, max: 6144 } });
  // These models like to think aloud first. Here there is nothing to think about.
  const chatWrapper = resolveChatWrapper(model, { customWrapperSettings: { gemma4: { reasoning: false }, qwen: { thoughts: 'discourage' } } });
  session = new LlamaChatSession({ contextSequence: context.getSequence(), chatWrapper, systemPrompt: system });
  grammar = await llama.createGrammarForJsonSchema(schema);
  start = session.getChatHistory();
  // Reading the list of entries takes the longest, so it is done before the first question.
  await session.preloadPrompt('"');
}

let line: Promise<void> = Promise.resolve();
port.on('message', ({ data }: { data: Message }) => {
  // One thing at a time, in the order it came.
  line = line.then(async () => {
    if (data.type === 'wake') {
      try {
        await wake(data.path, data.system, data.schema);
        port.postMessage({ type: 'awake' });
      } catch (error) {
        port.postMessage({ type: 'broken', message: (error as Error).stack ?? String(error) });
      }
      return;
    }
    try {
      // Every question starts from nothing. There is no conversation to steer.
      session.setChatHistory(start);
      const raw = await session.prompt(data.question, { grammar, maxTokens: 90, temperature: 0 });
      port.postMessage({ type: 'answer', id: data.id, raw });
    } catch (error) {
      port.postMessage({ type: 'answer', id: data.id, error: String(error) });
    }
  });
});
