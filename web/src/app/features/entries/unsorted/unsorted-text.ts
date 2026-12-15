import type { AssetId, EntryView } from '../../../api/generated';
import type { NotPair } from '../../../core/entries/transfer-pair';

/** Why two chosen entries are not a pair, in words; `money` shows a signed amount of an asset. */
export function reasonText(
  reason: NotPair,
  money: (amount: string, asset: AssetId) => string,
): string {
  switch (reason.reason) {
    case 'half':
      return $localize`:@@unsorted.notHalf:One of them has not exactly one posting on “Unsorted” or no account with money, so it is not half of a transfer`;
    case 'assets':
      return $localize`:@@unsorted.notAssets:The assets differ: a transfer moves one asset`;
    case 'direction':
      return $localize`:@@unsorted.notDirection:Both go the same way: one must be a debit and the other a credit`;
    case 'amounts': {
      const first = money(reason.first, reason.asset);
      const second = money(reason.second, reason.asset);
      return $localize`:@@unsorted.notAmounts:The amounts do not cancel: ${first}:first: and ${second}:second:`;
    }
    case 'account':
      return $localize`:@@unsorted.notAccount:Both are on the same account: a transfer goes between two accounts`;
    case 'size':
      return $localize`:@@unsorted.notSize:Together they have too many postings for one transfer`;
  }
}

/** The entry as a person knows it. */
export const entryTitle = (e: EntryView, fallback: string): string => e.description || fallback;
