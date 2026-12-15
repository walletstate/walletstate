import type { AssetId, EntryView } from '../app/api/generated';
import { type Ledger, ledger, must } from './entries-fixture';
import { entry } from './fake-entries';

/** A wallet whose queue has the entries of `build`; halves are written against `Unsorted` by `half`. */
export function unsortedLedger(build: (f: Ledger, half: Half) => EntryView[] = () => []) {
  let half: Half = () => {
    throw new Error('not ready');
  };
  const l = ledger((f) => {
    const unsorted = must(f.system.find((a) => a.role === 'Unsorted'));
    half = (account, amount, more = {}, asset = f.uah.id) =>
      entry(
        [
          [account, asset, amount],
          [unsorted, asset, amount.startsWith('-') ? amount.slice(1) : `-${amount}`],
        ],
        more,
      );
    return build(f, half);
  });
  return { ...l, unsorted: must(l.system.find((a) => a.role === 'Unsorted')), half };
}

export type Half = (
  account: Ledger['monoBlack'],
  amount: string,
  more?: Partial<EntryView>,
  asset?: AssetId,
) => EntryView;
