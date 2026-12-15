import type { AccountId, AccountView, AssetId } from '../../api/generated';

/** Where the payments of a holding account go: by its rule, to the account itself, or nowhere yet (a rule is needed). */
export type Payout =
  | { readonly kind: 'rule'; readonly to: AccountId }
  | { readonly kind: 'same' }
  | { readonly kind: 'needed' };

/** An active, non-system `Asset` account of the wallet. */
export const isRegular = (a: AccountView): boolean => a.isActive && !a.role && a.type === 'Asset';

/** Whether the account accepts the asset; any asset while the payment asset is unknown. */
export const acceptsAsset = (a: AccountView, asset: AssetId | null | undefined): boolean =>
  !asset || a.supportedAssets.length === 0 || a.supportedAssets.includes(asset);

/** Whether a holding account is paid to itself without a rule: it is a regular account that accepts the payment asset. */
export const paysItself = (
  a: AccountView | undefined,
  asset: AssetId | null | undefined,
): boolean => !!a && isRegular(a) && acceptsAsset(a, asset);

/** The payout of a holding account: its rule, else itself when it can receive the payments, else it needs a rule. */
export function payoutOf(
  account: AccountId,
  rules: readonly { account: AccountId; payoutAccount: AccountId }[],
  find: (id: AccountId) => AccountView | undefined,
  asset: AssetId | null | undefined,
): Payout {
  const rule = rules.find((r) => r.account === account);
  if (rule)
    return rule.payoutAccount === account
      ? { kind: 'same' }
      : { kind: 'rule', to: rule.payoutAccount };
  return paysItself(find(account), asset) ? { kind: 'same' } : { kind: 'needed' };
}
