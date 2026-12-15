import type { ApiError } from '../../../api/generated';
import { errorText } from '../../../core/errors/error-text';
import type { ApiFailure } from '../../../core/http/api-failure';
import type { Toasts } from '../../../ui/toast/toast';

const stale: readonly string[] = ['AccountNotFound', 'AccountFolderNotFound'];

/** An error toast: a stale list and the account limit have titles of their own. */
export function accountFailureToast(
  toasts: Toasts,
  title: string,
  failure: ApiFailure<ApiError>,
): void {
  const code = failure.kind === 'api' ? failure.body.error : '';
  const heading = stale.includes(code)
    ? $localize`:@@account.stale:Accounts have already changed`
    : code === 'AccountLimitReached'
      ? $localize`:@@account.tooMany:Too many accounts`
      : title;
  toasts.show('err', heading, errorText(failure).message);
}
