import type { AccountId, AssetId, HoldingPayment, PaymentPart } from '../../api/generated';
import { part, paymentOf } from '../../../testing/fake-holdings';
import {
  dueCount,
  dueNet,
  dueParts,
  dueUnits,
  partActions,
  partKey,
  singleDuePart,
  singlePart,
} from './holding-parts';
import type { AccountView } from '../../api/generated';
import { payoutOf } from './payout-rules';

const uah = '10' as AssetId;
const mono = '1' as AccountId;
const inzhur = '2' as AccountId;
const icu = '3' as AccountId;

const payment = (parts: PaymentPart[]): HoldingPayment =>
  paymentOf({ date: '2026-06-10', type: 'Coupon', asset: uah, forecast: false }, parts);

const three = payment([
  part('Recorded', {
    account: mono,
    units: '20',
    gross: '1657',
    net: '1657',
    payoutAccount: '9' as AccountId,
  }),
  part('Due', { account: inzhur, units: '20', gross: '1657', net: '1657', payoutAccount: inzhur }),
  part('Due', { account: icu, units: '10', gross: '828.5', net: '828.5', payoutAccount: null }),
]);

describe('payment parts', () => {
  it('counts the parts still due and sums them', () => {
    expect(dueParts(three).map((p) => p.account)).toEqual([inzhur, icu]);
    expect(dueCount([three, payment([part('Due')])])).toBe(3);
    expect(dueNet(three)).toBe('2485.5');
    expect(dueUnits(three)).toBe('30');
    expect(three.status).toBe('Due');
  });

  it('leaves skipped parts out of the payment sum and closes the payment when every part is closed', () => {
    const skipped = payment([
      part('Recorded', { account: mono, units: '20', net: '1657', gross: '1657' }),
      part('Skipped', { account: icu, units: '10', net: '828.5', gross: '828.5' }),
    ]);
    expect(skipped.status).toBe('Closed');
    expect(skipped.net).toBe('1657');
    expect(skipped.units).toBe('20');
  });

  it('offers actions by status: a due part without a payout account can only be set up or skipped', () => {
    expect(partActions({ status: 'Due', payoutAccount: inzhur })).toEqual([
      'record',
      'link',
      'skip',
    ]);
    expect(partActions({ status: 'Due', payoutAccount: null })).toEqual(['payout', 'skip']);
    expect(partActions({ status: 'Linked', payoutAccount: inzhur })).toEqual(['reopen']);
    expect(partActions({ status: 'Skipped', payoutAccount: null })).toEqual(['reopen']);
    expect(partActions({ status: 'Recorded', payoutAccount: inzhur })).toEqual([]);
    expect(partActions({ status: 'Upcoming', payoutAccount: inzhur })).toEqual([]);
  });

  it('finds the single part of a payment and the key of a part', () => {
    expect(singlePart(three)).toBeUndefined();
    const one = payment([part('Due', { account: mono })]);
    expect(singlePart(one)?.account).toBe(mono);
    const mixed = payment([
      part('Recorded', { account: mono }),
      part('Due', { account: inzhur }),
      part('Skipped', { account: icu }),
    ]);
    expect(singlePart(mixed)).toBeUndefined();
    expect(singleDuePart(mixed)?.account).toBe(inzhur);
    expect(singleDuePart(three)).toBeUndefined();
    expect(partKey(three, three.parts[1]!)).toEqual({
      date: '2026-06-10',
      type: 'Coupon',
      account: inzhur,
    });
  });
});

describe('payout of a holding account', () => {
  const account = (id: string, supported: string[], more: Partial<AccountView> = {}) =>
    ({
      id,
      type: 'Asset',
      isActive: true,
      role: null,
      supportedAssets: supported,
      ...more,
    }) as unknown as AccountView;
  const accounts = new Map([
    ['1', account('1', ['bond'])],
    ['2', account('2', ['10', 'bond'])],
    ['3', account('3', [], { isActive: false })],
  ]);
  const find = (id: AccountId) => accounts.get(id);

  it('is the rule, else the account itself when it accepts the payment asset, else a rule is needed', () => {
    const rules = [{ account: '1' as AccountId, payoutAccount: '2' as AccountId }];
    expect(payoutOf('1' as AccountId, rules, find, uah)).toEqual({ kind: 'rule', to: '2' });
    expect(payoutOf('1' as AccountId, [], find, uah)).toEqual({ kind: 'needed' });
    expect(payoutOf('2' as AccountId, [], find, uah)).toEqual({ kind: 'same' });
    expect(payoutOf('3' as AccountId, [], find, uah)).toEqual({ kind: 'needed' });
    expect(payoutOf('1' as AccountId, [], find, null)).toEqual({ kind: 'same' });
  });
});
