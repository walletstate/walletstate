import type { AccountRole, ApiError, EntryKind } from '../../api/generated';
import { errorText } from '../errors/error-text';
import type { ApiFailure } from '../http/api-failure';
import type { Toasts } from '../../ui/toast/toast';
import type { IconName } from '../../ui/icon/icons';

/** The localized name of a system account. */
export function systemName(role: AccountRole): string {
  switch (role) {
    case 'Conversion':
      return $localize`:@@account.role.Conversion:Conversion`;
    case 'Opening':
      return $localize`:@@account.role.Opening:Opening balances`;
    case 'Unsorted':
      return $localize`:@@account.role.Unsorted:Unsorted`;
  }
}

/** The kind of an entry as a word; an entry without a kind is just an entry. */
export function kindName(kind: EntryKind | null | undefined): string {
  switch (kind) {
    case 'Spending':
      return $localize`:@@entry.kind.Spending:Spending`;
    case 'Income':
      return $localize`:@@entry.kind.Income:Income`;
    case 'Transfer':
      return $localize`:@@entry.kind.Transfer:Transfer`;
    case 'Exchange':
      return $localize`:@@entry.kind.Exchange:Exchange`;
    case 'Opening':
      return $localize`:@@entry.kind.Opening:Opening balance`;
    case 'Other':
      return $localize`:@@entry.kind.Other:Other`;
    default:
      return $localize`:@@entry.kind.None:Entry`;
  }
}

export function kindIcon(kind: EntryKind | null | undefined): IconName {
  switch (kind) {
    case 'Spending':
      return 'cart';
    case 'Income':
      return 'upload';
    case 'Transfer':
      return 'forward';
    case 'Exchange':
      return 'swap';
    default:
      return 'lines';
  }
}

const staleCodes: readonly string[] = ['EntryNotFound', 'EntryAccountNotFound'];

/** An error toast for a failed entry action; a vanished entry or account has a title of its own. */
export function entryFailureToast(
  toasts: Toasts,
  title: string,
  failure: ApiFailure<ApiError>,
): void {
  const code = failure.kind === 'api' ? failure.body.error : '';
  const heading = staleCodes.includes(code)
    ? $localize`:@@entry.stale:Entries have already changed`
    : title;
  toasts.show('err', heading, errorText(failure).message);
}
