import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import type { AccountId, AssetId, HoldingSettings } from '../../api/generated';
import { payment, settings } from '../../../testing/fake-holdings';
import { subject } from '../../../testing/fake-subjects';
import { netOf } from '../deposits/accrual-form';
import {
  type HoldingRecordModel,
  type PayoutModel,
  blankPayment,
  blankPayout,
  canReinvest,
  costOf,
  modelOfSettings,
  netOfRecord,
  pricePerUnit,
  paymentBody,
  payoutForm,
  sentPayouts,
  settingsBody,
  taxesForGross,
} from './holding-form';

const uah = '10' as AssetId;
const holder = '2' as AccountId;
const withTaxes = (taxes: HoldingSettings['taxes']): HoldingSettings =>
  settings(subject('ОВДП', { link: { type: 'Asset', asset: '5' as AssetId } }), {
    payouts: [{ account: '2' as AccountId, payoutAccount: '3' as AccountId }],
    incomeAccount: '7' as AccountId,
    taxes,
  });

function errorsOf(
  model: PayoutModel,
  needsPayout: (account: string) => boolean = () => false,
): Record<string, string[]> {
  return TestBed.runInInjectionContext(() => {
    const form = payoutForm(signal(model), needsPayout);
    const out: Record<string, string[]> = {};
    const walk = (name: string, tree: unknown) => {
      const state = (tree as () => { errors: () => { message?: string }[] })();
      const messages = state.errors().map((e) => e.message ?? '');
      if (messages.length) out[name] = messages;
    };
    model.payouts.forEach((_, i) => {
      walk(`payouts[${i}].account`, form.payouts[i]?.account);
      walk(`payouts[${i}].payoutAccount`, form.payouts[i]?.payoutAccount);
    });
    walk('incomeAccount', form.incomeAccount);
    model.taxes.forEach((_, i) => {
      walk(`taxes[${i}].name`, form.taxes[i]?.name);
      walk(`taxes[${i}].rate`, form.taxes[i]?.rate);
      walk(`taxes[${i}].account`, form.taxes[i]?.account);
    });
    return out;
  });
}

const plain: HoldingRecordModel = {
  gross: '',
  taxes: [],
  description: '',
  reinvest: false,
  units: '',
  cost: '',
  account: '',
};

describe('payout settings form', () => {
  it('needs the income category, and a payout account only for a row that cannot be paid to itself', () => {
    expect(Object.keys(errorsOf(blankPayout())).sort()).toEqual(['incomeAccount']);
    const rows = [
      { account: '2', payoutAccount: '' },
      { account: '4', payoutAccount: '' },
      { account: '5', payoutAccount: '3' },
    ];
    expect(errorsOf({ payouts: rows, incomeAccount: '7', taxes: [] }, (a) => a === '4')).toEqual({
      'payouts[1].payoutAccount': [
        $localize`:@@holding.payoutNeeded:This account cannot receive the payments: choose a payout account.`,
      ],
    });
  });

  it('refuses a row without an account and two rows of one account', () => {
    const errors = errorsOf({
      payouts: [
        { account: '', payoutAccount: '3' },
        { account: '2', payoutAccount: '' },
        { account: '2', payoutAccount: '3' },
      ],
      incomeAccount: '7',
      taxes: [],
    });
    expect(Object.keys(errors).sort()).toEqual([
      'payouts[0].account',
      'payouts[1].account',
      'payouts[2].account',
    ]);
  });

  it('checks the tax rows: names, rates, categories', () => {
    const errors = errorsOf({
      payouts: [],
      incomeAccount: '7',
      taxes: [
        { name: 'ПДФО', rate: '18', account: '9' },
        { name: 'пдфо', rate: '0', account: '' },
      ],
    });
    expect(Object.keys(errors).sort()).toEqual([
      'taxes[0].name',
      'taxes[1].account',
      'taxes[1].name',
      'taxes[1].rate',
    ]);
  });

  it('maps settings to the form and the form to the request', () => {
    const stored = withTaxes([{ name: 'ПДФО', rate: '18.0000', account: '9' as AccountId }]);
    const model = modelOfSettings(stored);
    expect(model).toEqual({
      payouts: [{ account: '2', payoutAccount: '3' }],
      incomeAccount: '7',
      taxes: [{ name: 'ПДФО', rate: '18', account: '9' }],
    });
    expect(
      settingsBody({ ...model, taxes: [{ name: ' ПДФО ', rate: '13,5', account: '9' }] }),
    ).toEqual({
      payouts: [{ account: '2', payoutAccount: '3' }],
      incomeAccount: '7',
      taxes: [{ name: 'ПДФО', rate: '13.5', account: '9' }],
    });
  });

  it('adds a row for every account holding the security, and reads a rule to itself as the default', () => {
    const stored: HoldingSettings = {
      ...withTaxes([]),
      payouts: [
        { account: '2' as AccountId, payoutAccount: '3' as AccountId },
        { account: '6' as AccountId, payoutAccount: '6' as AccountId },
      ],
    };
    expect(modelOfSettings(stored, ['2', '8']).payouts).toEqual([
      { account: '2', payoutAccount: '3' },
      { account: '6', payoutAccount: '' },
      { account: '8', payoutAccount: '' },
    ]);
  });

  it('sends only the rows with a payout account other than the default, and finds them in the form', () => {
    const model: PayoutModel = {
      payouts: [
        { account: '2', payoutAccount: '' },
        { account: '4', payoutAccount: '9' },
        { account: '5', payoutAccount: '5' },
        { account: '', payoutAccount: '9' },
        { account: '6', payoutAccount: '8' },
      ],
      incomeAccount: '7',
      taxes: [],
    };
    expect(settingsBody(model).payouts).toEqual([
      { account: '4', payoutAccount: '9' },
      { account: '6', payoutAccount: '8' },
    ]);
    expect(sentPayouts(model)).toEqual([1, 4]);
  });
});

describe('payment amounts', () => {
  const taxed = withTaxes([
    { name: 'ПДФО', rate: '18', account: '9' as AccountId },
    { name: 'Військовий збір', rate: '5', account: '10' as AccountId },
  ]);

  it('starts a coupon from the computed gross and taxes and a redemption without taxes', () => {
    const coupon = payment('2026-06-10', 'Coupon', 'Due', uah, {
      gross: '1000',
      taxes: ['180', '50'],
      net: '770',
    });
    const model = blankPayment(coupon, coupon.parts[0]!, taxed, 'x');
    expect(model.gross).toBe('1000');
    expect(model.taxes).toEqual([{ amount: '180' }, { amount: '50' }]);
    expect(netOf(model)).toBe('770');
    const redemption = payment('2026-12-09', 'Redemption', 'Due', uah);
    expect(blankPayment(redemption, redemption.parts[0]!, taxed, 'x').taxes).toEqual([]);
  });

  it('proposes the taxes of a typed gross', () => {
    expect(taxesForGross('2485,5', taxed, 2)).toEqual([{ amount: '447.39' }, { amount: '124.28' }]);
    expect(taxesForGross('abc', taxed, 2)).toEqual([{ amount: '' }, { amount: '' }]);
  });

  it('sends taxes with a coupon and none with the redemption', () => {
    const coupon = payment('2026-06-10', 'Coupon', 'Due', uah);
    expect(
      paymentBody(
        { ...plain, gross: '2485,5', taxes: [{ amount: '447,39' }], description: ' ' },
        coupon,
        holder,
      ),
    ).toEqual({
      date: '2026-06-10',
      type: 'Coupon',
      account: '2',
      gross: '2485.5',
      taxes: ['447.39'],
      description: null,
    });
    const redemption = payment('2026-12-09', 'Redemption', 'Due', uah);
    const body = paymentBody(
      { ...plain, gross: '30000', taxes: [], description: 'Погашення' },
      redemption,
      holder,
    );
    expect(body).toEqual({
      date: '2026-12-09',
      type: 'Redemption',
      account: '2',
      gross: '30000',
      description: 'Погашення',
    });
    expect('taxes' in body).toBe(false);
  });

  it('sends the reinvestment of a distribution, with the cost left to the net when empty', () => {
    const dist = payment('2026-06-20', 'Distribution', 'Due', uah);
    const model = {
      ...plain,
      gross: '110',
      taxes: [{ amount: '9,90' }, { amount: '5,50' }],
      reinvest: true,
      units: '9',
      cost: '',
      account: '77',
    };
    expect(paymentBody(model, dist, holder)).toMatchObject({
      type: 'Distribution',
      taxes: ['9.90', '5.50'],
      reinvest: { units: '9', cost: null, account: '77' },
    });
    expect(paymentBody({ ...model, cost: '94,5' }, dist, holder).reinvest?.cost).toBe('94.5');
  });

  it('never sends a reinvestment for a coupon, nor when the switch is off', () => {
    const coupon = payment('2026-06-10', 'Coupon', 'Due', uah);
    const on = { ...plain, gross: '10', reinvest: true, units: '1', account: '1' };
    expect('reinvest' in paymentBody(on, coupon, holder)).toBe(false);
    const dist = payment('2026-06-20', 'Distribution', 'Due', uah);
    expect('reinvest' in paymentBody({ ...on, reinvest: false }, dist, holder)).toBe(false);
    expect(canReinvest(dist)).toBe(true);
    expect(canReinvest(coupon)).toBe(false);
  });

  it('works out the net, the cost and the price per unit of a reinvestment', () => {
    const m = { ...plain, gross: '110', taxes: [{ amount: '15,40' }] };
    expect(netOfRecord(m)).toBe('94.6');
    expect(costOf(m)).toBe('94.6');
    expect(costOf({ ...m, cost: '94,5' })).toBe('94.5');
    expect(costOf({ ...m, cost: 'x' })).toBeNull();
    expect(pricePerUnit('94.5', '9', 2)).toBe('10.50');
    expect(pricePerUnit('10', '3', 4)).toBe('3.3333');
    expect(pricePerUnit('10', '0', 2)).toBeNull();
  });
});
