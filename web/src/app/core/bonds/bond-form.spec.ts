import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import type { BondTerms } from '../../api/generated';
import {
  type BondTermsModel,
  blankBondTerms,
  bondBody,
  bondForm,
  couponAmount,
  generateCoupons,
  generateError,
  generatedRows,
  modelOfBond,
  shiftMonths,
} from './bond-form';

const filled = (): BondTermsModel => ({
  ...blankBondTerms('10'),
  faceValue: '1000',
  issuedOn: '2024-01-10',
  maturesOn: '2026-12-09',
  rate: '16,57',
  perYear: '2',
});

function errorsOf(model: BondTermsModel, scale = 2): Record<string, string[]> {
  return TestBed.runInInjectionContext(() => {
    const form = bondForm(signal(model), () => scale);
    const out: Record<string, string[]> = {};
    const walk = (name: string, tree: unknown) => {
      const state = (tree as () => { errors: () => { message?: string }[] })();
      const messages = state.errors().map((e) => e.message ?? '');
      if (messages.length) out[name] = messages;
    };
    walk('faceValue', form.faceValue);
    walk('faceAsset', form.faceAsset);
    walk('issuedOn', form.issuedOn);
    walk('maturesOn', form.maturesOn);
    walk('coupons', form.coupons);
    model.coupons.forEach((_, i) => {
      walk(`coupons[${i}].date`, form.coupons[i]?.date);
      walk(`coupons[${i}].amount`, form.coupons[i]?.amount);
    });
    return out;
  });
}

describe('coupon generation', () => {
  it('steps back from maturity every 12 / n months while the date is after the issue', () => {
    const coupons = generateCoupons({
      faceValue: '1000',
      rate: '16.57',
      perYear: 2,
      issuedOn: '2024-01-10',
      maturesOn: '2026-12-09',
      scale: 2,
    });
    expect(coupons).toEqual([
      { date: '2024-06-09', amount: '82.85' },
      { date: '2024-12-09', amount: '82.85' },
      { date: '2025-06-09', amount: '82.85' },
      { date: '2025-12-09', amount: '82.85' },
      { date: '2026-06-09', amount: '82.85' },
      { date: '2026-12-09', amount: '82.85' },
    ]);
  });

  it('supports yearly, quarterly and monthly payments', () => {
    const base = {
      faceValue: '1000',
      rate: '12',
      issuedOn: '2026-01-01',
      maturesOn: '2026-12-31',
      scale: 2,
    };
    expect(generateCoupons({ ...base, perYear: 1 }).map((c) => c.date)).toEqual(['2026-12-31']);
    expect(generateCoupons({ ...base, perYear: 4 }).map((c) => c.date)).toEqual([
      '2026-03-31',
      '2026-06-30',
      '2026-09-30',
      '2026-12-31',
    ]);
    const monthly = generateCoupons({ ...base, perYear: 12 });
    expect(monthly).toHaveLength(12);
    expect(monthly[0]).toEqual({ date: '2026-01-31', amount: '10.00' });
  });

  it('excludes a date equal to the issue date and keeps the day of maturity where the month has it', () => {
    const coupons = generateCoupons({
      faceValue: '1000',
      rate: '10',
      perYear: 2,
      issuedOn: '2026-06-09',
      maturesOn: '2026-12-09',
      scale: 2,
    });
    expect(coupons.map((c) => c.date)).toEqual(['2026-12-09']);
    expect(shiftMonths('2026-08-31', -6)).toBe('2026-02-28');
    expect(shiftMonths('2026-01-15', -2)).toBe('2025-11-15');
  });

  it('rounds each coupon half up to the scale of the face asset', () => {
    expect(couponAmount('1000', '16.57', 2, 2)).toBe('82.85');
    expect(couponAmount('1000', '10.01', 2, 2)).toBe('50.05');
    expect(couponAmount('1', '0.5', 1, 2)).toBe('0.01');
    expect(couponAmount('1000', '16.57', 2, 0)).toBe('83');
    expect(couponAmount('100.50', '7.25', 4, 3)).toBe('1.822');
  });

  it('turns the typed model into rows with decimal commas, or nothing while it is incomplete', () => {
    const rows = generatedRows(filled(), 2);
    expect(rows).toHaveLength(6);
    expect(rows?.[5]).toEqual({ date: '2026-12-09', amount: '82,85' });
    expect(generatedRows({ ...filled(), rate: '' }, 2)).toBeNull();
    expect(generateError({ ...filled(), rate: '0' })).not.toBeNull();
    expect(generateError({ ...filled(), faceValue: '' })).not.toBeNull();
    expect(generateError({ ...filled(), maturesOn: '2024-01-10' })).not.toBeNull();
    expect(generateError(filled())).toBeNull();
  });
});

describe('bond terms form', () => {
  it('accepts complete terms', () => {
    const model = { ...filled(), coupons: [{ date: '2026-12-09', amount: '82,85' }] };
    expect(errorsOf(model)).toEqual({});
  });

  it('checks the face value and its decimals against the face asset scale', () => {
    expect(Object.keys(errorsOf({ ...filled(), faceValue: '' }))).toEqual(['faceValue']);
    expect(Object.keys(errorsOf({ ...filled(), faceValue: '0' }))).toEqual(['faceValue']);
    expect(Object.keys(errorsOf({ ...filled(), faceValue: '1000,5' }, 0))).toEqual(['faceValue']);
    expect(errorsOf({ ...filled(), faceValue: '1000,5' }, 2)).toEqual({});
    expect(Object.keys(errorsOf({ ...filled(), faceAsset: '' }))).toEqual(['faceAsset']);
  });

  it('lets a coupon have max(8, scale) decimal places and the face value only the scale', () => {
    const coupon = (amount: string) => ({ ...filled(), coupons: [{ date: '2026-12-09', amount }] });
    expect(errorsOf(coupon('82,855'), 2)).toEqual({});
    expect(errorsOf(coupon('82,12345678'), 2)).toEqual({});
    expect(Object.keys(errorsOf(coupon('82,123456789'), 2))).toEqual(['coupons[0].amount']);
    expect(errorsOf(coupon('82,123456789'), 10)).toEqual({});
    expect(Object.keys(errorsOf({ ...filled(), faceValue: '1000,005' }, 2))).toEqual(['faceValue']);
  });

  it('checks the dates and the coupons: range, duplicates, amounts', () => {
    const errors = errorsOf({
      ...filled(),
      coupons: [
        { date: '2024-01-10', amount: '10' },
        { date: '2026-12-10', amount: '10' },
        { date: '2025-06-09', amount: '10' },
        { date: '2025-06-09', amount: '' },
        { date: '', amount: '0' },
        { date: '2025-12-09', amount: '10,123456789' },
      ],
    });
    expect(Object.keys(errors).sort()).toEqual([
      'coupons[0].date',
      'coupons[1].date',
      'coupons[2].date',
      'coupons[3].amount',
      'coupons[3].date',
      'coupons[4].amount',
      'coupons[4].date',
      'coupons[5].amount',
    ]);
    expect(Object.keys(errorsOf({ ...filled(), maturesOn: '2024-01-10' }))).toEqual(['maturesOn']);
  });

  it('maps the form to the request and back', () => {
    const model: BondTermsModel = {
      ...filled(),
      faceValue: '1 000,00',
      coupons: [{ date: '2026-12-09', amount: '82,85' }],
    };
    expect(bondBody(model)).toEqual({
      faceValue: '1000.00',
      faceAsset: '10',
      issuedOn: '2024-01-10',
      maturesOn: '2026-12-09',
      coupons: [{ date: '2026-12-09', amount: '82.85' }],
    });
    const stored: BondTerms = {
      asset: '5' as BondTerms['asset'],
      faceValue: '1000',
      faceAsset: '10' as BondTerms['faceAsset'],
      issuedOn: '2024-01-10',
      maturesOn: '2026-12-09',
      coupons: [{ date: '2026-12-09', amount: '82.85' }],
    };
    expect(modelOfBond(stored)).toMatchObject({
      faceValue: '1000',
      coupons: [{ date: '2026-12-09', amount: '82,85' }],
    });
  });
});
