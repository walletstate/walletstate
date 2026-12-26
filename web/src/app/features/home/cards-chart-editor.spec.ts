import { afterEach, beforeEach, vi } from 'vitest';

import {
  $,
  all,
  books,
  cleanUp,
  incomeExpenses,
  incomeExpensesTrend,
  netWorthTrend,
  openWith,
  savedFilter,
  settle,
  text,
  topCategories,
} from '../../../testing/home-fixture';
import { account, accounts } from '../../../testing/fake-api';

const button = (label: string) =>
  all<HTMLButtonElement>('button').find((b) => b.textContent?.trim() === label)!;

async function click(el: HTMLElement): Promise<void> {
  el.click();
  await settle();
}

async function menu(trigger: string, item: string): Promise<void> {
  await click($<HTMLButtonElement>(`button[aria-label="${trigger}"]`));
  await click(
    all<HTMLButtonElement>('.menu .menu-item').find((b) => b.textContent?.trim() === item)!,
  );
}

const edit = () => menu('Дії з дашбордом «Огляд»', 'Редагувати');
const pickType = (name: string) =>
  click(all<HTMLButtonElement>('.dash-type').find((t) => t.textContent?.trim().startsWith(name))!);
const period = (name: string) =>
  click(all<HTMLButtonElement>('.period-opt').find((p) => p.textContent?.trim() === name)!);
const pressed = () =>
  all('.period-opt')
    .filter((p) => p.getAttribute('aria-pressed') === 'true')
    .map((p) => p.textContent?.trim());

async function choose(select: HTMLSelectElement, label: string): Promise<void> {
  const option = Array.from(select.options).find((o) => o.textContent?.trim().startsWith(label))!;
  select.value = option.value;
  select.dispatchEvent(new Event('input'));
  select.dispatchEvent(new Event('change'));
  await settle();
}

const options = (id: string) =>
  Array.from($<HTMLSelectElement>(id).options).map((o) => o.textContent?.trim());
const section = (name: string) =>
  all<HTMLButtonElement>('.filter-section-head')
    .map((s) => s.textContent?.trim())
    .some((t) => t?.startsWith(name));

describe('the editor of chart cards and the currency of sums', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-13T10:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    cleanUp();
  });

  it('Adding a chart: it starts with 12 months, automatic step, both sides and the reporting currency, and is saved', async () => {
    const b = books();
    await openWith(b, []);
    await edit();
    await click(button('Додати картку'));
    await pickType('Витрати й доходи в часі');
    expect(pressed()).toEqual(['12 місяців']);
    expect($<HTMLSelectElement>('#card-step').value).toBe('');
    expect($<HTMLSelectElement>('#card-currency').selectedOptions[0]?.textContent).toContain('UAH');
    expect(all('.segmented button.on').map((e) => e.textContent?.trim())).toEqual([
      'Доходи й витрати',
    ]);
    expect($<HTMLSelectElement>('#card-width').value).toBe('6');
    expect($<HTMLSelectElement>('#card-height').value).toBe('4');
    await click(button('Готово'));
    await click(button('Зберегти'));
    const card = b.state.dashboards![0]!.cards[0]!;
    expect(card).toMatchObject({
      width: 6,
      height: 4,
      content: { type: 'IncomeExpensesTrend', show: 'Both', filter: { period: 'last-12-months' } },
    });
    expect(card.content).not.toHaveProperty('currency');
    expect(card.content).not.toHaveProperty('step');
  });

  it('Settings of the flows chart: show, step and currency are saved', async () => {
    const b = books();
    await openWith(b, [incomeExpensesTrend({}, { title: 'Графік' })]);
    await edit();
    await menu('Дії з карткою «Графік»', 'Налаштувати');
    await click(
      all<HTMLButtonElement>('.segmented button').find((s) => s.textContent?.trim() === 'Витрати')!,
    );
    await choose($<HTMLSelectElement>('#card-step'), 'Місяці');
    await choose($<HTMLSelectElement>('#card-currency'), 'USD');
    await click(button('Готово'));
    await click(button('Зберегти'));
    expect(b.state.dashboards![0]!.cards[0]!.content).toMatchObject({
      type: 'IncomeExpensesTrend',
      show: 'Expenses',
      step: 'month',
      currency: b.usd.id,
    });
  });

  it('Categories of one side: the result says what is not counted until the category is removed', async () => {
    const b = books();
    const salary = account('Оренда', 'Income');
    const cafe = account('Ремонт', 'Expense');
    b.state.accounts = [...b.state.accounts, ...accounts(salary, cafe)];
    await openWith(b, [
      incomeExpensesTrend(
        { filter: savedFilter({ category: [salary.id] }), show: 'Income' },
        { title: 'Графік' },
      ),
    ]);
    await edit();
    await menu('Дії з карткою «Графік»', 'Налаштувати');
    const show = (name: string) =>
      click(
        all<HTMLButtonElement>('.dash-editor-form .segmented button').find(
          (s) => s.textContent?.trim() === name,
        )!,
      );
    const hint = () =>
      all('.dash-editor-form .dash-show [role="status"] p').map((e) =>
        e.textContent?.replace(/\s+/g, ' ').trim(),
      );
    const tick = async (name: string) =>
      click(
        all<HTMLElement>('.filter-section .check-row')
          .find((r) => r.textContent?.trim() === name)!
          .querySelector<HTMLInputElement>('input')!,
      );
    expect(hint()).toEqual([]);
    await show('Результат');
    expect(hint()).toEqual([
      'У фільтрі лише категорії доходів, тому витрати не враховано. Щоб побачити результат, приберіть категорії.',
    ]);
    await tick('Ремонт');
    expect(hint()).toEqual([]);
    await tick('Оренда');
    expect(hint()[0]).toContain('лише категорії витрат, тому доходи не враховано');
    await tick('Ремонт');
    expect(hint()).toEqual([]);
    await click(button('Готово'));
    await click(button('Зберегти'));
    expect(b.state.dashboards![0]!.cards[0]!.content).toMatchObject({ show: 'Result' });
  });

  it('The steps of the chart are those that fit the period, and the chosen one stays', async () => {
    const b = books();
    await openWith(b, []);
    await edit();
    await click(button('Додати картку'));
    await pickType('Витрати й доходи в часі');
    expect(options('#card-step')).toEqual([
      'Автоматично',
      'Дні',
      'Тижні',
      'Місяці',
      'Квартали',
      'Роки',
    ]);
    await choose($<HTMLSelectElement>('#card-step'), 'Дні');
    await period('Минулий рік');
    expect($<HTMLSelectElement>('#card-step').selectedOptions[0]?.textContent?.trim()).toBe('Дні');
  });

  it('The chart of net worth offers only the period and the accounts, and keeps the accounts it was given', async () => {
    const b = books();
    await openWith(b, [netWorthTrend({ accounts: [b.cash.id] }, { title: 'Рух' })]);
    await edit();
    await menu('Дії з карткою «Рух»', 'Налаштувати');
    expect(section('Період')).toBe(true);
    expect(section('Рахунки')).toBe(true);
    expect(section('Категорії')).toBe(false);
    expect(section('Теги')).toBe(false);
    await period('Цей рік');
    await click(button('Готово'));
    await click(button('Зберегти'));
    expect(b.state.dashboards![0]!.cards[0]!.content).toMatchObject({
      type: 'NetWorthTrend',
      accounts: [b.cash.id],
      period: 'this-year',
    });
  });

  it('Price source kept between types: the chart is by market prices after the change', async () => {
    const b = books();
    await openWith(b, []);
    await edit();
    await click(button('Додати картку'));
    const prices = () => $<HTMLSelectElement>('#card-prices');
    expect(prices().selectedOptions[0]?.textContent?.trim()).toBe('Усі ціни');
    expect(options('#card-prices')).toEqual(['Усі ціни', 'Ринкові ціни']);
    expect(document.body.textContent).not.toContain('Без ручних цін');
    await choose(prices(), 'Ринкові ціни');
    expect(document.body.textContent).toContain('Без ручних цін і цін з обмінів.');
    await pickType('Чиста вартість у часі');
    expect(prices().value).toBe('Market');
    expect(b.state.seriesQueries?.at(-1)).toBe('net-worth?period=last-12-months&prices=market');
    await pickType('Баланси');
    expect(all('#card-prices')).toEqual([]);
    await pickType('Чиста вартість у часі');
    expect(prices().value).toBe('Market');
    await click(button('Готово'));
    await click(button('Зберегти'));
    expect(b.state.dashboards![0]!.cards[0]!.content).toMatchObject({
      type: 'NetWorthTrend',
      prices: 'Market',
    });
  });

  it('Sums currency: a new card of sums has the reporting currency, and «Кожна окремо» is the last option and only for sums', async () => {
    const b = books();
    await openWith(b, []);
    await edit();
    await click(button('Додати картку'));
    await pickType('Топ категорій');
    expect($<HTMLSelectElement>('#card-currency').selectedOptions[0]?.textContent).toContain('UAH');
    expect(options('#card-currency').at(-1)).toBe('Кожна окремо');
    await pickType('Витрати й доходи в часі');
    expect(options('#card-currency')).not.toContain('Кожна окремо');
    await pickType('Топ категорій');
    await choose($<HTMLSelectElement>('#card-currency'), 'Кожна окремо');
    await click(button('Готово'));
    await click(button('Зберегти'));
    expect(b.state.dashboards![0]!.cards[0]!.content).not.toHaveProperty('currency');
  });

  it('From sums to a chart: the filter stays, the period not chosen becomes 12 months, a chosen one stays', async () => {
    const b = books();
    await openWith(b, [
      topCategories({ filter: savedFilter({ category: [] }) }, { title: 'Кафе' }),
      incomeExpenses({ filter: savedFilter({ period: 'last-month' }) }, { title: 'Місяць' }),
    ]);
    await edit();
    const configure = (title: string) => menu(`Дії з карткою «${title}»`, 'Налаштувати');
    await configure('Місяць');
    await pickType('Витрати й доходи в часі');
    expect(pressed()).toEqual(['Минулий місяць']);
    await click(
      all<HTMLButtonElement>('.cdk-dialog-container button').find(
        (x) => x.textContent?.trim() === 'Скасувати',
      )!,
    );
    await configure('Кафе');
    await pickType('Витрати й доходи в часі');
    expect(pressed()).toEqual(['Цей місяць']);
    expect(text(all('.dash-type[aria-checked="true"] b'))).toEqual(['Витрати й доходи в часі']);
  });

  it('From sums to a chart (new card): the period that nobody chose becomes 12 months and back again', async () => {
    const b = books();
    await openWith(b, []);
    await edit();
    await click(button('Додати картку'));
    await pickType('Топ категорій');
    expect(pressed()).toEqual(['Цей місяць']);
    await pickType('Витрати й доходи в часі');
    expect(pressed()).toEqual(['12 місяців']);
    await pickType('Топ категорій');
    expect(pressed()).toEqual(['Цей місяць']);
    await pickType('Чиста вартість у часі');
    expect(pressed()).toEqual(['12 місяців']);
  });

  const configure = (title: string) => menu(`Дії з карткою «${title}»`, 'Налаштувати');
  const chosenText = () =>
    $<HTMLSelectElement>('#card-currency').selectedOptions[0]?.textContent?.trim();

  it('Repairing a card with a gone currency in a wallet with one currency: shown as unavailable, and another can be picked', async () => {
    const b = books();
    b.state.walletAssets = b.state.walletAssets.filter((w) => w.asset.id === b.uah.id);
    await openWith(b, [topCategories({ currency: '99999' as never }, { title: 'Топ' })]);
    await edit();
    await configure('Топ');
    expect(chosenText()).toBe('недоступна');
    await choose($<HTMLSelectElement>('#card-currency'), 'UAH');
    await click(button('Готово'));
    await click(button('Зберегти'));
    expect(b.state.dashboards![0]!.cards[0]!.content).toMatchObject({ currency: b.uah.id });
  });

  it('A disabled currency is shown as itself', async () => {
    const b = books();
    b.state.walletAssets = b.state.walletAssets.map((w) =>
      w.asset.id === b.usd.id ? { ...w, isActive: false } : w,
    );
    await openWith(b, [topCategories({ currency: b.usd.id }, { title: 'Топ' })]);
    await edit();
    await configure('Топ');
    expect(chosenText()).toBe('USD');
  });

  it('An unreadable filter of a chart is replaced by 12 months and the notice says so; a card of sums by this month', async () => {
    const b = books();
    const bad = savedFilter({ period: 'nonsense' as never });
    await openWith(b, [
      incomeExpensesTrend({ filter: bad }, { title: 'Один' }),
      netWorthTrend({ period: 'nonsense' }, { title: 'Два' }),
      incomeExpenses({ filter: bad }, { title: 'Три' }),
    ]);
    await edit();
    const note = () => text(all('.cdk-dialog-container [role="status"]:not(.dash-show *)'));
    await configure('Один');
    expect(pressed()).toEqual(['12 місяців']);
    expect(note()).toEqual([
      'Збережений фільтр не вдалося прочитати, тому його замінено на «12 місяців».',
    ]);
    await click(
      all<HTMLButtonElement>('.cdk-dialog-container button').find(
        (x) => x.textContent?.trim() === 'Скасувати',
      )!,
    );
    await configure('Два');
    expect(note()).toEqual([
      'Збережений фільтр не вдалося прочитати, тому його замінено на «12 місяців».',
    ]);
    await click(
      all<HTMLButtonElement>('.cdk-dialog-container button').find(
        (x) => x.textContent?.trim() === 'Скасувати',
      )!,
    );
    await configure('Три');
    expect(pressed()).toEqual(['Цей місяць']);
    expect(note()).toEqual([
      'Збережений фільтр не вдалося прочитати, тому його замінено на «Цей місяць».',
    ]);
  });

  it('The steps of an open period run to today: from 2025-11-01 is 408 days and offers no days', async () => {
    const b = books();
    await openWith(b, [
      incomeExpensesTrend(
        { filter: savedFilter({ period: null, from: '2025-11-01' }) },
        { title: 'Довго' },
      ),
    ]);
    await edit();
    await configure('Довго');
    expect(options('#card-step')).toEqual(['Автоматично', 'Тижні', 'Місяці', 'Квартали', 'Роки']);
  });
});
