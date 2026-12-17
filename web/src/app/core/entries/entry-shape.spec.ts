import type { AccountId, AssetId, EntryKind, SubjectView } from '../../api/generated';
import { account } from '../../../testing/fake-api';
import { entry } from '../../../testing/fake-entries';
import { subject } from '../../../testing/fake-subjects';
import {
  type AccountIndex,
  type SimpleValues,
  entryAmounts,
  formOf,
  groupByDay,
  isBalanced,
  postingsOf,
  routeOf,
  shapeOf,
  sums,
} from './entry-shape';

const uah = '1' as AssetId;
const usd = '2' as AssetId;
const mono = account('Mono Black');
const bank = account('Bank UAH');
const bankUsd = account('Bank USD');
const groceries = account('Продукти', 'Expense');
const fees = account('Комісії', 'Expense');
const salary = account('Зарплата', 'Income');
const conversion = account('Conversion', 'Equity', { role: 'Conversion' });
const unsorted = account('Unsorted', 'Expense', { role: 'Unsorted' });
const index: AccountIndex = new Map(
  [mono, bank, bankUsd, groceries, fees, salary, conversion, unsorted].map((a) => [a.id, a]),
);

const of = (kind: EntryKind | null, postings: Parameters<typeof entry>[0]) =>
  entry(postings, { kind });

describe('formOf', () => {
  it('recognises the postings of each simple form', () => {
    expect(
      formOf(
        of('Spending', [
          [mono, uah, '-810.74'],
          [groceries, uah, '810.74'],
        ]),
        index,
      ),
    ).toEqual({
      kind: 'Spending',
      account: mono.id,
      category: groceries.id,
      asset: uah,
      amount: '810.74',
      subject: null,
    });
    expect(
      formOf(
        of('Income', [
          [salary, uah, '-62400'],
          [bank, uah, '62400'],
        ]),
        index,
      ),
    ).toMatchObject({ kind: 'Income', account: bank.id, category: salary.id, amount: '62400' });
    expect(
      formOf(
        of('Transfer', [
          [mono, uah, '-5100'],
          [bank, uah, '5000'],
          [fees, uah, '100'],
        ]),
        index,
      ),
    ).toEqual({
      kind: 'Transfer',
      from: mono.id,
      to: bank.id,
      asset: uah,
      amount: '5000',
      fee: { category: fees.id, amount: '100' },
      subject: null,
    });
    expect(
      formOf(
        of('Exchange', [
          [bank, uah, '-91900'],
          [conversion, uah, '91800'],
          [conversion, usd, '-2000'],
          [bankUsd, usd, '2000'],
          [fees, uah, '100'],
        ]),
        index,
      ),
    ).toEqual({
      kind: 'Exchange',
      from: { account: bank.id, asset: uah, amount: '91800' },
      to: { account: bankUsd.id, asset: usd, amount: '2000' },
      fee: { category: fees.id, amount: '100' },
      subject: null,
    });
  });

  it('is null when the kind has no form or the postings do not have its shape', () => {
    const spending = [
      [mono, uah, '-10'],
      [groceries, uah, '10'],
    ] as const;
    expect(formOf(of(null, spending), index)).toBeNull();
    expect(formOf(of('Other', spending), index)).toBeNull();
    expect(formOf(of('Income', spending), index)).toBeNull();
    expect(
      formOf(
        of('Spending', [
          [mono, uah, '-10'],
          [groceries, uah, '9'],
        ]),
        index,
      ),
    ).toBeNull();
    expect(
      formOf(
        of('Spending', [
          [mono, uah, '-10'],
          [groceries, uah, '5'],
          [groceries, uah, '5'],
        ]),
        index,
      ),
    ).toBeNull();
    expect(
      formOf(
        of('Exchange', [
          [bank, uah, '-100'],
          [conversion, uah, '100'],
          [conversion, uah, '-100'],
          [bank, uah, '100'],
        ]),
        index,
      ),
    ).toBeNull();
  });

  it('is null when a posting has tags, so editing on the advanced form keeps them', () => {
    const plain = entry(
      [
        [mono, uah, '-10'],
        [groceries, uah, '10'],
      ],
      { kind: 'Spending' },
    );
    expect(formOf(plain, index)).not.toBeNull();
    const tagged = {
      ...plain,
      postings: plain.postings.map((p, i) =>
        i === 1 ? { ...p, tags: [{ key: 'trip', value: 'oslo' }] } : p,
      ),
    };
    expect(formOf(tagged, index)).toBeNull();
  });

  it('reads back the postings it derives (a form is what its postings say)', () => {
    const forms: SimpleValues[] = [
      { kind: 'Spending', account: mono.id, category: groceries.id, asset: uah, amount: '1.5' },
      { kind: 'Income', account: mono.id, category: salary.id, asset: uah, amount: '1.5' },
      { kind: 'Transfer', from: mono.id, to: bank.id, asset: uah, amount: '7', fee: null },
      {
        kind: 'Transfer',
        from: mono.id,
        to: bank.id,
        asset: uah,
        amount: '7',
        fee: { category: fees.id, amount: '0.25' },
      },
      {
        kind: 'Exchange',
        from: { account: bank.id, asset: uah, amount: '100' },
        to: { account: bankUsd.id, asset: usd, amount: '2' },
        fee: null,
      },
    ];
    for (const form of forms) {
      const postings = postingsOf(form, conversion.id);
      expect(isBalanced(sums(postings))).toBe(true);
      const e = entry(
        postings.map((p) => [index.get(p.account)!, p.asset, p.amount] as const),
        { kind: form.kind },
      );
      expect(formOf(e, index)).toEqual({ ...form, subject: null });
    }
  });
});

describe('sums', () => {
  it('adds per asset in order of appearance and skips amounts not typed yet', () => {
    const list = sums([
      { asset: uah, amount: '-100' },
      { asset: usd, amount: '2.5' },
      { asset: uah, amount: '90' },
      { asset: usd, amount: null },
      { asset: usd, amount: '-2.5' },
    ]);
    expect(list).toEqual([
      { asset: uah, sum: '-10' },
      { asset: usd, sum: '0' },
    ]);
    expect(isBalanced(list)).toBe(false);
    expect(isBalanced(sums([]))).toBe(true);
  });
});

describe('what a list shows', () => {
  it('shows spending as a neutral amount and income as a positive one', () => {
    expect(
      entryAmounts(
        of('Spending', [
          [mono, uah, '-810.74'],
          [groceries, uah, '810.74'],
        ]),
        index,
      ),
    ).toEqual([{ asset: uah, amount: '-810.74', tone: 'neg' }]);
    expect(
      entryAmounts(
        of('Income', [
          [salary, uah, '-100'],
          [bank, uah, '100'],
        ]),
        index,
      ),
    ).toEqual([{ asset: uah, amount: '100', tone: 'pos' }]);
  });

  it('shows a transfer muted, without its fee, and an exchange as two amounts', () => {
    expect(
      entryAmounts(
        of('Transfer', [
          [mono, uah, '-5100'],
          [bank, uah, '5000'],
          [fees, uah, '100'],
        ]),
        index,
      ),
    ).toEqual([{ asset: uah, amount: '5000', tone: 'muted' }]);
    expect(
      entryAmounts(
        of('Exchange', [
          [bank, uah, '-91900'],
          [conversion, uah, '91800'],
          [conversion, usd, '-2000'],
          [bankUsd, usd, '2000'],
          [fees, uah, '100'],
        ]),
        index,
      ),
    ).toEqual([
      { asset: uah, amount: '-91900', tone: 'neg' },
      { asset: usd, amount: '2000', tone: 'pos' },
    ]);
  });

  it('shows an exchange with the given asset first, whatever the order of the postings', () => {
    expect(
      entryAmounts(
        of('Exchange', [
          [bankUsd, usd, '100'],
          [conversion, usd, '-100'],
          [bank, uah, '-4100'],
          [conversion, uah, '4100'],
        ]),
        index,
      ),
    ).toEqual([
      { asset: uah, amount: '-4100', tone: 'neg' },
      { asset: usd, amount: '100', tone: 'pos' },
    ]);
    expect(
      entryAmounts(
        of('Exchange', [
          [fees, uah, '10'],
          [bankUsd, usd, '100'],
          [conversion, usd, '-100'],
          [bank, uah, '-4110'],
          [conversion, uah, '4100'],
        ]),
        index,
      ),
    ).toEqual([
      { asset: uah, amount: '-4110', tone: 'neg' },
      { asset: usd, amount: '100', tone: 'pos' },
    ]);
  });

  it('shows what moved, muted, when a free-form entry changes no balance', () => {
    expect(
      entryAmounts(
        of(null, [
          [mono, uah, '-50'],
          [bank, uah, '50'],
        ]),
        index,
      ),
    ).toEqual([{ asset: uah, amount: '50', tone: 'muted' }]);
  });

  it('reads the route of a simple form as a path and anything else as its accounts', () => {
    expect(
      routeOf(
        of('Spending', [
          [mono, uah, '-1'],
          [groceries, uah, '1'],
        ]),
        index,
      ),
    ).toEqual({ kind: 'path', from: mono.id, to: groceries.id });
    expect(
      routeOf(
        of(null, [
          [mono, uah, '-1'],
          [bank, uah, '1'],
        ]),
        index,
      ),
    ).toEqual({ kind: 'accounts', count: 2, accounts: [mono.id as AccountId, bank.id] });
  });
});

describe('groupByDay', () => {
  it('groups consecutive rows by the day in the given zone', () => {
    const rows = [
      { datetime: '2026-11-26T22:30:00Z', n: 1 },
      { datetime: '2026-11-27T05:00:00Z', n: 2 },
      { datetime: '2026-11-26T21:30:00Z', n: 3 },
      { datetime: '2026-11-25T10:00:00Z', n: 4 },
    ];
    expect(groupByDay(rows, 'Europe/Kyiv').map((g) => [g.day, g.items.map((r) => r.n)])).toEqual([
      ['2026-11-27', [1, 2]],
      ['2026-11-26', [3]],
      ['2026-11-25', [4]],
    ]);
    expect(groupByDay(rows, 'Etc/UTC').map((g) => [g.day, g.items.map((r) => r.n)])).toEqual([
      ['2026-11-26', [1]],
      ['2026-11-27', [2]],
      ['2026-11-26', [3]],
      ['2026-11-25', [4]],
    ]);
  });
});

describe('formOf with subjects', () => {
  const flat = subject('Квартира');
  const car = subject('Авто');
  const sp = (b: SubjectView | undefined) =>
    of('Spending', [
      [mono, uah, '-10'],
      [groceries, uah, '10', b],
    ]);

  it('reads the subject off the category posting of a spending and an income', () => {
    expect(formOf(sp(flat), index)).toMatchObject({ kind: 'Spending', subject: flat.id });
    expect(
      formOf(
        of('Income', [
          [salary, uah, '-10', flat],
          [bank, uah, '10'],
        ]),
        index,
      ),
    ).toMatchObject({ kind: 'Income', subject: flat.id });
  });

  it('is null for a subject on the wrong posting of a spending', () => {
    expect(
      formOf(
        of('Spending', [
          [mono, uah, '-10', flat],
          [groceries, uah, '10'],
        ]),
        index,
      ),
    ).toBeNull();
    expect(
      formOf(
        of('Spending', [
          [mono, uah, '-10', flat],
          [groceries, uah, '10', flat],
        ]),
        index,
      ),
    ).toBeNull();
  });

  it('wants one subject on from, to and the fee of a transfer, or none', () => {
    const transfer = (a?: SubjectView, b?: SubjectView, c?: SubjectView) =>
      of('Transfer', [
        [mono, uah, '-5100', a],
        [bank, uah, '5000', b],
        [fees, uah, '100', c],
      ]);
    expect(formOf(transfer(flat, flat, flat), index)).toMatchObject({ subject: flat.id });
    expect(formOf(transfer(), index)).toMatchObject({ subject: null });
    expect(formOf(transfer(flat, flat), index)).toBeNull();
    expect(formOf(transfer(flat, car, flat), index)).toBeNull();
    expect(formOf(transfer(flat, flat, car), index)).toBeNull();
  });

  it('wants the subject on both accounts and the fee of an exchange, never on a conversion leg', () => {
    const exchange = (conv?: SubjectView) =>
      of('Exchange', [
        [bank, uah, '-91900', flat],
        [conversion, uah, '91800', conv],
        [conversion, usd, '-2000'],
        [bankUsd, usd, '2000', flat],
        [fees, uah, '100', flat],
      ]);
    expect(formOf(exchange(), index)).toMatchObject({ kind: 'Exchange', subject: flat.id });
    expect(formOf(exchange(flat), index)).toBeNull();
  });

  it('puts the subject back on the postings it came from', () => {
    const form = { ...(formOf(sp(flat), index) as SimpleValues) };
    const lines = postingsOf(form, conversion.id);
    expect(lines.map((l) => l.subject)).toEqual([null, flat.id]);
    const exchange: SimpleValues = {
      kind: 'Exchange',
      from: { account: bank.id, asset: uah, amount: '100' },
      to: { account: bankUsd.id, asset: usd, amount: '2' },
      fee: { category: fees.id, amount: '1' },
      subject: car.id,
    };
    expect(postingsOf(exchange, conversion.id).map((l) => l.subject)).toEqual([
      car.id,
      null,
      null,
      car.id,
      car.id,
    ]);
  });
});

describe('the shape ignores the order of the postings', () => {
  type Line = readonly [typeof mono, AssetId, string];
  const permutations = <T>(list: readonly T[]): T[][] =>
    list.length <= 1
      ? [[...list]]
      : list.flatMap((x, i) =>
          permutations([...list.slice(0, i), ...list.slice(i + 1)]).map((rest) => [x, ...rest]),
        );
  const flat = subject('Квартира');

  const exchange: Line[] = [
    [bank, uah, '-4100'],
    [conversion, uah, '4100'],
    [conversion, usd, '-100'],
    [bankUsd, usd, '100'],
  ];
  const exchangeWithFee: Line[] = [
    [bank, uah, '-4110'],
    [conversion, uah, '4100'],
    [conversion, usd, '-100'],
    [bankUsd, usd, '100'],
    [fees, uah, '10'],
  ];
  const transfer: Line[] = [
    [mono, uah, '-5100'],
    [bank, uah, '5000'],
    [fees, uah, '100'],
  ];

  it('gives the same values for the four postings of an exchange in every order', () => {
    const expected = shapeOf(of('Exchange', exchange), index);
    expect(expected).toEqual({
      kind: 'Exchange',
      from: { account: bank.id, asset: uah, amount: '4100' },
      to: { account: bankUsd.id, asset: usd, amount: '100' },
      fee: null,
    });
    for (const order of permutations(exchange))
      expect(shapeOf(of('Exchange', order), index)).toEqual(expected);
  });

  it('gives the same values for an exchange with a fee in every order', () => {
    const expected = shapeOf(of('Exchange', exchangeWithFee), index);
    expect(expected).toMatchObject({ fee: { category: fees.id, amount: '10' } });
    for (const order of permutations(exchangeWithFee))
      expect(shapeOf(of('Exchange', order), index)).toEqual(expected);
  });

  it('reads a spending, an income and a transfer with a fee in any order', () => {
    expect(
      shapeOf(
        of('Spending', [
          [groceries, uah, '10'],
          [mono, uah, '-10'],
        ]),
        index,
      ),
    ).toMatchObject({ kind: 'Spending', account: mono.id, category: groceries.id, amount: '10' });
    expect(
      shapeOf(
        of('Income', [
          [bank, uah, '10'],
          [salary, uah, '-10'],
        ]),
        index,
      ),
    ).toMatchObject({ kind: 'Income', account: bank.id, category: salary.id, amount: '10' });
    const expected = shapeOf(of('Transfer', transfer), index);
    expect(expected).toMatchObject({ from: mono.id, to: bank.id, amount: '5000' });
    for (const order of permutations(transfer))
      expect(shapeOf(of('Transfer', order), index)).toEqual(expected);
  });

  it('is null with a zero fee, a duplicate conversion leg or two candidates for a slot', () => {
    expect(shapeOf(of('Exchange', [...exchange, [groceries, uah, '0']]), index)).toBeNull();
    expect(shapeOf(of('Exchange', [...exchange, [conversion, usd, '-100']]), index)).toBeNull();
    expect(
      shapeOf(
        of('Exchange', [
          [bank, uah, '-4100'],
          [conversion, uah, '2000'],
          [conversion, uah, '2100'],
          [conversion, usd, '-100'],
          [bankUsd, usd, '100'],
        ]),
        index,
      ),
    ).toBeNull();
    expect(
      shapeOf(
        of('Transfer', [
          [mono, uah, '-5000'],
          [bank, uah, '2500'],
          [bank, uah, '2500'],
        ]),
        index,
      ),
    ).toBeNull();
    expect(
      shapeOf(of('Transfer', [...transfer, [fees, uah, '1'], [bank, uah, '-1']]), index),
    ).toBeNull();
  });

  it('is null with a posting of another class', () => {
    expect(shapeOf(of('Exchange', [...exchange, [unsorted, uah, '10']]), index)).toBeNull();
    expect(
      shapeOf(
        of('Spending', [
          [mono, uah, '-10'],
          [unsorted, uah, '10'],
        ]),
        index,
      ),
    ).toBeNull();
  });

  it('is null for a transfer within one account', () => {
    expect(
      shapeOf(
        of('Transfer', [
          [mono, uah, '-10'],
          [mono, uah, '10'],
        ]),
        index,
      ),
    ).toBeNull();
  });

  it('matches an exchange inside one multi-currency account in a mixed order', () => {
    expect(
      shapeOf(
        of('Exchange', [
          [bank, usd, '100'],
          [conversion, usd, '-100'],
          [bank, uah, '-4100'],
          [conversion, uah, '4100'],
        ]),
        index,
      ),
    ).toEqual({
      kind: 'Exchange',
      from: { account: bank.id, asset: uah, amount: '4100' },
      to: { account: bank.id, asset: usd, amount: '100' },
      fee: null,
    });
  });

  it('opens a reordered exchange with one subject on both holdings on the exchange form', () => {
    const reordered = of('Exchange', [
      [bankUsd, usd, '100', flat],
      [conversion, usd, '-100'],
      [bank, uah, '-4100', flat],
      [conversion, uah, '4100'],
    ]);
    expect(formOf(reordered, index)).toMatchObject({
      kind: 'Exchange',
      from: { account: bank.id, amount: '4100' },
      to: { account: bankUsd.id, amount: '100' },
      subject: flat.id,
    });
  });

  it('is null for a reordered exchange with a subject on a conversion leg', () => {
    expect(
      formOf(
        of('Exchange', [
          [conversion, uah, '4100', flat],
          [bankUsd, usd, '100', flat],
          [conversion, usd, '-100'],
          [bank, uah, '-4100', flat],
        ]),
        index,
      ),
    ).toBeNull();
  });
});
