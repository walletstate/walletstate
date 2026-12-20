import { type LedgerNames, ledgerActiveFilters, withoutValue } from './ledger-chips';
import { type LedgerFilter, emptyLedgerFilter } from './ledger-filter';

const names: LedgerNames = {
  account: (id) => ({ '11': 'Mono Black' })[id],
  category: (id) => ({ '21': 'Електроніка' })[id],
  asset: (id) => ({ '31': 'USD' })[id],
  subject: (id) => ({ '41': 'Квартира' })[id],
  folder: (id) =>
    ({
      '51': { name: 'MonoBank', kind: 'Accounts' as const },
      '52': { name: 'Дім', kind: 'Expense' as const },
    })[id],
};

const text = (filter: LedgerFilter) =>
  ledgerActiveFilters(filter, names).map((c) => `${c.name}: ${c.text}`);

describe('ledger filter chips', () => {
  it('has none for an empty filter', () => {
    expect(ledgerActiveFilters(emptyLedgerFilter, names)).toEqual([]);
  });

  it('names every dimension', () => {
    expect(
      text({
        ...emptyLedgerFilter,
        q: 'кава',
        period: 'this-month',
        kinds: ['Spending', 'Opening'],
        accounts: ['11'],
        categories: ['21'],
        assets: ['31'],
        subjects: ['41'],
        tags: [{ key: 'trip', value: 'lviv' }],
        amountMin: '1000',
        amountMax: '5000',
      }).map((t) => t.replace(/\s/g, ' ')),
    ).toEqual([
      'Пошук: кава',
      'Період: Цей місяць',
      'Тип: Витрата',
      'Тип: Початковий баланс',
      'Рахунок: Mono Black',
      'Категорія: Електроніка',
      'Актив: USD',
      "Об'єкт: Квартира",
      'Тег: trip=lviv',
      'Сума: від 1 000 до 5 000',
    ]);
  });

  it('writes the period presets by their names', () => {
    const period = (p: LedgerFilter['period']) => text({ ...emptyLedgerFilter, period: p });
    expect(period('last-month')).toEqual(['Період: Минулий місяць']);
    expect(period('last-30-days')).toEqual(['Період: 30 днів']);
    expect(period('last-12-months')).toEqual(['Період: 12 місяців']);
    expect(period('last-year')).toEqual(['Період: Минулий рік']);
  });

  it('writes a range, open at either end', () => {
    const range = (from: string | null, to: string | null) =>
      text({ ...emptyLedgerFilter, from, to });
    expect(range('2026-11-01', '2026-11-30')).toEqual(['Період: 01.11.2026 – 30.11.2026']);
    expect(range('2026-01-01', null)).toEqual(['Період: з 01.01.2026']);
    expect(range(null, '2026-11-30')).toEqual(['Період: до 30.11.2026']);
  });

  it('writes the amount from one side', () => {
    const amount = (min: string | null, max: string | null) =>
      text({ ...emptyLedgerFilter, amountMin: min, amountMax: max }).map((t) =>
        t.replace(/\s/g, ' '),
      );
    expect(amount('1000', null)).toEqual(['Сума: від 1 000']);
    expect(amount(null, '5000.5')).toEqual(['Сума: до 5 000,5']);
  });

  it('names a folder in the plural of its dimension', () => {
    expect(text({ ...emptyLedgerFilter, folders: ['51', '52'] })).toEqual([
      'Рахунки: MonoBank',
      'Категорії: Дім',
    ]);
  });

  it('puts a folder after the ids of its dimension', () => {
    expect(text({ ...emptyLedgerFilter, folders: ['51'], accounts: ['11'] })).toEqual([
      'Рахунок: Mono Black',
      'Рахунки: MonoBank',
    ]);
  });

  it('calls an id the wallet does not have unknown', () => {
    expect(text({ ...emptyLedgerFilter, accounts: ['99'], folders: ['98'] })).toEqual([
      'Рахунок: невідомий',
      'Папка: невідома',
    ]);
  });

  it('gives chips ids that name one value', () => {
    expect(
      ledgerActiveFilters(
        {
          ...emptyLedgerFilter,
          accounts: ['11'],
          folders: ['51'],
          tags: [{ key: 'a', value: 'b' }],
        },
        names,
      ).map((c) => c.id),
    ).toEqual(['account:11', 'folder:51', 'tag:a=b']);
  });
});

describe('removing a chip', () => {
  const filter: LedgerFilter = {
    ...emptyLedgerFilter,
    q: 'кава',
    period: null,
    from: '2026-11-01',
    to: '2026-11-30',
    kinds: ['Spending', 'Income'],
    accounts: ['11', '12'],
    folders: ['51'],
    tags: [
      { key: 'trip', value: 'lviv' },
      { key: 'owner', value: null },
    ],
    amountMin: '1',
    amountMax: '2',
  };

  it('removes one value of a repeated dimension', () => {
    expect(withoutValue(filter, 'account:11').accounts).toEqual(['12']);
    expect(withoutValue(filter, 'kind:Income').kinds).toEqual(['Spending']);
    expect(withoutValue(filter, 'folder:51').folders).toEqual([]);
    expect(withoutValue(filter, 'tag:trip=lviv').tags).toEqual([{ key: 'owner', value: null }]);
  });

  it('removes a whole period or amount range', () => {
    expect(withoutValue(filter, 'period')).toMatchObject({ from: null, to: null, period: null });
    expect(withoutValue(filter, 'amount')).toMatchObject({ amountMin: null, amountMax: null });
    expect(withoutValue(filter, 'q').q).toBeNull();
  });

  it('leaves the filter alone for a chip it does not know', () => {
    expect(withoutValue(filter, 'nothing:1')).toBe(filter);
  });
});
