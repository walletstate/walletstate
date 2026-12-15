import type { AssetId, ReportRow } from '../../../api/generated';
import { account } from '../../../../testing/fake-api';
import { type Accounts, byCategory, movements, summary } from './subject-report';

const uah = '1' as AssetId;
const usd = '2' as AssetId;
const interest = account('Відсотки', 'Income');
const rent = account('Оренда', 'Income');
const fees = account('Комісії', 'Expense');
const deposit = account('Deposit Mar', 'Asset');
const bank = account('Mono White', 'Asset');
const conversion = account('Conversion', 'Equity', { role: 'Conversion' });

const accounts: Accounts = new Map(
  [interest, rent, fees, deposit, bank, conversion].map((a) => [a.id, a]),
);

const row = (period: string, a: { id: string }, asset: AssetId, amount: string): ReportRow =>
  ({ period, account: a.id, asset, amount }) as ReportRow;

describe('summary', () => {
  it('takes income as minus the sum on Income accounts, expenses as the sum on Expense accounts', () => {
    const rows = [
      row('2026-01-01', interest, uah, '-150'),
      row('2026-02-01', interest, uah, '-157.41'),
      row('2026-02-01', fees, uah, '10'),
    ];
    expect(summary(rows, accounts)).toEqual([
      { asset: uah, income: '307.41', expenses: '10', result: '297.41' },
    ]);
  });

  it('keeps assets apart and in the order given, with a negative result', () => {
    const rows = [
      row('2026-01-01', fees, usd, '5'),
      row('2026-01-01', interest, uah, '-10'),
      row('2026-01-01', fees, uah, '30'),
    ];
    const order = new Map([
      [uah, 0],
      [usd, 1],
    ]);
    expect(summary(rows, accounts, order)).toEqual([
      { asset: uah, income: '10', expenses: '30', result: '-20' },
      { asset: usd, income: '0', expenses: '5', result: '-5' },
    ]);
  });

  it('leaves out movements on other accounts and assets that only have them', () => {
    const rows = [
      row('2026-01-01', deposit, uah, '1000'),
      row('2026-01-01', bank, uah, '-1000'),
      row('2026-01-01', conversion, usd, '3'),
      row('2026-01-01', interest, uah, '-5'),
    ];
    expect(summary(rows, accounts)).toEqual([
      { asset: uah, income: '5', expenses: '0', result: '5' },
    ]);
  });

  it('is empty without rows', () => {
    expect(summary([], accounts)).toEqual([]);
  });
});

describe('byCategory', () => {
  const rows = [
    row('2026-02-01', fees, uah, '10'),
    row('2026-01-01', interest, uah, '-150'),
    row('2026-02-01', interest, uah, '-157.41'),
    row('2026-02-01', bank, uah, '-500'),
  ];

  it('lists the periods in order, income categories before expense ones', () => {
    const [table] = byCategory(rows, accounts);
    expect(table?.income).toEqual([interest.id]);
    expect(table?.expense).toEqual([fees.id]);
    expect(table?.periods.map((p) => p.period)).toEqual(['2026-01-01', '2026-02-01']);
  });

  it('shows income and expenses as positive amounts and the result per period', () => {
    const [table] = byCategory(rows, accounts);
    const [january, february] = table?.periods ?? [];
    expect(january?.cells.get(interest.id)).toBe('150');
    expect(january?.cells.has(fees.id)).toBe(false);
    expect(january?.result).toBe('150');
    expect(february?.cells.get(fees.id)).toBe('10');
    expect(february?.result).toBe('147.41');
  });

  it('totals every category and the result, without the other accounts', () => {
    const [table] = byCategory(rows, accounts);
    expect(table?.total.cells.get(interest.id)).toBe('307.41');
    expect(table?.total.cells.get(fees.id)).toBe('10');
    expect(table?.total.result).toBe('297.41');
  });

  it('makes one table per asset', () => {
    const tables = byCategory(
      [row('2026-01-01', interest, uah, '-1'), row('2026-01-01', rent, usd, '-2')],
      accounts,
    );
    expect(tables.map((t) => t.asset)).toEqual([uah, usd]);
  });

  it('has no table for a subject with movements only', () => {
    expect(byCategory([row('2026-01-01', deposit, uah, '5')], accounts)).toEqual([]);
  });
});

describe('movements', () => {
  it('is null when every row is a category', () => {
    expect(movements([row('2026-01-01', interest, uah, '-1')], accounts)).toBeNull();
  });

  it('sums money and system accounts per period, account and asset, apart from the categories', () => {
    const rows = [
      row('2024-01-01', bank, uah, '-31971'),
      row('2024-01-01', deposit, usd, '30'),
      row('2024-01-01', interest, uah, '-10'),
      row('2025-01-01', bank, uah, '33000'),
      row('2025-01-01', deposit, usd, '-30'),
    ];
    const table = movements(rows, accounts);
    expect(table?.columns.map((c) => `${c.account}/${c.asset}`)).toEqual([
      `${bank.id}/${uah}`,
      `${deposit.id}/${usd}`,
    ]);
    expect(table?.periods.map((p) => p.period)).toEqual(['2024-01-01', '2025-01-01']);
    expect([...(table?.periods[0]?.cells ?? [])]).toEqual([
      [`${bank.id}/${uah}`, '-31971'],
      [`${deposit.id}/${usd}`, '30'],
    ]);
    expect(table?.total.cells.get(`${bank.id}/${uah}`)).toBe('1029');
    expect(table?.total.cells.get(`${deposit.id}/${usd}`)).toBe('0');
  });

  it('counts a system account as a movement', () => {
    const table = movements([row('2026-01-01', conversion, uah, '7')], accounts);
    expect(table?.columns).toHaveLength(1);
  });
});
