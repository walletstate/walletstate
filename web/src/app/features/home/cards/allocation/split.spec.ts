import type {
  AccountId,
  AccountView,
  Allocation,
  AllocationGrouping,
  AssetId,
  AssetType,
  Valuation,
} from '../../../../api/generated';
import { account, folder, folders } from '../../../../../testing/fake-api';
import { addAmounts, sumAmounts } from '../../../../core/entries/decimal';
import { FolderTree } from '../../../../core/folders/folder-tree';
import { type SplitBooks, type SplitGroup, splitBalance } from './split';
import type { LevelRow } from '../two-levels/levels';

const types: Record<string, AssetType> = {
  UAH: 'Fiat',
  USD: 'Fiat',
  BTC: 'Crypto',
  ETH: 'Crypto',
  SOL: 'Crypto',
  'Fund A': 'Fund',
  'Bond B': 'Bond',
  Flat: 'RealEstate',
};

/** The assets of each account with what they are worth in UAH; null has no price. */
type Held = readonly [AccountView, Record<string, string | null>];

function valuationOf(held: readonly Held[]): Valuation {
  const accounts = held.map(([a, assets]) => ({
    account: a.id,
    total: sumAmounts(Object.values(assets).map((v) => v ?? '0')),
    unconverted: Object.entries(assets)
      .filter(([, v]) => v === null)
      .map(([id]) => ({ asset: id as AssetId, amount: '1' })),
    ownPriced: [],
    assets: Object.entries(assets).map(([id, value]) => ({
      asset: id as AssetId,
      amount: value ?? '1',
      value,
    })),
  }));
  return {
    asset: 'UAH' as AssetId,
    at: '2026-12-01T00:00:00Z',
    total: sumAmounts(accounts.map((a) => a.total)),
    unconverted: accounts.flatMap((a) => a.unconverted),
    ownPriced: [],
    accounts,
  };
}

function split(
  groupBy: AllocationGrouping,
  held: readonly Held[],
  more: Partial<Allocation> = {},
  tree = new FolderTree([]),
) {
  const books: SplitBooks = {
    accounts: held.map(([a]) => a),
    tree,
    assetOf: (id) => ({ type: types[id] ?? 'Other', label: id }),
  };
  const content: Allocation = { accounts: [], folders: [], groupBy, ...more };
  return splitBalance(content, valuationOf(held), books);
}

const rows = (items: readonly LevelRow[]) =>
  items.map((r) => `${r.name ?? `Rest ${r.rest}`} ${r.amount} ${r.share}`);
const tree = (groups: readonly SplitGroup[]) => groups.map((g) => [rows([g])[0], rows(g.parts)]);

const debtBooks = (): Held[] => [
  [account('Mono Black'), { UAH: '30000' }],
  [account('Кредитка', 'Liability'), { UAH: '-5000' }],
  [account('Bank USD'), { USD: '20000' }],
];

describe('splitBalance', () => {
  it('By type', () => {
    const s = split('Types', [
      [account('Cash'), { UAH: '20000', USD: '80000' }],
      [account('Broker'), { 'Fund A': '60000', 'Bond B': '40000' }],
    ]);
    expect(tree(s.groups)).toEqual([
      ['Фіатна валюта 100000 50 %', ['USD 80000 40 %', 'UAH 20000 10 %']],
      ['Фонд 60000 30 %', ['Fund A 60000 30 %']],
      ['Облігація 40000 20 %', ['Bond B 40000 20 %']],
    ]);
    expect(s.total).toBe('200000');
    expect(s.groups.map((g) => g.link)).toEqual([null, null, null]);
  });

  it('By account', () => {
    const s = split('Accounts', [
      [account('Mono Black'), { UAH: '30000' }],
      [account('Брокер'), { UAH: '10000', 'Fund A': '60000' }],
    ]);
    expect(tree(s.groups)).toEqual([
      ['Брокер 70000 70 %', ['Fund A 60000 60 %', 'UAH 10000 10 %']],
      ['Mono Black 30000 30 %', ['UAH 30000 30 %']],
    ]);
    expect(s.groups[0]?.link?.[0]).toBe('/accounts');
    expect(s.groups[0]?.parts[0]?.link).toEqual(['/assets', 'Fund A']);
  });

  it('By account: a retired account with a balance is included and marked', () => {
    const s = split('Accounts', [[account('Old', 'Asset', { isActive: false }), { UAH: '10' }]]);
    expect(s.groups.map((g) => [g.name, g.retired])).toEqual([['Old', true]]);
  });

  const inFolders = () => {
    const banks = folder('Банки');
    const investments = folder('Інвестиції');
    const mono = folder('Monobank', banks);
    const privat = folder('Приват', banks);
    const held: Held[] = [
      [account('Mono Black', 'Asset', { folder: mono.id }), { UAH: '400' }],
      [account('Приват картка', 'Asset', { folder: privat.id }), { UAH: '300' }],
      [account('Брокер', 'Asset', { folder: investments.id }), { 'Fund A': '200' }],
      [account('Готівка'), { UAH: '100' }],
    ];
    const t = new FolderTree(folders(banks, investments, mono, privat));
    return { banks, held, t };
  };

  it('By folder', () => {
    const { held, t } = inFolders();
    const s = split('Folders', held, {}, t);
    expect(tree(s.groups)).toEqual([
      ['Банки 700 70 %', ['UAH 700 70 %']],
      ['Інвестиції 200 20 %', ['Fund A 200 20 %']],
      ['Готівка 100 10 %', ['UAH 100 10 %']],
    ]);
  });

  it('Inside one folder', () => {
    const { banks, held, t } = inFolders();
    const s = split('Folders', held, { folders: [banks.id] }, t);
    expect(s.groups.map((g) => g.name)).toEqual(['Monobank', 'Приват']);
    expect(s.total).toBe('700');
  });

  it('Inside one folder: the choice decides, not what still has a balance', () => {
    const { banks, held, t } = inFolders();
    const emptied = held.map(([a, h]): Held => (a.name === 'Приват картка' ? [a, {}] : [a, h]));
    const s = split('Folders', emptied, { folders: [banks.id] }, t);
    expect(s.groups.map((g) => g.name)).toEqual(['Monobank']);
  });

  it('Inside one folder: an equity account beside, which is never valued, does not widen it', () => {
    const { banks, held, t } = inFolders();
    const own: Held = [account('Капітал', 'Equity', { folder: banks.id }), {}];
    const s = split('Folders', [held[0]!, own], { folders: [banks.id] }, t);
    expect(s.groups.map((g) => g.name)).toEqual(['Mono Black']);
  });

  it('Assets alone', () => {
    const s = split('Assets', [
      [account('Mono Black'), { UAH: '30000' }],
      [account('Готівка'), { UAH: '10000', USD: '60000' }],
    ]);
    expect(rows(s.groups)).toEqual(['USD 60000 60 %', 'UAH 40000 40 %']);
    expect(s.groups.every((g) => g.parts.length === 0)).toBe(true);
  });

  it('Assets alone: the eight largest and the rest, even a single one', () => {
    const held = Object.fromEntries(
      Array.from({ length: 9 }, (_, i) => [`A${i}`, String(900 - i * 100)]),
    );
    const s = split('Assets', [[account('A'), held]]);
    expect(s.groups).toHaveLength(9);
    expect(s.groups[8]?.rest).toBe(1);
  });

  it('Small assets of a group', () => {
    const s = split('Types', [
      [account('A'), { UAH: '90000', BTC: '8000', ETH: '1500', SOL: '500' }],
    ]);
    expect(tree(s.groups)[1]).toEqual([
      'Криптовалюта 10000 10 %',
      ['BTC 8000 8 %', 'Rest 2 2000 2 %'],
    ]);
  });

  it('Small assets of a group: a single leftover is shown itself', () => {
    const s = split('Types', [[account('A'), { UAH: '90000', BTC: '8000', ETH: '500' }]]);
    expect(rows(s.groups[1]!.parts)).toEqual(['BTC 8000 8 %', 'ETH 500 <1 %']);
  });

  it('More than eight groups', () => {
    const s = split(
      'Accounts',
      Array.from({ length: 10 }, (_, i): Held => [
        account(`Рахунок ${i}`),
        { UAH: String(1000 - i * 100) },
      ]),
    );
    expect(s.groups).toHaveLength(9);
    expect(rows([s.groups[8]!])).toEqual(['Rest 2 300 5 %']);
    expect(s.groups[8]?.parts).toEqual([]);
    expect(s.sectors).toBe(s.groups.reduce((sum, g) => addAmounts(sum, g.amount), '0'));
    expect(rows([s.groups[0]!])).toEqual(['Рахунок 0 1000 18 %']);
  });

  it('Debt within a group', () => {
    const s = split('Types', debtBooks());
    expect(tree(s.groups)).toEqual([
      ['Фіатна валюта 45000 100 %', ['UAH 25000 56 %', 'USD 20000 44 %']],
    ]);
    expect(s.below).toEqual([]);
    expect(s.total).toBe('45000');
  });

  it('Debt on its own account', () => {
    const s = split('Accounts', debtBooks());
    expect(s.groups.map((g) => `${g.name} ${g.share}`)).toEqual([
      'Mono Black 60 %',
      'Bank USD 40 %',
    ]);
    expect(s.below.map((b) => [b.group, b.asset, b.amount])).toEqual([
      ['Кредитка', 'UAH', '-5000'],
    ]);
    expect([s.sectors, s.total]).toEqual(['50000', '45000']);
  });

  it('Nothing above zero', () => {
    const card = account('Кредитка', 'Liability');
    const s = split('Accounts', [[card, { UAH: '-5000' }]], {
      accounts: [card.id as AccountId],
    });
    expect(s.groups).toEqual([]);
    expect(s.below.map((b) => b.group)).toEqual(['Кредитка']);
    expect([s.sectors, s.total, s.nothing]).toEqual(['0', '-5000', false]);
  });

  it('keeps an asset without a price out of the sectors and lists it as not counted', () => {
    const s = split('Types', [[account('A'), { UAH: '10', Flat: null }]]);
    expect(rows(s.groups)).toEqual(['Фіатна валюта 10 100 %']);
    expect(s.unpriced).toEqual([{ asset: 'Flat', amount: '1' }]);
  });
});
