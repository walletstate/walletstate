import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, vi } from 'vitest';

import type { AccountView, AssetId, EntryView } from '../../api/generated';
import { account, accounts, folder, folders, wallet } from '../../../testing/fake-api';
import { entry } from '../../../testing/entries-fixture';
import {
  $,
  all,
  amountsOf,
  books,
  cardOf,
  cleanUp,
  dashboard,
  incomeExpenses,
  netWorth,
  openWith,
  savedFilter,
  settle,
  startApp,
  topCategories,
  wordsOf,
} from '../../../testing/home-fixture';
import { EntriesStore } from '../../core/entries/entries-store';

type Books = ReturnType<typeof books>;

const at = (day: string) => `${day}T10:00:00Z`;

/** A spending on `category` in `asset`, paid from the account matching the asset. */
function spend(
  b: Books,
  category: AccountView,
  amount: string,
  day: string,
  asset: AssetId = b.uah.id,
): EntryView {
  const from = asset === b.uah.id ? b.monoBlack : b.bankUsd;
  return entry(
    [
      [from, asset, `-${amount}`],
      [category, asset, amount],
    ],
    { kind: 'Spending', datetime: at(day) },
  );
}

function earn(b: Books, amount: string, day: string): EntryView {
  return entry(
    [
      [b.salary, b.uah.id, `-${amount}`],
      [b.bankUah, b.uah.id, amount],
    ],
    { kind: 'Income', datetime: at(day) },
  );
}

/** Adds categories of the folder «Їжа» (Кафе, Таксі) and returns them. */
function withCategories(b: Books) {
  const cafe = account('Кафе', 'Expense', { folder: b.food.id });
  const taxi = account('Таксі', 'Expense');
  const clothes = account('Одяг', 'Expense');
  b.state.accounts = [...b.state.accounts, ...accounts(cafe, taxi, clothes)];
  return { cafe, taxi, clothes };
}

const sums = (title: string) => wordsOf(title).replace(/\s+/g, ' ');

describe('cards with a ledger filter', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-13T10:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    cleanUp();
  });

  describe('Income and expenses', () => {
    it('Month against the previous one: shows each figure with the sum of the previous period', async () => {
      const b = books();
      b.state.entries.push(
        earn(b, '40000', '2026-12-01'),
        earn(b, '40000', '2026-11-01'),
        spend(b, b.groceries, '12000', '2026-12-05'),
        spend(b, b.groceries, '10000', '2026-11-05'),
      );
      await openWith(b, [incomeExpenses({}, { title: 'Місяць' })]);
      expect(sums('Місяць')).toBe(
        'Цей місяць · 1–13 грудня 2026 Аналітика Операції ' +
          'Доходи 40 000,00 ₴ було 40 000,00 ₴ · 0 % ' +
          'Витрати 12 000,00 ₴ було 10 000,00 ₴ · +20 % ' +
          'Результат +28 000,00 ₴ було +30 000,00 ₴',
      );
      expect(b.state.analytics).toEqual([expect.stringContaining('compare=previous')]);
    });

    it('Two assets: shows each asset as a group of its own', async () => {
      const b = books();
      b.state.entries.push(
        spend(b, b.groceries, '3000', '2026-12-05'),
        spend(b, b.groceries, '120', '2026-12-06', b.usd.id),
      );
      await openWith(b, [incomeExpenses({}, { title: 'Дві' })]);
      expect(all('.dash-asset').map((e) => e.textContent?.trim())).toEqual(['UAH', 'USD']);
      expect(amountsOf('Дві')).toContain('3 000,00 ₴');
      expect(amountsOf('Дві')).toContain('120,00 $');
    });

    it('Open period: shows the sums without a comparison and says so', async () => {
      const b = books();
      b.state.entries.push(spend(b, b.groceries, '700', '2026-03-05'));
      await openWith(b, [
        incomeExpenses(
          { filter: savedFilter({ period: null, from: '2026-01-01' }) },
          { title: 'З початку' },
        ),
      ]);
      const words = sums('З початку');
      expect(words).toContain('з 01.01.2026');
      expect(words).toContain('Для періоду без початку чи кінця немає попереднього.');
      expect(words).toContain('Витрати 700,00 ₴');
      expect(words).not.toContain('було');
    });

    it('Month without entries: says there are no income or expenses', async () => {
      const b = books();
      vi.setSystemTime(new Date('2026-12-01T09:00:00Z'));
      await openWith(b, [incomeExpenses({}, { title: 'Порожньо' })]);
      expect(sums('Порожньо')).toContain('За цей період немає доходів і витрат.');
      expect(all('.dash-flow')).toHaveLength(0);
      expect(cardOf('Порожньо').querySelector('.dash-sub ~ .dash-message')).toBeTruthy();
    });

    it('No comparison: shows the sums alone', async () => {
      const b = books();
      b.state.entries.push(spend(b, b.groceries, '1000', '2026-12-05'));
      await openWith(b, [incomeExpenses({ compare: 'None' }, { title: 'Без' })]);
      expect(sums('Без')).not.toContain('було');
      expect(b.state.analytics).toEqual([expect.not.stringContaining('compare')]);
    });
  });

  describe('Filter of a card', () => {
    it('Relative period stays relative: the card asks for the period, not for dates', async () => {
      const b = books();
      vi.setSystemTime(new Date('2026-12-05T10:00:00Z'));
      await openWith(b, [incomeExpenses({}, { title: 'Місяць' })]);
      expect(sums('Місяць')).toContain('Цей місяць · 1–5 грудня 2026');
      expect(b.state.analytics![0]).toContain('period=this-month');
    });

    it('Narrowed card: names the first two values and how many more', async () => {
      const b = books();
      const { cafe } = withCategories(b);
      await openWith(b, [
        incomeExpenses(
          {
            filter: savedFilter({
              account: [b.monoBlack.id],
              category: [cafe.id],
              tag: ['trip=lviv'],
            }),
          },
          { title: 'Поїздка' },
        ),
      ]);
      const words = sums('Поїздка');
      expect(words).toContain('Цей місяць');
      expect(words).toContain('Рахунок: Mono Black · Категорія: Кафе · ще 1');
    });

    it('From the card to the analytics: both links carry the filter, and the analytics the comparison and each asset on its own', async () => {
      const b = books();
      const { cafe } = withCategories(b);
      const filter = savedFilter({
        account: [b.monoBlack.id],
        category: [cafe.id],
        tag: ['trip=lviv'],
      });
      await openWith(b, [
        incomeExpenses({ filter }, { title: 'А' }),
        incomeExpenses({ filter, compare: 'None' }, { title: 'Б' }),
      ]);
      const links = (title: string) =>
        Array.from(cardOf(title).querySelectorAll<HTMLAnchorElement>('.dash-links a')).map((a) =>
          decodeURIComponent(a.getAttribute('href') ?? ''),
        );
      const query = `period=this-month&account=${b.monoBlack.id}&category=${cafe.id}&tag=trip=lviv`;
      expect(links('А')).toEqual([`/analytics?${query}&in=own`, `/entries?${query}`]);
      expect(links('Б')).toEqual([`/analytics?${query}&compare=none&in=own`, `/entries?${query}`]);
    });

    it('Folder of a filter was deleted: says a part of the filter is gone and shows no sums', async () => {
      const b = books();
      await openWith(b, [
        incomeExpenses(
          { filter: savedFilter({ folder: [b.banks.id, '987654'] }) },
          { title: 'Папки' },
        ),
      ]);
      expect(sums('Папки')).toBe(
        'Частини вибраного у фільтрі більше немає, тому картка не показує сум. Налаштувати',
      );
      expect(all('.dash-flow')).toHaveLength(0);
    });

    it('Every account of a filter was deleted: the card does not widen to the whole wallet', async () => {
      const b = books();
      await openWith(b, [
        incomeExpenses({ filter: savedFilter({ account: ['424242'] }) }, { title: 'Рахунки' }),
      ]);
      expect(sums('Рахунки')).toContain('Частини вибраного у фільтрі більше немає');
    });

    it('A filter that no longer passes the rules says it is gone and offers to set it up, instead of widening it', async () => {
      const b = books();
      await openWith(b, [
        incomeExpenses(
          { filter: savedFilter({ period: 'this-month', from: '2026-11-01' }) },
          { title: 'Хиба' },
        ),
      ]);
      expect(sums('Хиба')).toBe(
        'Частини вибраного у фільтрі більше немає, тому картка не показує сум. Налаштувати',
      );
      expect(b.state.analytics ?? []).toEqual([]);
    });

    it('Cards with one filter share one request', async () => {
      const b = books();
      await openWith(b, [
        incomeExpenses({}, { title: 'Один' }),
        incomeExpenses({}, { title: 'Два' }),
      ]);
      expect(b.state.analytics).toHaveLength(1);
    });

    it('Lookups of the filter load only for cards with a filter', async () => {
      const folderCalls = (calls: readonly string[]) =>
        calls.filter((c) => c === 'GET /api/folders').length;
      const plain = books();
      await openWith(plain, [netWorth({}, { title: 'Разом' })]);
      const without = folderCalls(plain.state.calls);
      TestBed.resetTestingModule();
      cleanUp();
      const filtered = books();
      await openWith(filtered, [incomeExpenses({}, { title: 'Місяць' })]);
      expect(folderCalls(filtered.state.calls)).toBe(without + 2);
    });
  });

  describe('Top categories', () => {
    it('Top of expenses: ranks by sum, with shares of the positive rows and the rest as one row', async () => {
      const b = books();
      const { cafe, taxi } = withCategories(b);
      b.state.entries.push(
        spend(b, b.groceries, '5000', '2026-12-02'),
        spend(b, b.commission, '3000', '2026-12-03'),
        spend(b, cafe, '1500', '2026-12-04'),
        spend(b, taxi, '500', '2026-12-05'),
      );
      await openWith(b, [topCategories({ limit: 3 }, { title: 'Топ' })]);
      expect(sums('Топ')).toBe(
        'Цей місяць · 1–13 грудня 2026 Аналітика Операції ' +
          'Витрати 10 000,00 ₴ ' +
          'Продукти 5 000,00 ₴ 50 % ' +
          'Комісії 3 000,00 ₴ 30 % ' +
          'Кафе 1 500,00 ₴ 15 % ' +
          'Решта: 1 категорія 500,00 ₴ 5 %',
      );
    });

    it('Refund above spending: names the row apart with no share, the total keeps it', async () => {
      const b = books();
      const { cafe, clothes } = withCategories(b);
      b.state.entries.push(
        spend(b, b.groceries, '1000', '2026-12-02'),
        spend(b, cafe, '1000', '2026-12-03'),
        entry(
          [
            [clothes, b.uah.id, '-500'],
            [b.monoBlack, b.uah.id, '500'],
          ],
          { kind: 'Spending', datetime: at('2026-12-04') },
        ),
      );
      await openWith(b, [topCategories({}, { title: 'Повернення' })]);
      const words = sums('Повернення');
      expect(words).toContain('Витрати 1 500,00 ₴');
      expect(words).toContain('Продукти 1 000,00 ₴ 50 %');
      expect(words).toContain('Кафе 1 000,00 ₴ 50 %');
      expect(words).toContain('Без частки, бо повернень більше, ніж витрат: Одяг −500,00 ₴');
      expect(all('.dash-top li')).toHaveLength(2);
    });

    it('Several assets: ranks each asset on its own', async () => {
      const b = books();
      const { taxi } = withCategories(b);
      b.state.entries.push(
        spend(b, taxi, '3000', '2026-12-02'),
        spend(b, taxi, '120', '2026-12-02', b.usd.id),
        spend(b, b.groceries, '1000', '2026-12-03'),
      );
      await openWith(b, [topCategories({}, { title: 'Дві' })]);
      const words = sums('Дві');
      expect(words).toContain(
        'Витрати · UAH 4 000,00 ₴ Таксі 3 000,00 ₴ 75 % Продукти 1 000,00 ₴ 25 %',
      );
      expect(words).toContain('Витрати · USD 120,00 $ Таксі 120,00 $ 100 %');
    });

    it('By folder: nets the categories of a top-level folder and keeps loose categories', async () => {
      const b = books();
      const { cafe, taxi } = withCategories(b);
      b.state.entries.push(
        spend(b, b.groceries, '1000', '2026-12-02'),
        spend(b, cafe, '500', '2026-12-03'),
        spend(b, taxi, '500', '2026-12-04'),
      );
      await openWith(b, [topCategories({ groupBy: 'Folders' }, { title: 'Папки' })]);
      expect(sums('Папки')).toContain('Їжа 1 500,00 ₴ 75 % Таксі 500,00 ₴ 25 %');
    });

    it('Folder with refunds: the refund reduces the folder before ranking', async () => {
      const b = books();
      const { cafe, taxi } = withCategories(b);
      b.state.entries.push(
        spend(b, b.groceries, '1000', '2026-12-02'),
        entry(
          [
            [cafe, b.uah.id, '-400'],
            [b.monoBlack, b.uah.id, '400'],
          ],
          { kind: 'Spending', datetime: at('2026-12-04') },
        ),
        spend(b, taxi, '800', '2026-12-05'),
      );
      await openWith(b, [topCategories({ groupBy: 'Folders' }, { title: 'Папки' })]);
      expect(sums('Папки')).toContain('Таксі 800,00 ₴ 57 % Їжа 600,00 ₴ 43 %');
    });

    it('A share below 1 % reads «<1 %»', async () => {
      const b = books();
      const { taxi } = withCategories(b);
      b.state.entries.push(
        spend(b, b.groceries, '9999', '2026-12-02'),
        spend(b, taxi, '10', '2026-12-04'),
      );
      await openWith(b, [topCategories({}, { title: 'Мало' })]);
      expect(sums('Мало')).toContain('Таксі 10,00 ₴ <1 %');
    });

    it('Equal sums keep the order of the wallet', async () => {
      const b = books();
      const { cafe, taxi } = withCategories(b);
      b.state.entries.push(
        spend(b, taxi, '100', '2026-12-02'),
        spend(b, cafe, '100', '2026-12-03'),
        spend(b, b.groceries, '100', '2026-12-04'),
      );
      await openWith(b, [topCategories({}, { title: 'Рівні' })]);
      const names = all('.dash-top-name').map((e) => e.textContent?.trim());
      expect(names).toEqual(['Продукти', 'Кафе', 'Таксі']);
    });

    it('Adds the amounts of the same category in exact decimals', async () => {
      const b = books();
      b.state.entries.push(
        spend(b, b.groceries, '1000.10', '2026-12-02'),
        spend(b, b.groceries, '0.20', '2026-12-03'),
      );
      await openWith(b, [topCategories({}, { title: 'Сума' })]);
      expect(amountsOf('Сума')).toEqual(['1 000,30 ₴', '1 000,30 ₴']);
    });

    it('Category row leads to the entries of the category in its asset, a folder row to its categories', async () => {
      const b = books();
      const { cafe } = withCategories(b);
      b.state.entries.push(
        spend(b, b.groceries, '1000', '2026-12-02'),
        spend(b, cafe, '500', '2026-12-03'),
      );
      await openWith(b, [
        topCategories({}, { title: 'Категорії' }),
        topCategories({ groupBy: 'Folders' }, { title: 'Папки' }),
      ]);
      const hrefs = (title: string) =>
        Array.from(cardOf(title).querySelectorAll<HTMLAnchorElement>('a.dash-top-name')).map((a) =>
          decodeURIComponent(a.getAttribute('href') ?? ''),
        );
      expect(hrefs('Категорії')[0]).toBe(
        `/entries?period=this-month&category=${b.groceries.id}&asset=${b.uah.id}`,
      );
      expect(hrefs('Папки')[0]).toBe(
        `/entries?period=this-month&category=${b.groceries.id}&category=${cafe.id}&asset=${b.uah.id}`,
      );
    });

    it('Folder narrowed by the filter: the row leads to the narrowed categories only', async () => {
      const b = books();
      const { cafe } = withCategories(b);
      b.state.entries.push(
        spend(b, b.groceries, '1000', '2026-12-02'),
        spend(b, cafe, '500', '2026-12-03'),
      );
      await openWith(b, [
        topCategories(
          { groupBy: 'Folders', filter: savedFilter({ category: [cafe.id] }) },
          { title: 'Папка' },
        ),
      ]);
      const href = decodeURIComponent(
        $<HTMLAnchorElement>('a.dash-top-name').getAttribute('href')!,
      );
      expect(href).toBe(`/entries?period=this-month&category=${cafe.id}&asset=${b.uah.id}`);
    });

    it('Income of the month: ranks the income categories', async () => {
      const b = books();
      b.state.entries.push(earn(b, '40000', '2026-12-01'));
      await openWith(b, [topCategories({ side: 'Income' }, { title: 'Доходи' })]);
      expect(sums('Доходи')).toContain('Доходи 40 000,00 ₴ Зарплата 40 000,00 ₴ 100 %');
    });
  });

  describe('Rows of «Топ категорій»', () => {
    it('A folder of more categories than a link can carry has no link', async () => {
      const b = books();
      const many = Array.from({ length: 51 }, (_, i) =>
        account(`Стаття ${i}`, 'Expense', { folder: b.food.id }),
      );
      b.state.accounts = [...b.state.accounts, ...accounts(...many)];
      b.state.entries.push(...many.map((c) => spend(b, c, '10', '2026-12-02')));
      await openWith(b, [topCategories({ groupBy: 'Folders' }, { title: 'Багато' })]);
      const names = Array.from(cardOf('Багато').querySelectorAll('.dash-top-name'));
      expect(names.map((e) => e.textContent?.trim())).toEqual(['Їжа']);
      expect(names[0]!.tagName).not.toBe('A');
    });

    it('A retired category carries the mark «архів»', async () => {
      const b = books();
      const old = account('Стара підписка', 'Expense', { isActive: false });
      b.state.accounts = [...b.state.accounts, ...accounts(old)];
      b.state.entries.push(
        spend(b, old, '300', '2026-12-02'),
        spend(b, b.groceries, '100', '2026-12-03'),
      );
      await openWith(b, [topCategories({}, { title: 'Архів' })]);
      const rows = Array.from(cardOf('Архів').querySelectorAll('.dash-top li'));
      const marked = rows.filter((r) => r.querySelector('.pill')?.textContent?.trim() === 'архів');
      expect(marked.map((r) => r.querySelector('.dash-top-name')?.textContent?.trim())).toEqual([
        'Стара підписка архів',
      ]);
    });

    it('A category of a nested folder counts in the top-level folder', async () => {
      const b = books();
      const terrace = folder('Тераса', b.food, { kind: 'Expense' });
      b.state.folders = folders(...b.state.folders, terrace);
      const dish = account('Страви', 'Expense', { folder: terrace.id });
      b.state.accounts = [...b.state.accounts, ...accounts(dish)];
      b.state.entries.push(
        spend(b, b.groceries, '1000', '2026-12-02'),
        spend(b, dish, '500', '2026-12-03'),
      );
      await openWith(b, [topCategories({ groupBy: 'Folders' }, { title: 'Вкладені' })]);
      expect(sums('Вкладені')).toContain('Їжа 1 500,00 ₴ 100 %');
      expect(all('.dash-top li')).toHaveLength(1);
    });
  });

  describe('Answers of the totals', () => {
    it('An older answer that arrives after a newer one does not replace it', async () => {
      const b = books();
      b.state.entries.push(spend(b, b.groceries, '1000', '2026-12-02'));
      let asked = 0;
      b.state.analyticsDelay = () => (++asked === 1 ? 300 : 0);
      await openWith(b, [topCategories({}, { title: 'Гонка' })]);
      b.state.entries.push(spend(b, b.groceries, '500', '2026-12-03'));
      TestBed.inject(EntriesStore).written.update((n) => n + 1);
      await settle();
      expect(amountsOf('Гонка')).toContain('1 500,00 ₴');
      await new Promise((resolve) => setTimeout(resolve, 400));
      await settle();
      expect(asked).toBe(2);
      expect(amountsOf('Гонка')).toContain('1 500,00 ₴');
      expect(amountsOf('Гонка')).not.toContain('1 000,00 ₴');
    });

    it('A category the lookups do not know yet is loaded once, then named', async () => {
      const b = books();
      await openWith(b, [topCategories({}, { title: 'Нова' })]);
      const reloads = () => b.state.calls.filter((c) => c === 'GET /api/accounts').length;
      const before = reloads();
      const fresh = account('Нова стаття', 'Expense');
      const hidden = b.state.accounts;
      b.state.accounts = [...hidden, ...accounts(fresh)];
      b.state.entries.push(spend(b, fresh, '70', '2026-12-04'));
      TestBed.inject(EntriesStore).written.update((n) => n + 1);
      await settle();
      expect(reloads()).toBe(before + 1);
      expect(wordsOf('Нова')).toContain('Нова стаття 70,00 ₴');
      TestBed.inject(EntriesStore).written.update((n) => n + 1);
      await settle();
      expect(reloads()).toBe(before + 1);
    });

    it("Another wallet: the totals are asked again and the old wallet's figures go", async () => {
      const b = books();
      b.state.wallets = [wallet('10', 'Домашній'), wallet('20', 'ФОП')];
      b.state.entries.push(spend(b, b.groceries, '1000', '2026-12-02'));
      const mine = dashboard('Огляд', [topCategories({}, { title: 'Витрати' })]);
      const theirs = dashboard('Бізнес', [topCategories({}, { title: 'Бізнес-витрати' })]);
      b.state.dashboards = [mine];
      await startApp(b.state, `/home/${mine.id}`);
      expect(amountsOf('Витрати')).toContain('1 000,00 ₴');
      b.state.dashboards = [theirs];
      b.state.entries = [spend(b, b.groceries, '77', '2026-12-04')];
      $<HTMLButtonElement>('.sidenav .wallet-switch').click();
      await settle();
      all<HTMLButtonElement>('.menu .wallet-item')
        .find((i) => i.textContent?.includes('ФОП'))!
        .click();
      await settle();
      expect(b.state.analytics).toHaveLength(2);
      expect(amountsOf('Бізнес-витрати')).toContain('77,00 ₴');
      expect(all('ws-dash-card')).toHaveLength(1);
    });
  });
});
