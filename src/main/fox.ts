// The language model: fetching it once, waking it when it is needed, and letting it sleep.
//
// Whatever model is used, only a question to the fox goes in, or a sentence that somebody has
// asked to have the grammar of. What comes out has to pass readAnswer in fox-brain.ts or the
// sieve in grammar/sieve.ts, in the window. Nothing the model says is shown as it is.
import { app, net, utilityProcess } from 'electron';
import { fork } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { access, mkdir, open, rename, rm, stat, statfs } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FoxAnswer, FoxState, ProofAnswer } from '../shared/api';
import { ANSWER_SCHEMA, askAs, system } from '../shared/fox-brain';
import { PROOF } from '../shared/grammar/proof';
import { t } from '../shared/i18n';
import type { Tongue } from '../shared/spelling/speller';

interface Model {
  file: string;
  url: string;
  size: number;
  sha256: string;
}
const HUB = 'https://huggingface.co/google';
/** Gemma 4 by Google, under the Apache 2.0 licence, in the versions we have tried. */
const MODELS: Record<string, Model> = {
  'gemma-4-e2b': {
    file: 'gemma-4-E2B_q4_0-it.gguf', size: 3_349_516_256, sha256: 'fa401b55b07ee70a54c6dae3903c783a6e65064312529ea57175cb5f8dec6634',
    url: `${HUB}/gemma-4-E2B-it-qat-q4_0-gguf/resolve/675cff42a74c774d6cb76f76d8eacb49b48c9b93/gemma-4-E2B_q4_0-it.gguf`,
  },
  'gemma-4-e4b': {
    file: 'gemma-4-E4B_q4_0-it.gguf', size: 5_154_941_280, sha256: '676c35070db6dbe52f93e9c864ee0fba4eddea94b9c875d9cb10daff453fbaee',
    url: `${HUB}/gemma-4-E4B-it-qat-q4_0-gguf/resolve/4b4a2c1d584be7264f87aac328a1bc739ce81b6c/gemma-4-E4B_q4_0-it.gguf`,
  },
};
const IDLE = 10 * 60_000;
/** Something that can be said to the user as it is. */
class Reason extends Error {}

const folder = (): string => process.env.FOXY_MODELS ?? join(app.getPath('userData'), 'models');
const there = (path: string): Promise<boolean> => access(path).then(() => true, () => false);

/** A model file of your own, a name in Ollama, or the address of a server that speaks OpenAI's language. */
type Kind = { kind: 'file'; path: string } | { kind: 'ollama'; name: string } | { kind: 'server'; url: string } | { kind: 'known'; model: Model } | { kind: 'unknown' };
function kindOf(name: string): Kind {
  const known = MODELS[name.toLowerCase()];
  if (known) return { kind: 'known', model: known };
  if (/^ollama:/i.test(name)) return { kind: 'ollama', name: name.slice(7).trim() };
  if (/^https?:\/\//i.test(name)) return { kind: 'server', url: name.replace(/\/+$/, '') };
  const path = name.replace(/^~(?=[\\/])/, app.getPath('home'));
  return isAbsolute(path) ? { kind: 'file', path } : { kind: 'unknown' };
}

type FromBrain = { type: 'awake' } | { type: 'broken'; message: string } | { type: 'answer'; id: number; raw?: string; error?: string };
interface Brain {
  tell(message: object): void;
  heard(listener: (message: FromBrain) => void): void;
  gone(listener: (code: number | null) => void): void;
  stop(): void;
}

/**
 * The model runs in a process of its own. On Linux that has to be a plain Node, because
 * Chromium's way of handing out memory stops at blocks of two gigabytes there, and llama.cpp
 * wants all the weights in one piece. On a Mac and in Windows it goes around that.
 */
function startBrain(): Brain {
  const script = join(dirname(fileURLToPath(import.meta.url)), 'fox-worker.js').replace('app.asar', 'app.asar.unpacked');
  const stdio = process.env.FOXY_DEBUG ? 'inherit' : 'ignore';
  if (process.platform === 'linux') {
    const node = app.isPackaged ? join(process.resourcesPath, 'node') : (process.env.npm_node_execpath ?? 'node');
    const child = fork(script, { execPath: node, execArgv: [], stdio: [stdio, stdio, stdio, 'ipc'] });
    child.on('error', () => {}); // Then it is gone too.
    return {
      tell: (message) => void child.send(message),
      heard: (listener) => void child.on('message', (message) => listener(message as FromBrain)),
      gone: (listener) => {
        child.once('exit', listener);
        child.once('error', () => listener(null));
      },
      stop: () => void child.kill('SIGKILL'),
    };
  }
  const child = utilityProcess.fork(script, [], { serviceName: 'Foxy Word: the fox', stdio });
  return { tell: (message) => child.postMessage(message), heard: (listener) => void child.on('message', listener), gone: (listener) => void child.once('exit', listener), stop: () => void child.kill() };
}

export class Fox {
  private worker: Brain | undefined;
  private loaded: string | undefined;
  private current: FoxState | undefined;
  private fetching: AbortController | undefined;
  private sleep: NodeJS.Timeout | undefined;
  private readonly waiting = new Map<number, (answer: FoxAnswer) => void>();
  private next = 0;

  /** `staysUp`: whether he may go to sleep when nobody has asked for a while. */
  constructor(private readonly tell: (state: FoxState) => void, private readonly staysUp: () => boolean) {}

  private set(state: FoxState): FoxState {
    this.current = state;
    this.tell(state);
    return state;
  }

  /** How he is, and starts waking him if he can be woken. */
  async state(model: string): Promise<FoxState> {
    if (this.current?.model === model && (this.current.state === 'fetching' || this.current.state === 'waking' || this.current.state === 'awake')) return this.current;
    const kind = kindOf(model);
    if (kind.kind === 'ollama' || kind.kind === 'server') return { state: 'awake', model };
    if (kind.kind === 'unknown') return { state: 'broken', model, message: t('fox.model.unknown', { model }) };
    const path = kind.kind === 'file' ? kind.path : join(folder(), kind.model.file);
    if (await there(path)) {
      this.wake(model, path);
      return this.current!;
    }
    return kind.kind === 'file' ? { state: 'broken', model, message: t('fox.model.missing', { path }) } : { state: 'absent', model, size: kind.model.size };
  }

  private wake(model: string, path: string): void {
    if (this.worker && this.loaded === path) return void this.set({ state: 'awake', model });
    this.letSleep();
    const worker = startBrain();
    this.worker = worker;
    this.loaded = path;
    this.set({ state: 'waking', model });
    worker.heard((message) => {
      if (worker !== this.worker) return;
      if (message.type === 'awake') this.set({ state: 'awake', model });
      else if (message.type === 'broken') {
        this.set({ state: 'broken', model, message: t('fox.model.cannotStart') });
        this.giveUp();
        console.error('fox:', message.message);
      } else {
        this.waiting.get(message.id)?.(message.raw === undefined ? { id: message.id, error: message.error ?? '' } : { id: message.id, raw: message.raw });
        this.waiting.delete(message.id);
      }
      this.stayAwake();
    });
    worker.gone((code) => {
      if (worker !== this.worker) return;
      if (code) console.error('fox: the model’s process ended with code', code);
      this.worker = this.loaded = undefined;
      this.giveUp();
      if (this.current?.state === 'waking') this.set({ state: 'broken', model, message: t('fox.model.cannotStart') });
      else this.current = undefined;
    });
    worker.tell({ type: 'wake', path, system: system(), schema: ANSWER_SCHEMA, proof: PROOF });
  }

  /** Nobody will answer what has been asked. */
  private giveUp(): void {
    for (const [id, answer] of this.waiting) answer({ id, error: t('fox.model.cannotStart') });
    this.waiting.clear();
  }

  /** A model takes a few gigabytes of memory, so it is let go when nobody has asked for a while, unless somebody wants it there. */
  private stayAwake(): void {
    clearTimeout(this.sleep);
    this.sleep = setTimeout(() => (this.staysUp() ? this.stayAwake() : this.letSleep()), IDLE);
  }
  letSleep(): void {
    clearTimeout(this.sleep);
    const { worker } = this;
    this.worker = this.loaded = undefined;
    if (this.current?.state === 'awake' || this.current?.state === 'waking') this.current = undefined;
    worker?.stop();
  }

  async ask(model: string, id: number, question: string): Promise<FoxAnswer> {
    const kind = kindOf(model);
    const asked = askAs(String(question));
    try {
      if (kind.kind === 'ollama') return { id, raw: await fromOllama(kind.name, conversation(asked), ANSWER_SCHEMA) };
      if (kind.kind === 'server') return { id, raw: await fromServer(kind.url, conversation(asked), ANSWER_SCHEMA) };
    } catch (error) {
      return { id, error: (error as Error).message };
    }
    return { ...(await this.put(model, { type: 'ask', question: asked })), id };
  }
  /** One sentence, and what he would have made of it. */
  async proofread(model: string, tongue: Tongue, sentence: string): Promise<ProofAnswer> {
    const kind = kindOf(model);
    const { system: told, examples } = PROOF[tongue];
    const messages = [{ role: 'system', content: told }, ...examples.flatMap(([user, assistant]) => [{ role: 'user', content: user }, { role: 'assistant', content: assistant }]), { role: 'user', content: sentence }];
    try {
      if (kind.kind === 'ollama') return { raw: await fromOllama(kind.name, messages) };
      if (kind.kind === 'server') return { raw: await fromServer(kind.url, messages) };
    } catch (error) {
      return { error: (error as Error).message };
    }
    return this.put(model, { type: 'proof', tongue, sentence });
  }
  /** How much likelier each version of the sentence is than the sentence itself. Others than our own do not say. */
  async weigh(model: string, tongue: Tongue, sentence: string, versions: string[]): Promise<number[] | undefined> {
    if (/^(?:ollama|server)$/.test(kindOf(model).kind)) return undefined;
    const answer = await this.put(model, { type: 'weigh', tongue, sentence, versions });
    return 'raw' in answer ? (JSON.parse(answer.raw) as number[]) : undefined;
  }
  /** Puts something to the model in its own process. Several windows may do that at the same time. */
  private async put(model: string, message: object): Promise<FoxAnswer> {
    const id = ++this.next;
    const state = await this.state(model);
    if (state.state !== 'awake' && state.state !== 'waking') return { id, error: 'message' in state ? state.message : t('fox.model.cannotStart') };
    return new Promise((resolve) => {
      this.waiting.set(id, resolve);
      this.worker!.tell({ ...message, id });
      this.stayAwake();
    });
  }

  // -------------------------------------------------------------- fetching

  cancel(): void {
    this.fetching?.abort();
  }

  async forget(model: string): Promise<void> {
    this.letSleep();
    const known = MODELS[model.toLowerCase()];
    if (known) await rm(join(folder(), known.file), { force: true });
  }

  async fetch(name: string): Promise<void> {
    const kind = kindOf(name);
    if (kind.kind !== 'known') return void (await this.state(name).then((state) => this.set(state)));
    if (this.fetching) return;
    const { model } = kind;
    const path = join(folder(), model.file);
    const part = `${path}.part`;
    const stop = (this.fetching = new AbortController());
    try {
      if (await there(path)) return void this.wake(name, path);
      await mkdir(folder(), { recursive: true });
      let done = (await stat(part).catch(() => undefined))?.size ?? 0;
      if (done > model.size) {
        await rm(part);
        done = 0;
      }
      const room = await statfs(folder()).catch(() => undefined);
      if (room && room.bavail * room.bsize < model.size - done + 500_000_000) throw new Reason(t('fox.model.noRoom'));
      this.set({ state: 'fetching', model: name, done, total: model.size });
      if (done < model.size) {
        // Goes on from where it was, if it was interrupted.
        const response = await net.fetch(model.url, { headers: done ? { Range: `bytes=${done}-` } : {}, signal: stop.signal });
        if (!response.ok || !response.body) throw new Reason(t('fox.model.server', { status: response.status }));
        if (done && response.status !== 206) done = 0;
        const file = await open(part, done ? 'a' : 'w');
        let told = 0;
        try {
          for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
            await file.write(chunk);
            done += chunk.length;
            if (Date.now() - told > 300) {
              told = Date.now();
              this.set({ state: 'fetching', model: name, done, total: model.size });
            }
          }
        } finally {
          await file.close();
        }
      }
      // Only the very file that we have tried is let in.
      if (done !== model.size || (await sha256(part)) !== model.sha256) {
        await rm(part, { force: true });
        throw new Reason(t('fox.model.incomplete'));
      }
      await rename(part, path);
      this.wake(name, path);
    } catch (error) {
      if (stop.signal.aborted) this.set({ state: 'absent', model: name, size: model.size });
      else this.set({ state: 'broken', model: name, message: t('fox.model.notFetched', { reason: error instanceof Reason ? error.message : t('fox.model.offline') }) });
    } finally {
      this.fetching = undefined;
    }
  }
}

function sha256(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    createReadStream(path, { highWaterMark: 1 << 20 }).on('data', (chunk) => hash.update(chunk)).on('end', () => resolve(hash.digest('hex'))).on('error', reject);
  });
}

interface Said {
  role: string;
  content: string;
}
const conversation = (question: string): Said[] => [{ role: 'system', content: system() }, { role: 'user', content: question }];
async function post(url: string, body: unknown): Promise<Record<string, unknown>> {
  const response = await net.fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(120_000) });
  if (!response.ok) throw new Error(t('fox.model.server', { status: response.status }));
  return (await response.json()) as Record<string, unknown>;
}
async function fromOllama(model: string, messages: Said[], schema?: object): Promise<string> {
  const said = await post('http://127.0.0.1:11434/api/chat', { model, stream: false, think: false, ...(schema && { format: schema }), options: { temperature: 0, num_ctx: 8192 }, messages });
  return (said.message as { content: string }).content;
}
async function fromServer(address: string, messages: Said[], schema?: object): Promise<string> {
  const url = /\/chat\/completions$/.test(address) ? address : `${address.replace(/\/v1$/, '')}/v1/chat/completions`;
  const said = await post(url, { temperature: 0, max_tokens: schema ? 120 : 600, ...(schema && { response_format: { type: 'json_schema', json_schema: { name: 'entries', strict: true, schema } } }), messages });
  return (said.choices as { message: { content: string } }[])[0].message.content;
}
