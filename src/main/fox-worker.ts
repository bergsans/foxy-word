// Where the language model runs: a process of its own, so that a model that takes all the
// memory, or falls over, never takes the text with it.
import { getLlama, LlamaChatSession, resolveChatWrapper, type ChatHistoryItem, type LlamaGrammar } from 'node-llama-cpp';
import type { ANSWER_SCHEMA } from '../shared/fox-brain';

type Message = { type: 'wake'; path: string; system: string; schema: typeof ANSWER_SCHEMA } | { type: 'ask'; id: number; question: string };
/** Electron's kind of process on a Mac and in Windows, and an ordinary one on Linux. */
const port = process.parentPort as typeof process.parentPort | undefined;
const answer = (message: object): void => void (port ? port.postMessage(message) : process.send?.(message));

let session: LlamaChatSession;
let grammar: LlamaGrammar;
let start: ChatHistoryItem[];

async function wake(path: string, system: string, schema: typeof ANSWER_SCHEMA): Promise<void> {
  // Never build anything on somebody else's computer: use what came with the program.
  const llama = await getLlama({ build: 'never', logLevel: 'error' as never, progressLogs: false });
  const model = await llama.loadModel({ modelPath: path });
  // Left to itself the library starts at least four threads. With fewer cores than that they
  // only wait for each other, and everything takes ten times as long.
  const context = await model.createContext({ contextSize: { min: 4096, max: 6144 }, threads: llama.cpuMathCores });
  // These models like to think aloud first. Here there is nothing to think about.
  const chatWrapper = resolveChatWrapper(model, { customWrapperSettings: { gemma4: { reasoning: false }, qwen: { thoughts: 'discourage' } } });
  session = new LlamaChatSession({ contextSequence: context.getSequence(), chatWrapper, systemPrompt: system });
  grammar = await llama.createGrammarForJsonSchema(schema);
  start = session.getChatHistory();
  // Reading the list of entries takes the longest, so it is done before the first question.
  await session.preloadPrompt('"');
}

let line: Promise<void> = Promise.resolve();
const listen = (data: Message): void => {
  // One thing at a time, in the order it came.
  line = line.then(async () => {
    if (data.type === 'wake') {
      try {
        await wake(data.path, data.system, data.schema);
        answer({ type: 'awake' });
      } catch (error) {
        answer({ type: 'broken', message: (error as Error).stack ?? String(error) });
      }
      return;
    }
    try {
      // Every question starts from nothing. There is no conversation to steer.
      session.setChatHistory(start);
      const raw = await session.prompt(data.question, { grammar, maxTokens: 90, temperature: 0 });
      answer({ type: 'answer', id: data.id, raw });
    } catch (error) {
      answer({ type: 'answer', id: data.id, error: String(error) });
    }
  });
};
if (port) port.on('message', ({ data }: { data: Message }) => listen(data));
else {
  process.on('message', (message) => listen(message as Message));
  process.on('disconnect', () => process.exit()); // The program has closed.
}
