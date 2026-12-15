import type { ApiError } from '../../api/generated';
import { errorText } from '../../core/errors/error-text';
import type { ApiFailure } from '../../core/http/api-failure';
import type { Toasts } from '../../ui/toast/toast';

const stale: readonly string[] = ['WalletAssetNotFound', 'WalletAssetFolderNotFound'];

/** Failures after which a dialog on the asset closes: the screen is out of date or the wallet is full. */
export const leavingCodes: readonly string[] = [
  ...stale,
  'WalletAssetLimitReached',
  'AssetNotFound',
];

/** An error toast: a stale list and the asset limit have titles of their own. */
export function walletAssetFailureToast(
  toasts: Toasts,
  title: string,
  failure: ApiFailure<ApiError>,
): void {
  const code = failure.kind === 'api' ? failure.body.error : '';
  const heading = stale.includes(code)
    ? $localize`:@@walletAsset.stale:Assets have already changed`
    : code === 'WalletAssetLimitReached'
      ? $localize`:@@walletAsset.tooMany:Too many assets`
      : title;
  toasts.show('err', heading, errorText(failure).message);
}
