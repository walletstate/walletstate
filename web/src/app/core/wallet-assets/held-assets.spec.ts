import type { AccountBalance, AccountId, AccountView, AssetId } from '../../api/generated';
import { heldAssets } from './held-assets';

const account = (id: string, type: AccountView['type']) =>
  ({ id: id as AccountId, type }) as AccountView;
const balance = (accountId: string, asset: string, amount: string): AccountBalance => ({
  account: accountId as AccountId,
  asset: asset as AssetId,
  amount,
});

describe('heldAssets', () => {
  const accounts = [
    account('earn', 'Asset'),
    account('card', 'Liability'),
    account('food', 'Expense'),
  ];

  it('collects the assets with a balance on a balance-sheet account', () => {
    const held = heldAssets(
      [balance('earn', 'near', '24.61830275'), balance('card', 'usd', '-10')],
      accounts,
    );
    expect([...held].sort()).toEqual(['near', 'usd']);
  });

  it('does not count a system account as holding', () => {
    const opening = { ...account('opening', 'Equity'), role: 'Opening' } as AccountView;
    const held = heldAssets([balance('opening', 'doge', '-10')], [...accounts, opening]);
    expect(held.size).toBe(0);
  });

  it('ignores zero balances and income or expense accounts', () => {
    const held = heldAssets(
      [balance('earn', 'doge', '0.000'), balance('food', 'uah', '120')],
      accounts,
    );
    expect(held.size).toBe(0);
  });
});
