// Which changes are worth asking somebody about. A model that has been told to look for mistakes
// finds some where there are none, but then it is not very sure of them.
import { mended, type Change, type Kind } from './sieve';

/**
 * Each change that is left makes the sentence so much likelier, together with the others that are
 * left. One of them may be right only when there is another: `the informations are wrong`.
 *
 * `weigh` tells how much likelier each version is than the sentence, as a logarithm, or nothing
 * if the model does not say. Then only what is plain is worth asking about.
 */
export async function worthAsking(sentence: string, changes: Change[], least: Record<Kind, number>, weigh: (versions: string[]) => Promise<number[] | undefined>): Promise<Change[]> {
  for (let left = changes; ; ) {
    if (!left.length) return left;
    const without = left.length > 1 ? left.map((one) => left.filter((other) => other !== one)) : [];
    const weights = await weigh([left, ...without].map((some) => mended(sentence, some)));
    if (!weights) return left.filter(({ kind }) => kind === 'slip' || kind === 'form');
    const worth = left.map(({ kind }, i) => weights[0] - (weights[i + 1] ?? 0) - least[kind]);
    const good = left.filter((_, i) => worth[i] >= 0);
    if (good.length === left.length) return left;
    // If none of them is any good, it may be because of one of the others.
    left = good.length ? good : left.filter((_, i) => i !== worth.indexOf(Math.min(...worth)));
  }
}
