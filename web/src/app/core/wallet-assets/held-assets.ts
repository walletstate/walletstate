import type { AccountBalance, AccountView, AssetId } from '../../api/generated';

/**
 * The assets with a non-zero balance on an `Asset`, `Liability` or `Equity` account. A disabled wallet asset in this
 * set stays visible: the balances are still there. `balances` lists non-zero balances only.
 */
export function heldAssets(
  balances: readonly AccountBalance[],
  accounts: readonly AccountView[],
): ReadonlySet<AssetId> {
  const onBalanceSheet = new Set(
    accounts
      .filter(
        (a) => !a.role && (a.type === 'Asset' || a.type === 'Liability' || a.type === 'Equity'),
      )
      .map((a) => a.id),
  );
  return new Set(
    balances
      .filter((b) => onBalanceSheet.has(b.account) && !/^[-+]?0*\.?0*$/.test(b.amount.trim()))
      .map((b) => b.asset),
  );
}
