import type { Need, CardData } from '../../card-data';
import type { CardResult } from '../card-result';

/** «Нерозібране» reads the summary of the queue. */
export const unsortedNeeds = (): readonly Need[] => [{ kind: 'unsorted' }];

/** «Нерозібране» as it can be shown now: how many entries wait and what their balance is, per asset. */
export function presentUnsorted(_content: unknown, data: CardData): CardResult {
  const answer = data.unsorted();
  if (data.status(['assets']) === 'failed' || answer?.status === 'failed')
    return { kind: 'failed', failure: answer?.status === 'failed' ? answer.failure : null };
  if (data.status(['assets']) === 'loading' || answer?.status !== 'ready')
    return { kind: 'loading' };
  const { entries, balances } = answer.value;
  if (entries === 0) return { kind: 'sorted' };
  return {
    kind: 'queue',
    count: entries,
    balances: balances.map((b) => ({ amount: b.amount, asset: data.assetOf(b.asset) })),
  };
}
