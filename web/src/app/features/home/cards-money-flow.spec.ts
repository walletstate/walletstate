import { Router } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, vi } from 'vitest';

import type { AccountView, AssetId, EntryView, PlacementRow } from '../../api/generated';
import { account, accounts, asset, folder, walletAsset } from '../../../testing/fake-api';
import { entry } from '../../../testing/entries-fixture';
import {
  $,
  all,
  books,
  cardOf,
  cleanUp,
  incomeExpenses,
  moneyFlow,
  openWith,
  savedFilter,
  settle,
  wordsOf,
} from '../../../testing/home-fixture';

type Books = ReturnType<typeof books>;

const entryOf = (
  b: Books,
  category: AccountView,
  amount: string,
  day: string,
  kind: 'Spending' | 'Income',
  assetId: AssetId = b.uah.id,
): EntryView => {
  const money = assetId === b.uah.id ? b.monoBlack : b.bankUsd;
  const signed = kind === 'Spending' ? amount : `-${amount}`;
  const back = signed.startsWith('-') ? signed.slice(1) : `-${signed}`;
  return entry(
    [
      [money, assetId, back],
      [category, assetId, signed],
    ],
    { kind, datetime: `${day}T10:00:00Z` },
  );
};

const spend = (b: Books, category: AccountView, amount: string, assetId?: AssetId) =>
  entryOf(b, category, amount, '2026-12-05', 'Spending', assetId);
const earn = (b: Books, category: AccountView, amount: string) =>
  entryOf(b, category, amount, '2026-12-04', 'Income');

const click = async (el: HTMLElement): Promise<void> => {
  el.click();
  await settle();
};
const button = (label: string) =>
  all<HTMLButtonElement>('button').find((b) => b.textContent?.trim() === label)!;
const menu = async (trigger: string, item: string) => {
  await click($<HTMLButtonElement>(`button[aria-label="${trigger}"]`));
  await click(
    all<HTMLButtonElement>('.menu .menu-item').find((b) => b.textContent?.trim() === item)!,
  );
};
const edit = () => menu('Дії з дашбордом «Огляд»', 'Редагувати');
const setUp = (title: string) => menu(`Дії з карткою «${title}»`, 'Налаштувати');
const pickType = (name: string) =>
  click(all<HTMLButtonElement>('.dash-type').find((t) => t.textContent?.trim().startsWith(name))!);

async function choose(select: HTMLSelectElement, label: string): Promise<void> {
  const option = Array.from(select.options).find((o) => o.textContent?.trim().startsWith(label))!;
  select.value = option.value;
  select.dispatchEvent(new Event('input'));
  select.dispatchEvent(new Event('change'));
  await settle();
}

const words = (title: string) => wordsOf(title).replace(/\s+/g, ' ');
const plain = (el: Element) => el.textContent!.replace(/\s+/g, ' ').trim();
const side = (title: string, css: 'is-in' | 'is-out') =>
  Array.from(cardOf(title).querySelectorAll(`.flow-side.${css} .flow-row`)).map(
    (row) =>
      `${plain(row.querySelector('.flow-name')!)} ${plain(row.querySelector('.amount')!)} ${plain(row.querySelector('.dash-share')!)}`,
  );
const kinds = (title: string) =>
  Array.from(cardOf(title).querySelectorAll('.flow-kind')).map(plain);
const sums = (title: string) =>
  Array.from(cardOf(title).querySelectorAll('.flow-sums > div')).map(plain);
const link = (title: string, name: string) =>
  Array.from(cardOf(title).querySelectorAll<HTMLAnchorElement>('a.flow-name')).find(
    (a) => plain(a) === name,
  )!;
const query = (a: HTMLAnchorElement) => new URLSearchParams(a.getAttribute('href')!.split('?')[1]);

const bought = (placed: AssetId, uah: AssetId, amount: string): PlacementRow => ({
  kind: 'Asset',
  placed,
  asset: uah,
  amount,
});

function world() {
  const b = books();
  const bonds = folder('Облігації', null, { kind: 'Assets' });
  const bond = asset('BONDA', 'Bond A', 'Bond');
  const bond2 = asset('BONDB', 'Bond B', 'Bond');
  const fund = asset('FUNDA', 'Fund A', 'Fund');
  const savings = account('Скарбничка', 'Asset', { supportedAssets: [b.uah.id] });
  const cafe = account('Кафе', 'Expense', { folder: b.food.id });
  b.state.folders = [...b.state.folders, bonds];
  b.state.assets = [...b.state.assets, bond, bond2, fund];
  b.state.walletAssets = [
    ...b.state.walletAssets,
    walletAsset(bond, { folder: bonds.id, idx: 0 }),
    walletAsset(bond2, { folder: bonds.id, idx: 1 }),
    walletAsset(fund, { idx: 2 }),
  ];
  b.state.accounts = [...b.state.accounts, ...accounts(savings, cafe)];
  return { ...b, bonds, bond, bond2, fund, savings, cafe };
}

const title = { title: 'Рух' };

describe('«Рух коштів»', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-13T10:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    cleanUp();
  });

  it('Marking a row', async () => {
    const b = world();
    b.state.entries.push(earn(b, b.salary, '30000'), spend(b, b.groceries, '8000'));
    await openWith(b, [moneyFlow({}, title)]);
    const marked = () => ({
      rows: all('.flow-row.is-marked').map((r) => plain(r.querySelector('.flow-name')!)),
      nodes: all('.flow-drawing.is-beside .flow-node.is-marked').map((n) =>
        n.classList.contains('is-out') ? 'out' : 'in',
      ),
      bands: all('.flow-drawing.is-beside .flow-band.is-marked').length,
    });
    expect(marked()).toEqual({ rows: [], nodes: [], bands: 0 });
    link('Рух', 'Їжа').focus();
    await settle();
    expect(marked()).toEqual({ rows: ['Їжа'], nodes: ['out'], bands: 1 });
    expect($('.flow').classList.contains('is-marked')).toBe(true);
    expect(plain($('.flow-drawing.is-beside .flow-share'))).toBe('27 %');
    link('Рух', 'Їжа').blur();
    await settle();
    expect(marked()).toEqual({ rows: [], nodes: [], bands: 0 });
  });

  it('From a row to the entries', async () => {
    const b = world();
    b.state.entries.push(entryOf(b, b.groceries, '100', '2026-11-05', 'Spending'));
    b.state.entries.push(entryOf(b, b.cafe, '50', '2026-11-06', 'Spending'));
    b.state.placements = () => [
      bought(b.bond.id, b.uah.id, '600'),
      bought(b.bond2.id, b.uah.id, '700'),
      { kind: 'Deposit', deposit: b.savings.id, asset: b.uah.id, amount: '400' },
    ];
    await openWith(b, [
      moneyFlow(
        { filter: savedFilter({ period: 'last-month', account: [b.monoBlack.id] }) },
        title,
      ),
    ]);
    const food = query(link('Рух', 'Їжа'));
    expect(food.getAll('category').sort()).toEqual([b.groceries.id, b.cafe.id].sort());
    expect([food.get('period'), food.getAll('account')]).toEqual(['last-month', [b.monoBlack.id]]);
    const bonds = query(link('Рух', 'Облігації'));
    expect(bonds.getAll('asset')).toEqual([b.bond.id, b.bond2.id]);
    expect([bonds.get('period'), bonds.getAll('account')]).toEqual([
      'last-month',
      [b.monoBlack.id],
    ]);
    const deposit = query(link('Рух', 'Скарбничка'));
    expect(deposit.getAll('account')).toEqual([b.savings.id]);
    expect(deposit.get('period')).toBe('last-month');
    await click(link('Рух', 'Їжа'));
    expect(TestBed.inject(Router).url).toContain('/entries?');
  });

  it('leaves the limits of the amount out of the link of an asset only', async () => {
    const b = world();
    b.state.placements = () => [
      bought(b.fund.id, b.uah.id, '5000'),
      { kind: 'Deposit', deposit: b.savings.id, asset: b.uah.id, amount: '4000' },
    ];
    await openWith(b, [moneyFlow({ filter: savedFilter({ amountMin: '1000' }) }, title)]);
    expect(query(link('Рух', 'Fund A')).get('amountMin')).toBeNull();
    expect(query(link('Рух', 'Скарбничка')).get('amountMin')).toBe('1000');
  });

  it('opens from a band what its row does, and marks one that opens nothing', async () => {
    const b = world();
    b.state.entries.push(earn(b, b.salary, '30000'), spend(b, b.groceries, '8000'));
    await openWith(b, [moneyFlow({}, title)]);
    const bands = () =>
      Array.from(document.querySelectorAll<SVGElement>('.flow-drawing.is-beside .flow-band'));
    const difference = bands().find((p) => !p.classList.contains('is-link'))!;
    difference.dispatchEvent(new MouseEvent('click'));
    await settle();
    expect(plain($('.flow-row.is-marked'))).toContain('Залишилось');
    bands()
      .find((p) => p.classList.contains('is-flow-expenses'))!
      .dispatchEvent(new MouseEvent('click'));
    await settle();
    expect(TestBed.inject(Router).url).toContain(`category=${b.groceries.id}`);
  });

  it('Transfers and exchanges of money', async () => {
    const b = world();
    b.state.entries.push(earn(b, b.salary, '30000'), spend(b, b.commission, '10'));
    b.state.entries.push(
      entry(
        [
          [b.monoBlack, b.uah.id, '-5000'],
          [b.bankUah, b.uah.id, '5000'],
        ],
        { kind: 'Transfer', datetime: '2026-12-06T10:00:00Z' },
      ),
    );
    b.state.entries.push(
      entry(
        [
          [b.monoBlack, b.uah.id, '-4000'],
          [b.bankUsd, b.usd.id, '100'],
        ],
        { kind: 'Exchange', datetime: '2026-12-07T10:00:00Z' },
      ),
    );
    b.state.placements = () => [bought(b.fund.id, b.uah.id, '20000')];
    await openWith(b, [moneyFlow({ groupBy: 'Categories' }, title)]);
    expect(side('Рух', 'is-out')).toEqual([
      'Комісії 10,00 ₴ <1 %',
      'Fund A 20 000,00 ₴ 67 %',
      'Залишилось 9 990,00 ₴ 33 %',
    ]);
    expect(side('Рух', 'is-in')).toEqual(['Зарплата 30 000,00 ₴ 100 %']);
    expect(words('Рух')).toContain('Залишилось — гроші, що лишились на рахунках, крім депозитів.');
  });

  it('Narrowed flow', async () => {
    const b = world();
    const ofFlat = (category: AccountView, amount: string) =>
      entry(
        [
          [b.monoBlack, b.uah.id, amount.startsWith('-') ? amount.slice(1) : `-${amount}`],
          [category, b.uah.id, amount, b.flat],
        ],
        { datetime: '2026-12-05T10:00:00Z' },
      );
    b.state.entries.push(ofFlat(b.salary, '-15000'), ofFlat(b.groceries, '4000'));
    await openWith(b, [moneyFlow({ filter: savedFilter({ subject: [b.flat.id] }) }, title)]);
    expect(side('Рух', 'is-out').at(-1)).toBe('Різниця 11 000,00 ₴ 73 %');
    expect(sums('Рух').at(-1)).toBe('Різниця11 000,00 ₴');
    expect(words('Рух')).toContain('лише за цим фільтром');
  });

  it('Flow without a price', async () => {
    const b = world();
    b.state.entries.push(spend(b, b.groceries, '3000'), spend(b, b.groceries, '2', b.usd.id));
    await openWith(b, [moneyFlow({}, title)]);
    expect(sums('Рух')).toEqual(['Доходи0,00 ₴', 'Витрати3 000,00 ₴', 'Із залишків3 000,00 ₴']);
    expect(words('Рух')).toContain('Не враховано витрати: 2,00 $');
    expect(words('Рух')).toContain('вказати ціну');
  });

  it('Nothing to draw', async () => {
    const b = world();
    await openWith(b, [moneyFlow({}, title)]);
    expect(words('Рух')).toContain(
      'За цей період немає доходів, витрат, купівель активів чи руху на депозитах.',
    );
    expect(cardOf('Рух').querySelectorAll('.flow, .flow-sums')).toHaveLength(0);
  });

  it('One of the reads fails', async () => {
    const b = world();
    b.state.entries.push(spend(b, b.groceries, '3000'));
    b.state.failing = ['GET /api/analytics/placements'];
    await openWith(b, [moneyFlow({}, title)]);
    expect(words('Рух')).toContain('Спробувати ще раз');
    expect(cardOf('Рух').querySelectorAll('.flow')).toHaveLength(0);
    b.state.failing = [];
    await click(button('Спробувати ще раз'));
    expect(cardOf('Рух').querySelectorAll('.flow')).toHaveLength(1);
  });

  it('Flow without a currency', async () => {
    const b = world();
    b.state.displayAsset = null;
    await openWith(b, [moneyFlow({}, title)]);
    expect(words('Рух')).toContain('Виберіть валюту, і суми складуться разом.');
    expect(button('Вибрати валюту')).toBeDefined();
    expect(b.state.placementQueries ?? []).toEqual([]);
  });

  it('has no links in a preview, and marks a retired category', async () => {
    const b = world();
    const old = account('Старе', 'Expense', { isActive: false });
    b.state.accounts = [...b.state.accounts, ...accounts(old)];
    b.state.entries.push(spend(b, old, '100'));
    await openWith(b, [moneyFlow({}, title)]);
    expect(plain($('a.flow-name'))).toMatch(/^Старе\s*архів$/);
    await edit();
    await setUp('Рух');
    expect(all('.dash-preview .flow-row')).not.toHaveLength(0);
    expect(all('.dash-preview .flow a, .dash-preview .dash-sub a')).toHaveLength(0);
  });

  it('The same figures as the card beside it', async () => {
    const b = world();
    b.state.entries.push(
      earn(b, b.salary, '20000'),
      spend(b, b.groceries, '3000'),
      entryOf(b, b.cafe, '-500', '2026-12-07', 'Spending'),
    );
    b.state.placements = () => [
      bought(b.bond.id, b.uah.id, '600'),
      bought(b.fund.id, b.uah.id, '-1000'),
      { kind: 'SeveralAssets', asset: b.uah.id, amount: '300' },
    ];
    await openWith(b, [
      incomeExpenses({ currency: b.uah.id, compare: 'None' }, { title: 'Витрати й доходи' }),
      moneyFlow({ currency: b.uah.id }, title),
    ]);
    const beside = words('Витрати й доходи');
    expect(beside).toContain('20 000,00 ₴');
    expect(beside).toContain('2 500,00 ₴');
    expect(sums('Рух').slice(0, 2)).toEqual(['Доходи20 000,00 ₴', 'Витрати2 500,00 ₴']);
    expect(side('Рух', 'is-in')).toEqual(['Зарплата 20 000,00 ₴ 95 %', 'Fund A 1 000,00 ₴ 5 %']);
    expect(side('Рух', 'is-out')).toEqual([
      'Їжа 2 500,00 ₴ 12 %',
      'Облігації 600,00 ₴ 3 %',
      'Кілька активів 300,00 ₴ 1 %',
      'Залишилось 17 600,00 ₴ 84 %',
    ]);
    expect(kinds('Рух')).toEqual(['Доходи', 'З продажу активів', 'Витрачено', 'Інвестовано']);
    expect(b.state.placementQueries).toEqual([expect.stringContaining(`in=${b.uah.id}`)]);
  });

  it('Adding a flow', async () => {
    const b = world();
    b.state.entries.push(spend(b, b.groceries, '100'));
    await openWith(b, []);
    await edit();
    await click(button('Додати картку'));
    await pickType('Рух коштів');
    expect($<HTMLSelectElement>('#card-flow-group').value).toBe('Folders');
    expect($<HTMLSelectElement>('#card-limit').value).toBe('5');
    expect($<HTMLSelectElement>('#card-limit').options).toHaveLength(8);
    expect($<HTMLSelectElement>('#card-currency').selectedOptions[0]?.textContent).toContain('UAH');
    expect($<HTMLSelectElement>('#card-width').value).toBe('8');
    expect($<HTMLSelectElement>('#card-height').value).toBe('6');
    expect($('.dash-editor-form').textContent).toContain('Депозит — це рахунок з умовами депозиту');
    await choose($<HTMLSelectElement>('#card-flow-group'), 'Без папок');
    await click(button('Готово'));
    await click(button('Зберегти'));
    const card = b.state.dashboards![0]!.cards[0]!;
    expect(card).toMatchObject({
      width: 8,
      height: 6,
      content: {
        type: 'MoneyFlow',
        groupBy: 'Categories',
        limit: 5,
        filter: { period: 'this-month' },
      },
    });
    expect(card.content).not.toHaveProperty('currency');
    expect(card.content).not.toHaveProperty('ownPeriod');
    expect(all('.flow-row').map((r) => plain(r.querySelector('.flow-name')!))).toContain(
      'Продукти',
    );
  });

  it('From top categories to a flow', async () => {
    const b = world();
    await openWith(b, [
      {
        title: 'Топ',
        width: 6,
        height: 5,
        content: {
          type: 'TopCategories',
          filter: savedFilter({ period: 'last-month' }),
          side: 'Expenses',
          groupBy: 'FoldersAndCategories',
          view: 'Pie',
          limit: 4,
          currency: b.usd.id,
        },
      },
    ]);
    await edit();
    await setUp('Топ');
    await pickType('Рух коштів');
    await click(button('Готово'));
    await click(button('Зберегти'));
    const content = b.state.dashboards![0]!.cards[0]!.content;
    expect(content).toMatchObject({
      type: 'MoneyFlow',
      filter: { period: 'last-month' },
      currency: b.usd.id,
      groupBy: 'Folders',
      limit: 4,
    });
    expect(content).not.toHaveProperty('view');
  });

  it('takes at most 8 rows when a flow becomes a ring', async () => {
    const b = world();
    await openWith(b, [moneyFlow({ limit: 10, groupBy: 'Categories' }, title)]);
    await edit();
    await setUp('Рух');
    await pickType('Топ категорій');
    expect($<HTMLSelectElement>('#card-limit').value).toBe('10');
    expect($<HTMLSelectElement>('#card-top-group').value).toBe('Categories');
    await click(
      all<HTMLButtonElement>('.segmented button').find(
        (s) => s.textContent?.trim() === 'Кругова діаграма',
      )!,
    );
    expect($<HTMLSelectElement>('#card-limit').value).toBe('8');
  });

  it('Flow of one side', async () => {
    const b = world();
    await openWith(b, [moneyFlow({}, title)]);
    await edit();
    await setUp('Рух');
    const note = () => all('.dash-editor-form [role="status"] p').map(plain);
    expect(note()).toEqual([]);
    await click(
      all<HTMLButtonElement>('.filter-section-head').find((h) =>
        h.textContent?.trim().startsWith('Категорії'),
      )!,
    );
    const check = (name: string) =>
      click(
        all<HTMLElement>('.filter-section .check-row')
          .find((r) => r.textContent?.trim() === name)!
          .querySelector('input')!,
      );
    await check('Продукти');
    expect(note()).toEqual(['Через вибрані категорії доходи, активи й депозити не враховано.']);
    await check('Зарплата');
    expect(note()).toEqual(['Через вибрані категорії активи й депозити не враховано.']);
    await check('Продукти');
    expect(note()).toEqual(['Через вибрані категорії витрати, активи й депозити не враховано.']);
  });

  it('Flow follows the dashboard', async () => {
    const b = world();
    b.state.rates = { [b.uah.id]: '0.025' };
    b.state.entries.push(entryOf(b, b.groceries, '4000', '2025-06-05', 'Spending'));
    await openWith(b, [moneyFlow({}, title)], `/home?period=last-year&in=${b.usd.id}`);
    const head = plain(cardOf('Рух').querySelector('.dash-period')!);
    expect(head).toContain('Минулий рік');
    expect(sums('Рух')[1]).toBe('Витрати100,00 $');
    const asked = new URLSearchParams(b.state.placementQueries!.at(-1));
    expect([asked.get('period'), asked.get('in')]).toEqual(['last-year', b.usd.id]);
  });
});
