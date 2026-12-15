import type { FieldTree, ValidationError } from '@angular/forms/signals';

import type { ApiError } from '../../api/generated';
import type { ApiFailure } from '../../core/http/api-failure';

/** A picker that holds an id, to mark when the server says that id is wrong. */
export interface RefSpot {
  readonly id: string;
  readonly field: FieldTree<unknown>;
}

type RefCode = ApiError['error'];

/** What the server may say is wrong with the id in `details[key]`, the text for the picker, and the pickers that can hold it. */
export interface RefRule {
  readonly key: 'lookup' | 'account' | 'asset';
  readonly text: (details: Readonly<Record<string, string>>) => string;
  readonly spots: readonly RefSpot[];
}

/** The text a picker shows for a lookup, account or asset the server refused. */
export const refText = {
  lookupNotFound: () => $localize`:@@ref.lookupNotFound:This lookup was not found.`,
  lookupWrongTarget: () => $localize`:@@ref.lookupWrongTarget:This lookup is of the wrong kind.`,
  accountNotFound: () =>
    $localize`:@@ref.accountNotFound:This account was not found or is archived.`,
  accountWrongType: (expected: string | undefined) =>
    expected === 'Expense'
      ? $localize`:@@ref.expenseNeeded:An expense category is needed.`
      : $localize`:@@ref.balanceNeeded:An asset or liability account is needed.`,
  assetNotEnabled: () => $localize`:@@ref.assetNotEnabled:This asset is disabled in the wallet.`,
};

/**
 * A refused id put on the pickers that hold it; `null` when the failure is not one of the rules
 * or no picker holds the id, so the caller shows it above the actions.
 */
export function refErrors(
  failure: ApiFailure<ApiError>,
  rules: Partial<Record<RefCode, RefRule>>,
): ValidationError.WithOptionalFieldTree[] | null {
  if (failure.kind !== 'api') return null;
  const rule = rules[failure.body.error];
  if (!rule) return null;
  const details = (failure.body as unknown as { details: unknown }).details as Readonly<
    Record<string, string>
  >;
  const id = details[rule.key];
  const placed = rule.spots.filter((s) => s.id === id);
  if (placed.length === 0) return null;
  return placed.map((s) => ({ kind: 'server', message: rule.text(details), fieldTree: s.field }));
}
