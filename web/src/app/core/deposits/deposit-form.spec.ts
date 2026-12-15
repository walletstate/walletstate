import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import type { DepositTerms } from '../../api/generated';
import { terms } from '../../../testing/fake-deposits';
import { subject } from '../../../testing/fake-subjects';
import {
  type TermsModel,
  blankTerms,
  modelOfTerms,
  normalizePercent,
  rateError,
  taxRateError,
  termsBody,
  termsForm,
} from './deposit-form';
import { blankAccrual, netOf, percentOf, taxesFor } from './accrual-form';
import { percentText, shortDate, periodText } from './deposit-text';

const base = (): TermsModel => ({
  ...blankTerms('2026-03-06', '1000', false),
  account: '5',
  incomeAccount: '7',
  rates: [{ from: '2026-03-06', rate: '14' }],
});

function errorsOf(model: TermsModel): Record<string, string[]> {
  return TestBed.runInInjectionContext(() => {
    const m = signal(model);
    const form = termsForm(m);
    const out: Record<string, string[]> = {};
    const walk = (name: string, tree: unknown) => {
      const state = (tree as () => { errors: () => { message?: string }[] })();
      const messages = state.errors().map((e) => e.message ?? '');
      if (messages.length) out[name] = messages;
    };
    walk('termCount', form.termCount);
    walk('interestPeriod', form.interestPeriod);
    walk('payoutAccount', form.payoutAccount);
    walk('incomeAccount', form.incomeAccount);
    model.rates.forEach((_, i) => {
      walk(`rates[${i}].from`, form.rates[i]?.from);
      walk(`rates[${i}].rate`, form.rates[i]?.rate);
    });
    model.taxes.forEach((_, i) => {
      walk(`taxes[${i}].name`, form.taxes[i]?.name);
      walk(`taxes[${i}].rate`, form.taxes[i]?.rate);
      walk(`taxes[${i}].account`, form.taxes[i]?.account);
    });
    return out;
  });
}

describe('deposit terms form', () => {
  it('accepts a monthly deposit with one rate', () => {
    expect(errorsOf(base())).toEqual({});
  });

  it('reads percentages with a comma and rejects what the server would', () => {
    expect(normalizePercent('13,5')).toBe('13.5');
    expect(normalizePercent('007.25')).toBe('7.25');
    expect(normalizePercent('1.23456')).toBeNull();
    expect(rateError('1001')).not.toBeNull();
    expect(rateError('0')).toBeNull();
    expect(taxRateError('0')).not.toBeNull();
    expect(taxRateError('100')).not.toBeNull();
    expect(taxRateError('18')).toBeNull();
  });

  it('checks the term, interest at maturity, payout account and categories', () => {
    const errors = errorsOf({
      ...base(),
      termUnit: 'Month',
      termCount: '121',
      interestTo: 'Payout',
      incomeAccount: '',
    });
    expect(Object.keys(errors).sort()).toEqual(['incomeAccount', 'payoutAccount', 'termCount']);
    const open = errorsOf({ ...base(), termUnit: 'None', interestPeriod: 'AtMaturity' });
    expect(Object.keys(open)).toEqual(['interestPeriod']);
  });

  it('checks rates and taxes: dates, duplicates, names and categories', () => {
    const errors = errorsOf({
      ...base(),
      rates: [
        { from: '2026-03-06', rate: '14' },
        { from: '2026-03-06', rate: '' },
        { from: '2026-01-01', rate: '12' },
      ],
      taxes: [
        { name: 'ПДФО', rate: '18', account: '9' },
        { name: 'пдфо', rate: '5', account: '' },
      ],
    });
    expect(Object.keys(errors).sort()).toEqual([
      'rates[0].from',
      'rates[1].from',
      'rates[1].rate',
      'rates[2].from',
      'taxes[0].name',
      'taxes[1].account',
      'taxes[1].name',
    ]);
  });

  it('maps the form to the request: no term, rates in form order, payout only when chosen', () => {
    const body = termsBody({
      ...base(),
      termUnit: 'None',
      autoRenew: true,
      interestTo: 'Capitalize',
      payoutAccount: '3',
      rates: [
        { from: '2026-06-01', rate: '12,5' },
        { from: '2026-03-06', rate: '14' },
      ],
      taxes: [{ name: ' ПДФО ', rate: '18', account: '9' }],
    });
    expect(body.term).toBeNull();
    expect(body.autoRenew).toBe(false);
    expect(body.payoutAccount).toBeNull();
    expect(body.rates).toEqual([
      { from: '2026-06-01', rate: '12.5' },
      { from: '2026-03-06', rate: '14' },
    ]);
    expect(body.taxes).toEqual([{ name: 'ПДФО', rate: '18', account: '9' }]);
    expect(body).not.toHaveProperty('zone');
    const fixed = termsBody({ ...base(), termCount: '3', termUnit: 'Day', autoRenew: true });
    expect(fixed.term).toEqual({ count: 3, unit: 'Day' });
    expect(fixed.autoRenew).toBe(true);
  });

  it('starts new terms from the taxes, income category and day basis of another deposit', () => {
    const like: DepositTerms = terms(subject('Інший'), {
      dayCount: 'ActualActual',
      incomeAccount: '7' as DepositTerms['incomeAccount'],
      taxes: [{ name: 'ПДФО', rate: '18.0000', account: '9' as DepositTerms['incomeAccount'] }],
    });
    const m = blankTerms('2026-11-27', '1', true, like);
    expect(m.dayCount).toBe('ActualActual');
    expect(m.incomeAccount).toBe('7');
    expect(m.taxes).toEqual([{ name: 'ПДФО', rate: '18', account: '9' }]);
    expect(m.pickAccount).toBe(true);
    expect(modelOfTerms(like).taxes[0]?.rate).toBe('18');
  });
});

describe('accrual amounts', () => {
  const t = terms(subject('Депозит'), {
    taxes: [
      { name: 'ПДФО', rate: '18', account: '9' as DepositTerms['incomeAccount'] },
      { name: 'Військовий збір', rate: '5', account: '10' as DepositTerms['incomeAccount'] },
    ],
  });

  it('takes a percentage of the gross rounded half up', () => {
    expect(percentOf('142.68', '18', 2)).toBe('25.68');
    expect(percentOf('142.68', '5', 2)).toBe('7.13');
    expect(percentOf('100', '0.5', 2)).toBe('0.50');
  });

  it('proposes the taxes of a typed gross and the net', () => {
    expect(taxesFor('142,68', t, 2)).toEqual([{ amount: '25.68' }, { amount: '7.13' }]);
    expect(taxesFor('abc', t, 2)).toEqual([{ amount: '' }, { amount: '' }]);
    const model = {
      gross: '142,68',
      taxes: [{ amount: '25,68' }, { amount: '7,13' }],
      description: '',
    };
    expect(netOf(model)).toBe('109.87');
    expect(netOf({ ...model, gross: '' })).toBeNull();
  });

  it('starts empty for a period without a rate and with the computed amounts otherwise', () => {
    const period = {
      from: '2026-10-06',
      to: '2026-11-06',
      termStart: '2026-03-06',
      status: 'Due' as const,
    };
    expect(blankAccrual({ ...period, gross: null }, t, 'x').gross).toBe('');
    const computed = blankAccrual({ ...period, gross: '142.68', taxes: ['25.68', '7.13'] }, t, 'x');
    expect(computed.gross).toBe('142,68');
    expect(computed.taxes).toEqual([{ amount: '25,68' }, { amount: '7,13' }]);
  });
});

describe('deposit text', () => {
  it('writes percentages, dates and periods the way the mockups do', () => {
    expect(percentText('13.5000')).toBe('13,5 %');
    expect(percentText('14')).toBe('14 %');
    expect(shortDate('2027-03-06')).toBe('6 бер 2027');
    expect(periodText({ from: '2026-10-06', to: '2026-11-06' })).toBe('6 жов – 6 лис');
    expect(periodText({ from: '2026-12-06', to: '2027-01-06' })).toBe('6 гру 2026 – 6 січ 2027');
  });
});
