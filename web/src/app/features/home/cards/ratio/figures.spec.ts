import type { AssetId, SubjectRow } from '../../../../api/generated';
import { type SumFigure, ratioFigures, subjectSum } from './figures';

const uah = 'uah' as AssetId;

const sum = (amount: string): SumFigure => ({ amount, counted: true, unpriced: false });
const nothing: SumFigure = { amount: '0', counted: false, unpriced: false };

const of = (part: string, whole: string) => ratioFigures(sum(part), sum(whole));

const row = (subject: string | null, type: 'Income' | 'Expense', amount: string): SubjectRow => ({
  subject: subject as SubjectRow['subject'],
  type,
  asset: uah,
  amount: type === 'Income' ? `-${amount}` : amount,
});

const rows = [
  row('rent', 'Income', '10000'),
  row('rent', 'Expense', '1800'),
  row(null, 'Expense', '15000'),
  row('car', 'Expense', '5000'),
];

describe('Figures of a ratio', () => {
  it('Expenses of income', () => {
    expect(of('41000', '50000')).toMatchObject({ percent: '82 %', value: 82, reason: null });
  });

  it('Mandatory expenses covered by net passive income', () => {
    expect(of('5000', '20000')).toMatchObject({ percent: '25 %', reason: null });
  });

  it('Own expenses left out', () => {
    const whole = subjectSum(rows, new Set(['rent']), uah, 'Expenses');
    expect([whole.amount, whole.leftOut]).toEqual(['20000', '1800']);
    expect(ratioFigures(sum('8200'), whole)).toMatchObject({ percent: '41 %' });
  });

  it('Own expenses counted', () => {
    const whole = subjectSum(rows, new Set(), uah, 'Expenses');
    expect([whole.amount, whole.leftOut]).toEqual(['21800', '0']);
    expect(ratioFigures(sum('8200'), whole)).toMatchObject({ percent: '38 %' });
  });

  it('More than the whole', () => {
    expect(of('67000', '50000')).toMatchObject({ percent: '134 %', value: 134 });
  });

  it('Net income below zero', () => {
    expect(of('-7000', '20000')).toMatchObject({ percent: null, value: null, reason: 'belowZero' });
  });

  it('Nothing to divide by', () => {
    expect(ratioFigures(sum('3000'), sum('0'))).toMatchObject({
      percent: null,
      reason: 'nothingToDivide',
    });
    expect(ratioFigures(sum('3000'), sum('-100'))).toMatchObject({
      percent: null,
      reason: 'wholeBelowZero',
    });
    expect(ratioFigures(sum('3000'), nothing)).toMatchObject({ reason: 'nothingToDivide' });
    expect(ratioFigures(nothing, nothing)).toEqual({ kind: 'nothing' });
  });

  it('Nothing earned yet', () => {
    expect(ratioFigures(nothing, sum('3000'))).toMatchObject({ percent: '0 %', reason: null });
  });

  it('Almost all', () => {
    expect(of('9960', '10000')).toMatchObject({ percent: '<100 %' });
    expect(of('10040', '10000')).toMatchObject({ percent: '>100 %' });
    expect(of('10000.00', '10000')).toMatchObject({ percent: '100 %' });
    expect(of('40', '10000')).toMatchObject({ percent: '<1 %' });
  });

  it('never reads as the goal without being it, and compares the goal exactly', () => {
    const goal = (kind: 'AtMost' | 'AtLeast', part: string) =>
      ratioFigures(sum(part), sum('10000'), { kind, percent: 80 });
    expect(goal('AtMost', '8000.01')).toMatchObject({ percent: '>80 %', state: 'missed' });
    expect(goal('AtLeast', '7999.99')).toMatchObject({ percent: '<80 %', state: 'missed' });
    expect(goal('AtMost', '8000')).toMatchObject({ percent: '80 %', state: 'met' });
    expect(goal('AtLeast', '8000')).toMatchObject({ state: 'met' });
    expect(ratioFigures(sum('-1'), sum('10'), { kind: 'AtLeast', percent: 50 })).toMatchObject({
      state: null,
    });
  });

  it('gives no percentage to a sum of only what has no price', () => {
    expect(
      ratioFigures({ amount: '0', counted: false, unpriced: true }, sum('3000')),
    ).toMatchObject({ percent: null, reason: 'unpriced' });
  });
});
