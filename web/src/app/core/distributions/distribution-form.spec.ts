import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import type { AssetId, Distributions } from '../../api/generated';
import {
  type PaymentModel,
  distributionsBody,
  distributionsForm,
  modelOfDistributions,
  newestFirst,
  nextPayment,
} from './distribution-form';

const uah = '10' as AssetId;
const row = (payDate: string, amount = '1,10', recordDate = ''): PaymentModel => ({
  recordDate,
  payDate,
  amount,
  asset: uah,
});

describe('nextPayment', () => {
  it('steps one frequency after the latest pay date and copies its amount and asset', () => {
    const rows = [row('2026-06-20', '1,15'), row('2026-05-20', '1,08')];
    expect(nextPayment(rows, 'Monthly', '99')).toEqual({
      recordDate: '',
      payDate: '2026-07-20',
      amount: '1,15',
      asset: uah,
    });
    expect(nextPayment(rows, 'Quarterly', '99').payDate).toBe('2026-09-20');
    expect(nextPayment(rows, 'SemiAnnual', '99').payDate).toBe('2026-12-20');
    expect(nextPayment(rows, 'Annual', '99').payDate).toBe('2027-06-20');
  });

  it('finds the latest pay date whatever the row order', () => {
    const rows = [row('2026-01-20'), row('2026-03-20'), row('2026-02-20')];
    expect(nextPayment(rows, 'Monthly', '').payDate).toBe('2026-04-20');
  });

  it('cuts the day to the end of the month and counts from the latest date', () => {
    expect(nextPayment([row('2026-01-31')], 'Monthly', '').payDate).toBe('2026-02-28');
    expect(nextPayment([row('2026-02-28')], 'Monthly', '').payDate).toBe('2026-03-28');
    expect(nextPayment([row('2024-02-29')], 'Annual', '').payDate).toBe('2025-02-28');
  });

  it('leaves the date empty for an irregular fund and still copies the amount', () => {
    const next = nextPayment([row('2026-06-20', '2,5')], 'Irregular', '99');
    expect(next.payDate).toBe('');
    expect(next.amount).toBe('2,5');
  });

  it('starts from the fallback asset when there is nothing to copy', () => {
    expect(nextPayment([], 'Monthly', '99')).toEqual({
      recordDate: '',
      payDate: '',
      amount: '',
      asset: '99',
    });
  });

  it('ignores rows whose pay date is not entered yet', () => {
    expect(nextPayment([row(''), row('2026-06-20')], 'Monthly', '').payDate).toBe('2026-07-20');
  });
});

describe('distributions model and body', () => {
  const stored: Distributions = {
    asset: '5' as AssetId,
    frequency: 'Monthly',
    payments: [
      { payDate: '2026-05-20', recordDate: null, amount: '1.08', asset: uah },
      { payDate: '2026-06-20', recordDate: '2026-05-31', amount: '1.10', asset: uah },
    ],
  };

  it('shows the payments newest first with typed amounts', () => {
    const model = modelOfDistributions(stored);
    expect(model.payments.map((p) => [p.payDate, p.recordDate, p.amount])).toEqual([
      ['2026-06-20', '2026-05-31', '1,10'],
      ['2026-05-20', '', '1,08'],
    ]);
    expect(newestFirst([{ payDate: 'a' }, { payDate: 'c' }, { payDate: 'b' }])).toEqual([
      { payDate: 'c' },
      { payDate: 'b' },
      { payDate: 'a' },
    ]);
  });

  it('sends the rows in the order shown, with decimal points and null for a missing record date', () => {
    expect(distributionsBody(modelOfDistributions(stored))).toEqual({
      frequency: 'Monthly',
      payments: [
        { recordDate: '2026-05-31', payDate: '2026-06-20', amount: '1.10', asset: uah },
        { recordDate: null, payDate: '2026-05-20', amount: '1.08', asset: uah },
      ],
    });
  });
});

describe('distributionsForm', () => {
  const amountErrors = (amount: string, scale: number): string[] =>
    TestBed.runInInjectionContext(() => {
      const model = signal({
        frequency: 'Monthly' as const,
        payments: [row('2026-06-20', amount)],
      });
      const form = distributionsForm(model, () => scale);
      return form.payments[0]!.amount()
        .errors()
        .map((e) => e.message ?? '');
    });

  it('accepts an amount per unit up to max(8, scale) decimal places', () => {
    expect(amountErrors('0,0835', 2)).toEqual([]);
    expect(amountErrors('0,12345678', 2)).toEqual([]);
    expect(amountErrors('0,123456789', 2)).toEqual([
      'Не більше 8 знаків після коми для суми за одиницю.',
    ]);
    expect(amountErrors('0,123456789', 12)).toEqual([]);
  });
});
