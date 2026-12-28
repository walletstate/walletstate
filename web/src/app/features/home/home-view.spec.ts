import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { afterEach, beforeEach, vi } from 'vitest';

import type { AccountView, Card, EntryView } from '../../api/generated';
import { account, accounts, wallet } from '../../../testing/fake-api';
import { entry } from '../../../testing/entries-fixture';
import {
  $,
  all,
  amountsOf,
  balances,
  books,
  cardOf,
  cleanUp,
  dashboard,
  entriesCard,
  entriesFilter,
  incomeExpenses,
  incomeExpensesTrend,
  netWorth,
  netWorthTrend,
  openWith,
  paymentsCard,
  savedFilter,
  settle,
  startApp,
  text,
  topCategories,
  unsortedCard,
  wordsOf,
} from '../../../testing/home-fixture';

type Books = ReturnType<typeof books>;

const click = async (el: HTMLElement): Promise<void> => {
  el.click();
  await settle();
};

const button = (label: string, root: ParentNode = document) =>
  Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find(
    (b) => b.textContent?.trim() === label,
  )!;

const url = () => TestBed.inject(Router).url;
const params = () => new URLSearchParams(url().split('?')[1] ?? '');
const trigger = () => document.querySelector<HTMLButtonElement>('.dash-view-btn');
const window_ = () => $('.dash-view-pop');
const words = (title: string) => wordsOf(title).replace(/\s+/g, ' ');
const head = (title: string) =>
  cardOf(title).querySelector('.dash-period')?.textContent?.replace(/\s+/g, ' ').trim();
const chosenOf = (group: string) =>
  window_().querySelector(`[aria-label="${group}"] [aria-pressed="true"]`)?.textContent?.trim();
const optionsOf = (group: string) =>
  text(Array.from(window_().querySelectorAll<HTMLElement>(`[aria-label="${group}"] button`)));
const headings = () => text(all('.dash-view-choice h3'));

const open = () => click(trigger()!);
const pick = (group: string, label: string) =>
  click(button(label, window_().querySelector(`[aria-label="${group}"]`)!));

async function date(label: string, value: string): Promise<void> {
  const field = Array.from(window_().querySelectorAll('.period-dates .field')).find((f) =>
    f.textContent?.includes(label),
  )!;
  const input = field.querySelector('input')!;
  input.value = value;
  input.dispatchEvent(new Event('change'));
  await settle();
}

const spend = (b: Books, category: AccountView, amount: string, day: string): EntryView =>
  entry(
    [
      [b.monoBlack, b.uah.id, `-${amount}`],
      [category, b.uah.id, amount],
    ],
    { kind: 'Spending', datetime: `${day}T10:00:00Z` },
  );

const twoPeriods = () => [
  incomeExpenses({}, { title: 'Витрати й доходи' }),
  netWorthTrend({}, { title: 'Графік' }),
];

describe('the common period, step and currency of a dashboard', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-13T10:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    cleanUp();
  });

  it('Nothing chosen: «Як у картках», and each card shows its own period', async () => {
    await openWith(books(), twoPeriods());
    expect(trigger()?.textContent?.trim()).toBe('Як у картках');
    expect(trigger()?.getAttribute('aria-label')).toBe('Період, крок і валюта: Як у картках');
    expect(trigger()?.classList.contains('is-chosen')).toBe(false);
    expect(head('Витрати й доходи')).toContain('Цей місяць');
    expect(head('Графік')).toContain('12 місяців');
    await open();
    expect(chosenOf('Період')).toBe('Як у картках');
    expect(headings()).toEqual(['Період', 'Крок графіків', 'Валюта']);
    expect(window_().querySelector('.dash-view-foot')).toBeNull();
  });

  it('a choice made in the window applies at once, is named by the button and «Скинути» returns all', async () => {
    const b = books();
    await openWith(b, twoPeriods());
    await open();
    await pick('Період', 'Минулий місяць');
    await pick('Крок графіків', 'Тижні');
    await pick('Валюта', 'USD, $');
    expect(params().get('period')).toBe('last-month');
    expect(params().get('step')).toBe('week');
    expect(params().get('in')).toBe(b.usd.id);
    expect(trigger()?.textContent?.trim()).toBe('Минулий місяць · Тижні · USD');
    expect(trigger()?.classList.contains('is-chosen')).toBe(true);
    expect(head('Графік')).toContain('Минулий місяць');
    await click(button('Скинути', window_()));
    expect(url().includes('?')).toBe(false);
    expect(trigger()?.textContent?.trim()).toBe('Як у картках');
    expect(chosenOf('Період')).toBe('Як у картках');
  });

  it('names a choice without a period: the step and the currency', async () => {
    const b = books();
    await openWith(b, twoPeriods(), `/home?step=quarter`);
    expect(trigger()?.textContent?.trim()).toBe('Крок: квартали');
    await TestBed.inject(Router).navigateByUrl(`/home?in=${b.usd.id}`);
    await settle();
    expect(trigger()?.textContent?.trim()).toBe('Валюта: USD');
    await TestBed.inject(Router).navigateByUrl(`/home?step=quarter&in=${b.usd.id}`);
    await settle();
    expect(trigger()?.textContent?.trim()).toBe('Крок: квартали · USD');
  });

  it('Another member: the choice is not stored', async () => {
    const b = books();
    await openWith(b, twoPeriods());
    await open();
    await pick('Період', 'Цей рік');
    expect(b.state.dashboards![0]!.version).toBe(1);
    expect(b.state.dashboards![0]!.cards[0]!.content).toMatchObject({
      filter: { period: 'this-month' },
    });
  });

  it('Reload and another tab: the address keeps the choice, another dashboard starts without one', async () => {
    const b = books();
    const overview = dashboard('Огляд', [netWorthTrend({}, { title: 'Графік' })]);
    const other = dashboard('Інвестиції', [netWorthTrend({}, { title: 'Папери' })], { idx: 1 });
    b.state.dashboards = [overview, other];
    await startApp(b.state, `/home/${overview.id}?period=last-month&step=week`);
    expect(head('Графік')).toContain('Минулий місяць');
    expect(trigger()?.textContent?.trim()).toBe('Минулий місяць · Тижні');
    expect(b.state.seriesQueries).toContain('net-worth?period=last-month&step=week');
    await click(
      all<HTMLAnchorElement>('.tabs a').find((a) => a.textContent?.trim() === 'Інвестиції')!,
    );
    expect(url()).toBe(`/home/${other.id}`);
    expect(head('Папери')).toContain('12 місяців');
  });

  it('the choice goes back with Back, and dropping an invalid value leaves no entry in the history', async () => {
    await openWith(books(), twoPeriods());
    TestBed.inject(Router).setUpLocationChangeListener();
    await open();
    await pick('Період', 'Минулий місяць');
    await pick('Крок графіків', 'Тижні');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
    TestBed.inject(Location).back();
    await settle();
    expect(params().get('period')).toBe('last-month');
    expect(params().get('step')).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
    await TestBed.inject(Router).navigateByUrl('/home?step=decade');
    await settle();
    expect(url()).toBe('/home');
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ replaceUrl: true }));
  });

  it('the shown dashboard keeps its choice when it is moved and when its own tab is clicked', async () => {
    const b = books();
    const overview = dashboard('Огляд', [netWorthTrend({}, { title: 'Графік' })]);
    b.state.dashboards = [overview, dashboard('Інвестиції', [], { idx: 1 })];
    await startApp(b.state, '/home?period=last-month');
    await click($('button[aria-label="Дії з дашбордом «Огляд»"]'));
    await click(
      all<HTMLButtonElement>('.menu .menu-item').find(
        (i) => i.textContent?.trim() === 'Перемістити праворуч',
      )!,
    );
    expect(url()).toBe(`/home/${overview.id}?period=last-month`);
    await click(all<HTMLAnchorElement>('.tabs a').find((a) => a.textContent?.trim() === 'Огляд')!);
    expect(url()).toBe(`/home/${overview.id}?period=last-month`);
    expect(head('Графік')).toContain('Минулий місяць');
  });

  it('Another wallet: its main dashboard starts without the choice', async () => {
    const b = books();
    b.state.wallets = [wallet('10', 'Домашній'), wallet('20', 'ФОП')];
    await openWith(b, twoPeriods(), `/home?period=last-month&in=${b.usd.id}`);
    b.state.dashboards = [dashboard('Бізнес', [netWorthTrend({}, { title: 'Рахунки ФОП' })])];
    await click($<HTMLButtonElement>('.sidenav .wallet-switch'));
    await click(
      all<HTMLButtonElement>('.menu .wallet-item').find((i) => i.textContent?.includes('ФОП'))!,
    );
    await settle();
    expect(url()).toBe('/home');
    expect(head('Рахунки ФОП')).toContain('12 місяців');
  });

  it('Last following card stops following: the choice stays named and can be reset', async () => {
    const b = books();
    b.state.walletAssets = b.state.walletAssets.filter((w) => w.asset.id === b.uah.id);
    await openWith(b, [netWorthTrend({ ownPeriod: true })], '/home?period=last-month');
    expect(trigger()?.textContent?.trim()).toBe('Минулий місяць');
    await open();
    expect(headings()[0]).toMatch(/^Період0 з 1 картки$/);
    await click(button('Скинути', window_()));
    expect(url()).toBe('/home');
    expect(trigger()).toBeNull();
  });

  it('a currency has no name until the assets of the wallet are here, never an id', async () => {
    const b = books();
    b.state.failing = ['GET /api/wallet-assets'];
    await openWith(b, twoPeriods(), `/home?in=${b.usd.id}`);
    expect(trigger()?.textContent?.trim()).toBe('Валюта: …');
    expect(params().get('in')).toBe(b.usd.id);
  });

  it('a change to the phone layout closes the popover, and one press opens the sheet', async () => {
    let change = (_: { matches: boolean }): void => undefined;
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: (_type: string, listener: typeof change) => {
        const before = change;
        change = (e) => {
          before(e);
          listener(e);
        };
      },
      removeEventListener: () => undefined,
    }));
    await openWith(books(), twoPeriods());
    await open();
    expect(all('.dash-view-pop')).toHaveLength(1);
    change({ matches: true });
    await settle();
    expect(all('.dash-view-pop')).toHaveLength(0);
    expect(trigger()?.getAttribute('aria-expanded')).toBe('false');
    await open();
    expect(all('ws-view-sheet')).toHaveLength(1);
    change({ matches: false });
    await settle();
    expect(all('ws-view-sheet')).toHaveLength(0);
    expect(all('.dash-view-pop')).toHaveLength(0);
  });

  it('Invalid choice in the address: it is dropped, the rest stays', async () => {
    const b = books();
    await openWith(b, twoPeriods(), '/home?period=next-decade&step=week');
    expect(url()).toBe('/home?step=week');
    expect(b.state.seriesQueries).toContain('net-worth?period=last-12-months&step=week');
  });

  it('Step that no longer fits: a new period returns the step to the automatic one', async () => {
    const b = books();
    await openWith(b, twoPeriods(), '/home?period=last-month&step=day');
    await open();
    await pick('Період', 'Свій період');
    await date('Від', '2024-01-01');
    expect(params().get('step')).toBe('day');
    await date('До', '2026-12-31');
    expect(params().get('step')).toBeNull();
    expect(params().get('from')).toBe('2024-01-01');
    expect(chosenOf('Крок графіків')).toBe('Автоматично');
    expect(optionsOf('Крок графіків')).not.toContain('Дні');
  });

  it('Whole dashboard in dollars', async () => {
    const b = books();
    await openWith(
      b,
      [
        netWorth({ currencies: [b.uah.id, b.usd.id] }, { title: 'Чиста вартість' }),
        incomeExpenses({}, { title: 'Витрати й доходи' }),
        netWorthTrend({ currency: b.uah.id }, { title: 'Графік' }),
      ],
      `/home?in=${b.usd.id}`,
    );
    expect(amountsOf('Чиста вартість')).toEqual(['232,53 $']);
    expect(b.state.analytics!.at(-1)).toContain(`in=${b.usd.id}`);
    expect(b.state.seriesQueries!.at(-1)).toContain(`in=${b.usd.id}`);
    for (const title of ['Витрати й доходи', 'Графік']) {
      const link = Array.from(cardOf(title).querySelectorAll('a')).find(
        (a) => a.textContent?.trim() === 'Аналітика',
      )!;
      expect(link.getAttribute('href')).toContain(`in=${b.usd.id}`);
    }
  });

  it('Currency of a card with its own period: the period stays, the currency follows', async () => {
    const b = books();
    await openWith(
      b,
      [netWorthTrend({ currency: b.uah.id, ownPeriod: true }, { title: 'Графік' })],
      `/home?period=last-month&in=${b.usd.id}`,
    );
    expect(b.state.seriesQueries!.at(-1)).toBe(`net-worth?period=last-12-months&in=${b.usd.id}`);
    expect(head('Графік')).toContain('12 місяців');
    expect(cardOf('Графік').querySelector('.pill')?.textContent?.trim()).toBe('власний період');
  });

  it('a card of its own period is not marked while only a currency is chosen', async () => {
    const b = books();
    await openWith(
      b,
      [netWorthTrend({ ownPeriod: true }, { title: 'Графік' })],
      `/home?in=${b.usd.id}`,
    );
    expect(cardOf('Графік').querySelector('.pill')).toBeNull();
  });

  it('Amounts that keep their currency: they are not converted and not counted', async () => {
    const b = books();
    await openWith(b, [
      netWorth({ currencies: [b.uah.id] }, { title: 'Чиста вартість' }),
      entriesCard({}, { title: 'Операції' }),
      paymentsCard({}, { title: 'Виплати' }),
    ]);
    const before = amountsOf('Операції');
    await open();
    await pick('Валюта', 'USD, $');
    expect(amountsOf('Операції')).toEqual(before);
    expect(headings()).toContain('Валюта1 з 3 карток');
  });

  it('Asset without a price in the common currency: it is named as not counted', async () => {
    const b = books();
    const usd = b.state.valuations![b.usd.id]!;
    b.state.valuations = {
      ...b.state.valuations,
      [b.usd.id]: { ...usd, unconverted: [{ asset: b.uah.id, amount: '500' }] },
    };
    await openWith(b, [netWorth({}, { title: 'Чиста вартість' })], `/home?in=${b.usd.id}`);
    expect(words('Чиста вартість')).toContain('Не враховано');
    expect(words('Чиста вартість')).toContain('500,00 ₴');
  });

  it('Wallet with one currency: the currency is not offered', async () => {
    const b = books();
    b.state.walletAssets = b.state.walletAssets.filter((w) => w.asset.id === b.uah.id);
    await openWith(b, twoPeriods(), `/home?in=${b.uah.id}`);
    expect(url()).toBe('/home');
    await open();
    expect(headings()).toEqual(['Період', 'Крок графіків']);
  });

  it('Currency of another wallet in the address: it is dropped and the cards show their own', async () => {
    const b = books();
    await openWith(b, [netWorth({}, { title: 'Чиста вартість' })], '/home?in=99999');
    expect(url()).toBe('/home');
    expect(amountsOf('Чиста вартість')).toEqual(['9 650,00 ₴']);
  });

  it('Dashboard without periods: only the currency, and no button where nothing can be chosen', async () => {
    const b = books();
    const sums = dashboard('Огляд', [netWorth(), balances()]);
    const queue = dashboard('Черга', [unsortedCard()], { idx: 1 });
    b.state.dashboards = [sums, queue];
    await startApp(b.state, `/home/${sums.id}`);
    await open();
    expect(headings()).toEqual(['Валюта']);
    await TestBed.inject(Router).navigateByUrl(`/home/${queue.id}`);
    await settle();
    expect(trigger()).toBeNull();
  });

  it('Which cards follow: the window says how many of the cards each choice changes', async () => {
    const b = books();
    const cards: Card[] = [
      incomeExpenses(),
      incomeExpenses(),
      topCategories(),
      incomeExpensesTrend(),
      netWorthTrend({ ownPeriod: true }),
      netWorth(),
      balances(),
    ];
    await openWith(b, cards);
    await open();
    expect(headings()).toEqual(['Період', 'Крок графіків', 'Валюта']);
    await pick('Період', 'Цей рік');
    expect(headings()[0]).toBe('Період4 з 7 карток');
  });

  it('From a card to the entries: the link and the sum are of the common period', async () => {
    const b = books();
    const cafe = account('Кафе', 'Expense');
    b.state.accounts = [...b.state.accounts, ...accounts(cafe)];
    b.state.entries = [
      ...b.state.entries,
      spend(b, cafe, '300', '2026-11-12'),
      spend(b, cafe, '900', '2026-12-02'),
    ];
    await openWith(b, [topCategories({}, { title: 'Топ' })], '/home?period=last-month');
    const row = Array.from(cardOf('Топ').querySelectorAll<HTMLAnchorElement>('.dash-top a')).find(
      (a) => a.textContent?.trim() === 'Кафе',
    )!;
    expect(row.getAttribute('href')).toContain('period=last-month');
    expect(words('Топ')).toContain('300,00 ₴');
    expect(words('Топ')).not.toContain('900,00 ₴');
  });

  it('Step of the dashboard too small: the card says so without an offer to set it up', async () => {
    const b = books();
    b.state.series = {
      netWorth: (q) =>
        q.get('from') === '2024-01-01' && q.get('step') === 'day'
          ? { error: 'SeriesTooLong', details: {} }
          : { asset: b.uah.id, step: 'day', period: null, opening: null, points: [] },
    };
    await openWith(
      b,
      [
        netWorthTrend({ period: undefined, from: '2024-01-01' }, { title: 'Довгий' }),
        netWorthTrend({}, { title: 'Рік' }),
      ],
      '/home?step=day',
    );
    expect(words('Довгий')).toContain(
      'Крок «Дні», вибраний для дашборду, задрібний для періоду цієї картки: вийшло б понад 400 точок.',
    );
    expect(button('Налаштувати', cardOf('Довгий'))).toBeUndefined();
    expect(b.state.seriesQueries).toContain('net-worth?period=last-12-months&step=day');
  });

  async function cardMenu(title: string, item: string): Promise<void> {
    await click($(`button[aria-label="Дії з карткою «${title}»"]`));
    await click(
      all<HTMLButtonElement>('.menu .menu-item').find((i) => i.textContent?.trim() === item)!,
    );
  }

  async function edit(): Promise<void> {
    await click($('button[aria-label="Дії з дашбордом «Огляд»"]'));
    await click(
      all<HTMLButtonElement>('.menu .menu-item').find(
        (i) => i.textContent?.trim() === 'Редагувати',
      )!,
    );
  }

  const editor = () => $('.cdk-dialog-container');

  it('Editing while a period is chosen: the stored card is edited and saved, then the choice applies again', async () => {
    const b = books();
    await openWith(
      b,
      [incomeExpenses({ filter: savedFilter({ period: 'this-year' }) }, { title: 'Підсумок' })],
      '/home?period=last-month',
    );
    expect(head('Підсумок')).toContain('Минулий місяць');
    await edit();
    expect(trigger()).toBeNull();
    expect(head('Підсумок')).toContain('Цей рік');
    await cardMenu('Підсумок', 'Налаштувати');
    expect(editor().querySelector('.dash-period')?.textContent).toContain('Цей рік');
    const title = editor().querySelector<HTMLInputElement>('#card-title')!;
    title.value = 'Рік';
    title.dispatchEvent(new Event('input'));
    await click(button('Готово', editor()));
    await click(button('Зберегти'));
    expect(b.state.dashboards![0]!.cards[0]).toMatchObject({
      title: 'Рік',
      content: { filter: { period: 'this-year' } },
    });
    expect(head('Рік')).toContain('Минулий місяць');
    expect(params().get('period')).toBe('last-month');
  });

  it('Setting up a card to keep its period', async () => {
    const b = books();
    await openWith(b, [
      netWorthTrend({}, { title: 'Графік' }),
      incomeExpenses({}, { title: 'Витрати й доходи' }),
    ]);
    await edit();
    await cardMenu('Графік', 'Налаштувати');
    const check = () => editor().querySelector<HTMLInputElement>('.check-row input[type=checkbox]');
    const label = Array.from(editor().querySelectorAll('.check-row')).find((r) =>
      r.textContent?.includes('Залишати власний період і крок'),
    )!;
    const box = label.querySelector('input')!;
    expect(check()).toBeTruthy();
    expect(box.checked).toBe(false);
    expect(editor().textContent).toContain(
      'Картка показуватиме 12 місяців, навіть коли для дашборду вибрано інший період.',
    );
    await click(box);
    await click(button('Готово', editor()));
    await click(button('Зберегти'));
    expect(b.state.dashboards![0]!.cards[0]!.content).toMatchObject({ ownPeriod: true });
    expect(b.state.dashboards![0]!.cards[1]!.content).not.toHaveProperty('ownPeriod');
    await open();
    await pick('Період', 'Минулий місяць');
    expect(head('Графік')).toContain('12 місяців');
    expect(cardOf('Графік').querySelector('.pill')?.textContent?.trim()).toBe('власний період');
    expect(head('Витрати й доходи')).toContain('Минулий місяць');
  });

  it('offers to keep the period of «Операції» once it has one', async () => {
    await openWith(books(), [
      entriesCard({}, { title: 'Усі' }),
      entriesCard({ filter: entriesFilter({ period: 'this-month' }) }, { title: 'Місяць' }),
    ]);
    await edit();
    await cardMenu('Усі', 'Налаштувати');
    expect(editor().textContent).not.toContain('Залишати власний період');
    await click(button('Скасувати', editor()));
    await cardMenu('Місяць', 'Налаштувати');
    expect(editor().textContent).toContain('Залишати власний період');
    expect(editor().textContent).not.toContain('Залишати власний період і крок');
  });
});
