import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { afterEach, beforeEach, vi } from 'vitest';

import type { AccountView, AssetId, EntryView, FolderView } from '../../api/generated';
import { account, accounts, folder, folders } from '../../../testing/fake-api';
import { entry } from '../../../testing/entries-fixture';
import {
  all,
  books,
  cleanUp,
  openWith,
  savedFilter,
  settle,
  topCategories,
  wordsOf,
} from '../../../testing/home-fixture';

type Books = ReturnType<typeof books>;

const plain = (el: Element) => el.textContent!.replace(/\s+/g, ' ').trim();
const middles = () => all('.ring-middle').map(plain);
const totals = () => all('.dash-asset').map(plain);
const notes = () => all('.dash-note').map(plain);
/** The legend: a group as its row, the parts under it indented. */
const legend = () =>
  all('.alloc-row').map((r) => (r.classList.contains('is-part') ? '- ' : '') + plain(r));
const link = (name: string) =>
  all<HTMLAnchorElement>('.dash-alloc a').find((a) => a.textContent?.trim() === name)!;

describe('«Топ категорій» on two rings', () => {
  let b: Books;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-13T10:00:00Z'));
    b = books();
  });
  afterEach(() => {
    vi.useRealTimers();
    cleanUp();
  });

  function addFolder(name: string, parent: FolderView | null = null, kind = b.food.kind) {
    const added = folder(name, parent, { kind });
    b.state.folders = folders(...b.state.folders, added);
    return added;
  }

  function category(name: string, into: FolderView | null = null, more: Partial<AccountView> = {}) {
    const added = account(name, 'Expense', { ...(into ? { folder: into.id } : {}), ...more });
    b.state.accounts = [...b.state.accounts, ...accounts(added)];
    return added;
  }

  function spend(to: AccountView, amount: string, asset: AssetId = b.uah.id): void {
    const back = amount.startsWith('-');
    const other = back ? amount.slice(1) : `-${amount}`;
    const spending: EntryView = entry(
      [
        [asset === b.uah.id ? b.monoBlack : b.bankUsd, asset, other],
        [to, asset, amount],
      ],
      { kind: 'Spending', datetime: '2026-12-05T10:00:00Z' },
    );
    b.state.entries.push(spending);
  }

  const open = (more: Parameters<typeof topCategories>[0] = {}) =>
    openWith(b, [
      topCategories({ view: 'Pie', groupBy: 'FoldersAndCategories', ...more }, { title: 'Топ' }),
    ]);

  /** «Їжа» 6 000 (Продукти 5 000, Кафе 1 000), «Дім» 3 000 (Оренда) and Таксі 1 000 outside folders. */
  function month() {
    const cafe = category('Кафе', b.food);
    const rent = category('Оренда', addFolder('Дім'));
    const taxi = category('Таксі');
    spend(b.groceries, '5000');
    spend(cafe, '1000');
    spend(rent, '3000');
    spend(taxi, '1000');
    return { cafe, rent, taxi };
  }

  it('Folders and their categories', async () => {
    month();
    await open();
    expect(totals()).toEqual(['Витрати10 000,00 ₴']);
    expect(middles()).toEqual(['10 тис. ₴Витрати']);
    expect(legend()).toEqual([
      'Їжа 6 000,00 ₴60 %',
      '- Продукти 5 000,00 ₴50 %',
      '- Кафе 1 000,00 ₴10 %',
      'Дім Оренда 3 000,00 ₴30 %',
      'Таксі 1 000,00 ₴10 %',
    ]);
    expect(all('.ring-slice')).toHaveLength(3 + 4);
    expect(all('.dash-alloc ws-icon')).toHaveLength(2);
    expect(all('.dash-top')).toHaveLength(0);
  });

  it('Sub-folders: their categories belong to the top-level folder', async () => {
    const car = addFolder('Машина');
    const service = addFolder('Сервіс', car);
    spend(category('Пальне', car), '600');
    spend(category('Шини', service), '400');
    await open();
    expect(legend()).toEqual([
      'Машина 1 000,00 ₴100 %',
      '- Пальне 600,00 ₴60 %',
      '- Шини 400,00 ₴40 %',
    ]);
    expect(wordsOf('Топ')).not.toContain('Сервіс');
  });

  it('Small categories of a folder', async () => {
    spend(category('Оренда', addFolder('Дім')), '9000');
    spend(b.groceries, '800');
    spend(category('Кафе', b.food), '150');
    spend(category('Доставка', b.food), '50');
    await open();
    expect(legend().slice(1)).toEqual([
      'Їжа 1 000,00 ₴10 %',
      '- Продукти 800,00 ₴8 %',
      '- Решта: 2 категорії200,00 ₴2 %',
    ]);
  });

  it('More folders than the limit: all shares are of every folder together', async () => {
    for (let i = 1; i <= 10; i++) {
      const into = addFolder(`Папка ${i}`);
      spend(category(`Перша ${i}`, into), String(1100 - 100 * i));
      spend(category(`Друга ${i}`, into), String(1100 - 100 * i));
    }
    await open({ limit: 8 });
    const groups = legend().filter((r) => !r.startsWith('- '));
    expect(groups).toHaveLength(9);
    expect(groups[0]).toBe('Папка 1 2 000,00 ₴18 %');
    expect(groups[8]).toBe('Решта: 2 позиції600,00 ₴5 %');
    expect(all('.ring-slice.is-part-rest')).toHaveLength(2);
    expect(all('.ring-slice.is-part-rest.is-link')).toHaveLength(0);
  });

  it('Refund in a folder: named with its folder and the sum of the sectors', async () => {
    const things = addFolder('Речі');
    spend(category('Техніка', things), '2000');
    spend(category('Одяг', things), '-500');
    spend(b.groceries, '2000');
    await open();
    expect(totals()).toEqual(['Витрати3 500,00 ₴']);
    expect(legend().sort()).toEqual(['Їжа Продукти 2 000,00 ₴50 %', 'Речі Техніка 2 000,00 ₴50 %']);
    expect(notes()).toEqual([
      'Без частки, бо повернень більше, ніж витрат: Речі · Одяг −500,00 ₴',
      'Сектори разом — 4 000,00 ₴',
    ]);
  });

  it('Only refunds in the rings: no ring, the total and the name', async () => {
    spend(category('Одяг'), '-500');
    await open();
    expect(all('.ring')).toHaveLength(0);
    expect(totals()).toEqual(['Витрати−500,00 ₴']);
    expect(notes()).toEqual(['Без частки, бо повернень більше, ніж витрат: Одяг −500,00 ₴']);
  });

  it('The same total as by folders', async () => {
    month();
    spend(category('Одяг', addFolder('Речі')), '-500');
    await openWith(b, [
      topCategories({ groupBy: 'Folders' }, { title: 'Папки' }),
      topCategories({ view: 'Pie', groupBy: 'FoldersAndCategories' }, { title: 'Кільця' }),
    ]);
    expect(totals()).toEqual(['Витрати9 500,00 ₴', 'Витрати9 500,00 ₴']);
  });

  it('Two assets in rings: each has its own total and shares', async () => {
    month();
    spend(b.groceries, '120', b.usd.id);
    await open();
    expect(totals()).toEqual(['Витрати · UAH10 000,00 ₴', 'Витрати · USD120,00 $']);
    expect(middles()).toEqual(['10 тис. ₴Витрати', '120 $Витрати']);
    expect(legend().at(-1)).toBe('Їжа Продукти 120,00 $100 %');
  });

  it('Income on two levels', async () => {
    const invest = folder('Інвестиції', null, { kind: 'Income' });
    b.state.folders = folders(...b.state.folders, invest);
    const names = ['Купони', 'Дивіденди'];
    const [coupons, dividends] = names.map((n) => account(n, 'Income', { folder: invest.id }));
    b.state.accounts = [...b.state.accounts, ...accounts(coupons!, dividends!)];
    for (const [from, amount] of [
      [coupons!, '600'],
      [dividends!, '400'],
    ] as const)
      b.state.entries.push(
        entry(
          [
            [b.monoBlack, b.uah.id, amount],
            [from, b.uah.id, `-${amount}`],
          ],
          { kind: 'Income', datetime: '2026-12-05T10:00:00Z' },
        ),
      );
    await open({ side: 'Income' });
    expect(legend()).toEqual([
      'Інвестиції 1 000,00 ₴100 %',
      '- Купони 600,00 ₴60 %',
      '- Дивіденди 400,00 ₴40 %',
    ]);
    expect(middles()).toEqual(['1 тис. ₴Доходи']);
  });

  it('What has no price: neither a sector nor in the total, and the links keep the assets of the filter', async () => {
    const { cafe } = month();
    spend(cafe, '50', b.usd.id);
    const assets = [b.uah.id, b.usd.id];
    await open({
      currency: b.uah.id,
      filter: savedFilter({ period: 'this-month', asset: assets }),
    });
    expect(totals()).toEqual(['Витрати10 000,00 ₴']);
    expect(legend()[2]).toBe('- Кафе 1 000,00 ₴10 %');
    expect(wordsOf('Топ')).toContain('Не враховано');
    expect(wordsOf('Топ')).toContain('50,00 $');
    const query = new URL(link('Кафе').href).searchParams;
    expect(query.getAll('asset').sort()).toEqual([...assets].sort());
  });

  it('a folder of over 50 categories has no link, its categories do', async () => {
    for (let i = 0; i < 51; i++) spend(category(`Стаття ${i}`, b.food), i === 0 ? '500' : '10');
    await open();
    expect(legend()).toEqual([
      'Їжа 1 000,00 ₴100 %',
      '- Стаття 0 500,00 ₴50 %',
      '- Решта: 50 категорій500,00 ₴50 %',
    ]);
    expect(all('.dash-alloc a').map(plain)).toEqual(['Стаття 0']);
    expect(all('.ring-slice').map((s) => s.classList.contains('is-link'))).toEqual([
      false,
      true,
      false,
    ]);
  });

  it('a retired category is marked', async () => {
    spend(b.groceries, '600');
    spend(category('Кафе', b.food, { isActive: false }), '400');
    await open();
    expect(legend()[2]).toBe('- Кафе архів400,00 ₴40 %');
  });

  it('Marking a folder by focus marks its sectors, and a category only its own', async () => {
    month();
    await open();
    link('Їжа').focus();
    await settle();
    expect(middles()).toEqual(['60 %Їжа']);
    expect(all('.ring-slice.is-marked')).toHaveLength(3);
    link('Кафе').focus();
    await settle();
    expect(middles()).toEqual(['10 %Кафе']);
    expect(all('.ring-slice.is-marked')).toHaveLength(2);
    link('Кафе').blur();
    await settle();
    expect(middles()).toEqual(['10 тис. ₴Витрати']);
  });

  it('Marking a category by pointing at its sector marks its row', async () => {
    month();
    await open();
    all('.ring-slice')[2]!.dispatchEvent(new Event('pointerenter'));
    await settle();
    expect(middles()).toEqual(['10 %Кафе']);
    expect(all('.alloc-row.is-marked').map(plain)).toEqual([
      'Їжа 6 000,00 ₴60 %',
      'Кафе 1 000,00 ₴10 %',
    ]);
  });

  it('From the legend of the rings: a folder opens the entries of its categories, a category its own', async () => {
    const { cafe, taxi } = month();
    await open({ filter: savedFilter({ period: 'this-month', account: [b.monoBlack.id] }) });
    const query = (name: string) => new URL(link(name).href).searchParams;
    expect(query('Їжа').getAll('category').sort()).toEqual([b.groceries.id, cafe.id].sort());
    expect(query('Кафе').getAll('category')).toEqual([cafe.id]);
    expect(query('Таксі').getAll('category')).toEqual([taxi.id]);
    for (const name of ['Їжа', 'Кафе']) {
      expect(query(name).get('period')).toBe('this-month');
      expect(query(name).getAll('account')).toEqual([b.monoBlack.id]);
    }
    const href = link('Їжа').getAttribute('href');
    all('.ring-slice')[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await settle();
    expect(TestBed.inject(Router).url).toBe(href);
  });
});
