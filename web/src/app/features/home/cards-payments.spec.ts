import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, vi } from 'vitest';

import type { AccountId, SubjectView } from '../../api/generated';
import { asset, folder, folders, walletAsset, walletAssets } from '../../../testing/fake-api';
import { bondTerms, part, payment, paymentOf, settings } from '../../../testing/fake-holdings';
import { period, terms } from '../../../testing/fake-deposits';
import { subject, subjects } from '../../../testing/fake-subjects';
import {
  $,
  all,
  books,
  cardOf,
  cleanUp,
  openWith,
  paymentsCard,
  settle,
  wordsIn,
  wordsOf,
} from '../../../testing/home-fixture';
import { EntriesStore } from '../../core/entries/entries-store';

type Books = ReturnType<typeof books>;

/** «Депозит Mono» (or another) on «Mono Black» with the given periods; it has no term unless `term` says. */
function deposit(
  b: Books,
  name: string,
  periods: ReturnType<typeof period>[],
  more: Parameters<typeof terms>[1] = {},
): SubjectView {
  const s = subject(name, { link: { type: 'Account', account: b.monoBlack.id }, kind: 'Deposit' });
  b.state.subjects = subjects(...b.state.subjects, s);
  b.state.deposits = [
    ...(b.state.deposits ?? []),
    terms(s, {
      asset: b.uah.id,
      term: null,
      autoRenew: false,
      incomeAccount: b.salary.id,
      ...more,
    }),
  ];
  b.state.schedules = { ...b.state.schedules, [s.id]: periods };
  return s;
}

/** A bond subject with its asset and terms (face 1 000 UAH), held in 30 units on the broker account. */
function bond(
  b: Books,
  name: string,
  ticker: string,
  payments: ReturnType<typeof payment>[],
  more: { maturesOn?: string; units?: string; folder?: SubjectView['folder'] } = {},
): SubjectView {
  const a = asset(ticker, name, 'Bond', { scale: 0 });
  b.state.assets.push(a);
  b.state.walletAssets = walletAssets(...b.state.walletAssets, walletAsset(a));
  const s = subject(name, {
    link: { type: 'Asset', asset: a.id },
    kind: 'Bond',
    folder: more.folder ?? null,
  });
  b.state.subjects = subjects(...b.state.subjects, s);
  b.state.holdings = [...(b.state.holdings ?? []), settings(s, { incomeAccount: b.salary.id })];
  b.state.bondTerms = [
    ...(b.state.bondTerms ?? []),
    bondTerms(a.id, b.uah.id, { maturesOn: more.maturesOn ?? '2030-01-10' }),
  ];
  b.state.holdingSchedules = {
    ...b.state.holdingSchedules,
    [s.id]: { units: more.units ?? '30', payments },
  };
  return s;
}

/** A fund subject that announced `payments`. */
function fund(
  b: Books,
  name: string,
  ticker: string,
  payments: ReturnType<typeof payment>[],
): SubjectView {
  const a = asset(ticker, name, 'Fund', { scale: 2 });
  b.state.assets.push(a);
  b.state.walletAssets = walletAssets(...b.state.walletAssets, walletAsset(a));
  const s = subject(name, { link: { type: 'Asset', asset: a.id }, kind: 'Fund' });
  b.state.subjects = subjects(...b.state.subjects, s);
  b.state.holdings = [...(b.state.holdings ?? []), settings(s, { incomeAccount: b.salary.id })];
  b.state.distributions = [
    ...(b.state.distributions ?? []),
    {
      asset: a.id,
      frequency: 'Monthly',
      payments: [{ payDate: '2026-12-20', amount: '9.46', asset: b.uah.id }],
    },
  ];
  b.state.holdingSchedules = { ...b.state.holdingSchedules, [s.id]: { units: '100', payments } };
  return s;
}

const coupon = (
  b: Books,
  date: string,
  status: 'Due' | 'Upcoming',
  more: Parameters<typeof payment>[4] = {},
) => payment(date, 'Coupon', status, b.uah.id, more);

const rows = (title: string) =>
  Array.from(cardOf(title).querySelectorAll<HTMLElement>('.dash-line')).map(wordsIn);
const groups = () =>
  Array.from(document.querySelectorAll<HTMLElement>('ws-dash-card .dash-group')).map(wordsIn);

describe('the «Найближчі виплати» card', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-19T10:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    cleanUp();
  });

  it('Due and upcoming: shows what is to record with its age, then what is ahead with forecasts marked', async () => {
    const b = books();
    deposit(b, 'Депозит Mono', [
      period('2026-11-06', '2026-12-06', 'Due', { net: '109.87', gross: '109.87' }),
    ]);
    bond(b, 'ОВДП 238968', 'UA238968', [coupon(b, '2027-01-10', 'Upcoming')]);
    fund(b, 'Inzhur REIT', 'INZ', [
      {
        ...payment('2027-01-20', 'Distribution', 'Upcoming', b.uah.id, {
          net: '946',
          gross: '946',
        }),
        forecast: true,
      },
    ]);
    await openWith(b, [paymentsCard({}, { title: 'Виплати' })]);
    expect(wordsOf('Виплати')).toContain('Найближчі 90 днів Інструменти');
    expect(wordsOf('Виплати')).toContain('До запису 1');
    expect(rows('Виплати')).toEqual([
      'Депозит Mono нарахування · 6 грудня, 13 днів тому 109,87 ₴',
      'ОВДП 238968 купон · 10 січня 2027 2 485,50 ₴',
      'Inzhur REIT виплата · 20 січня 2027 946,00 ₴ прогноз',
    ]);
    expect(groups()).toEqual(['До запису 1', 'Попереду']);
    const link = Array.from(cardOf('Виплати').querySelectorAll('.dash-links a'));
    expect(link.map((a) => a.getAttribute('href'))).toEqual(['/subjects/instruments']);
  });

  it('More than the limit: shows what is due, the nearest ahead, and how many are left', async () => {
    const b = books();
    deposit(b, 'Депозит Mono', [
      period('2026-10-06', '2026-11-06', 'Due', { net: '112.40' }),
      period('2026-11-06', '2026-12-06', 'Due', { net: '109.87' }),
    ]);
    bond(b, 'ОВДП 238968', 'UA238968', [
      coupon(b, '2026-12-10', 'Due'),
      coupon(b, '2026-12-19', 'Due', { net: '828.50' }),
      coupon(b, '2027-01-10', 'Upcoming'),
    ]);
    bond(b, 'ОВДП 231010', 'UA231010', [coupon(b, '2027-01-12', 'Upcoming')]);
    bond(b, 'ОВДП 240101', 'UA240101', [coupon(b, '2027-01-15', 'Upcoming')]);
    await openWith(b, [paymentsCard({ limit: 5 }, { title: 'Багато' })]);
    expect(rows('Багато')).toHaveLength(5);
    expect(wordsOf('Багато')).toContain('До запису 4');
    expect(groups()).toEqual(['До запису 4', 'Попереду']);
    expect(rows('Багато')[3]).toContain('купон · 19 грудня, сьогодні');
    expect(rows('Багато')[4]).toContain('ОВДП 238968 купон · 10 січня 2027');
    expect(wordsOf('Багато')).toContain('Ще 2 виплати · показати всі');
  });

  it('Partly recorded payment: shows the net of the part still due', async () => {
    const b = books();
    const recorded = part('Recorded', { net: '1657.00', gross: '1657.00' });
    const open = part('Due', { net: '828.50', gross: '828.50', account: '1' as AccountId });
    bond(b, 'ОВДП 238968', 'UA238968', [
      paymentOf({ date: '2026-12-10', type: 'Coupon', asset: b.uah.id, forecast: false }, [
        recorded,
        open,
      ]),
    ]);
    await openWith(b, [paymentsCard({}, { title: 'Частина' })]);
    expect(rows('Частина')).toEqual(['ОВДП 238968 купон · 10 грудня, 9 днів тому 828,50 ₴']);
  });

  it('Coupon and redemption on one day: shows both, the redemption as units times the face value', async () => {
    const b = books();
    bond(
      b,
      'ОВДП 238968',
      'UA238968',
      [
        coupon(b, '2027-02-10', 'Upcoming'),
        payment('2027-02-10', 'Redemption', 'Upcoming', b.uah.id),
      ],
      { maturesOn: '2027-02-10' },
    );
    await openWith(b, [paymentsCard({}, { title: 'Один день' })]);
    expect(rows('Один день')).toEqual([
      'ОВДП 238968 купон · 10 лютого 2027 2 485,50 ₴',
      'ОВДП 238968 погашення · 10 лютого 2027 30 000,00 ₴',
    ]);
  });

  it('A redemption that is the next payment is one row with its net', async () => {
    const b = books();
    bond(
      b,
      'ОВДП 231010',
      'UA231010',
      [payment('2027-02-10', 'Redemption', 'Upcoming', b.uah.id)],
      {
        maturesOn: '2027-02-10',
      },
    );
    await openWith(b, [paymentsCard({}, { title: 'Погашення' })]);
    expect(rows('Погашення')).toEqual(['ОВДП 231010 погашення · 10 лютого 2027 30 000,00 ₴']);
  });

  it('A bond that is no longer held has no redemption', async () => {
    const b = books();
    bond(b, 'ОВДП 231010', 'UA231010', [coupon(b, '2027-01-10', 'Upcoming', { net: '0' })], {
      maturesOn: '2027-02-10',
      units: '0',
    });
    await openWith(b, [paymentsCard({}, { title: 'Нічого' })]);
    expect(wordsOf('Нічого')).toContain('Найближчі 90 днів виплат немає.');
  });

  it('The end of a deposit term has no amount and says it renews', async () => {
    const b = books();
    deposit(
      b,
      'Депозит Privat',
      [period('2026-12-02', '2027-01-02', 'Upcoming', { net: '99.00' })],
      {
        openedOn: '2026-02-02',
        term: { count: 12, unit: 'Month' },
        autoRenew: true,
      },
    );
    await openWith(b, [paymentsCard({}, { title: 'Строк' })]);
    expect(rows('Строк')).toEqual([
      'Депозит Privat нарахування · 2 січня 2027 99,00 ₴ прогноз',
      'Депозит Privat завершення строку, пролонгується · 2 лютого 2027',
    ]);
  });

  it('An accrual that is not known is said to be unknown, never zero', async () => {
    const b = books();
    deposit(b, 'Накопичення', [
      period('2026-11-10', '2026-12-10', 'Due', { net: null, gross: null }),
    ]);
    await openWith(b, [paymentsCard({}, { title: 'Невідомо' })]);
    expect(rows('Невідомо')).toEqual([
      'Накопичення нарахування · 10 грудня, 9 днів тому сума невідома',
    ]);
  });

  it('Nothing soon: says so and names the date of the next payment', async () => {
    const b = books();
    bond(b, 'ОВДП 238968', 'UA238968', [coupon(b, '2027-06-10', 'Upcoming')]);
    await openWith(b, [paymentsCard({ days: 30 }, { title: 'Тихо' })]);
    expect(wordsOf('Тихо')).toContain('Найближчі 30 днів виплат немає. Наступна — 10 червня 2027.');
    expect(cardOf('Тихо').querySelector('.dash-sub ~ .dash-message')).toBeTruthy();
  });

  it('Chosen folder of subjects: shows only the payments of its bonds', async () => {
    const b = books();
    const bonds = folder('ОВДП', null, { kind: 'Subjects' });
    b.state.folders = folders(...b.state.folders, bonds);
    deposit(b, 'Депозит Mono', [period('2026-11-06', '2026-12-06', 'Due', { net: '109.87' })]);
    bond(b, 'ОВДП 238968', 'UA238968', [coupon(b, '2027-01-10', 'Upcoming')], { folder: bonds.id });
    bond(b, 'ОВДП 231010', 'UA231010', [coupon(b, '2027-01-12', 'Upcoming')], { folder: bonds.id });
    await openWith(b, [paymentsCard({ folders: [bonds.id] }, { title: 'Папка' })]);
    expect(rows('Папка')).toEqual([
      'ОВДП 238968 купон · 10 січня 2027 2 485,50 ₴',
      'ОВДП 231010 купон · 12 січня 2027 2 485,50 ₴',
    ]);
    expect(wordsOf('Папка')).toContain("Об'єкти: ОВДП");
    expect(wordsOf('Папка')).not.toContain('До запису');
  });

  it('Chosen subjects that are gone: says so instead of showing everything', async () => {
    const b = books();
    deposit(b, 'Депозит Mono', [period('2026-11-06', '2026-12-06', 'Due', { net: '109.87' })]);
    await openWith(b, [paymentsCard({ subjects: ['999999' as never] }, { title: 'Зникло' })]);
    expect(wordsOf('Зникло')).toContain('Вибраних об’єктів і папок більше немає.');
    expect(rows('Зникло')).toEqual([]);
  });

  it('No deposits and holdings among the chosen: says that', async () => {
    const b = books();
    deposit(b, 'Депозит Mono', [period('2026-11-06', '2026-12-06', 'Due', { net: '109.87' })]);
    await openWith(b, [paymentsCard({ subjects: [b.flat.id] }, { title: 'Квартира' })]);
    expect(wordsOf('Квартира')).toContain(
      'Серед вибраного немає депозитів, облігацій, фондів чи акцій.',
    );
  });

  it('A wallet without instruments says so', async () => {
    const b = books();
    await openWith(b, [paymentsCard({}, { title: 'Порожньо' })]);
    expect(wordsOf('Порожньо')).toContain('Депозитів, облігацій, фондів і акцій ще немає.');
  });

  it('Archived subjects are left out', async () => {
    const b = books();
    const s = deposit(b, 'Старий', [period('2026-11-06', '2026-12-06', 'Due', { net: '10' })]);
    b.state.subjects = b.state.subjects.map((x) => (x.id === s.id ? { ...x, isActive: false } : x));
    deposit(b, 'Живий', [period('2026-11-06', '2026-12-06', 'Due', { net: '20' })]);
    await openWith(b, [paymentsCard({}, { title: 'Живі' })]);
    expect(rows('Живі')).toEqual(['Живий нарахування · 6 грудня, 13 днів тому 20,00 ₴']);
  });

  it('Deposits fail to load: shows the failure with a retry that asks only for the deposits', async () => {
    const b = books();
    bond(b, 'ОВДП 238968', 'UA238968', [coupon(b, '2027-01-10', 'Upcoming')]);
    b.state.failing = ['GET /api/deposits'];
    await openWith(b, [paymentsCard({}, { title: 'Збій' })]);
    expect(wordsOf('Збій')).toBe('Не вдалося завантажити. Спробувати ще раз');
    const holdingsBefore = b.state.calls.filter((c) => c === 'GET /api/holdings').length;
    b.state.failing = [];
    all<HTMLButtonElement>('ws-dash-card button')
      .find((x) => x.textContent?.trim() === 'Спробувати ще раз')
      ?.click();
    await settle();
    expect(rows('Збій')).toEqual(['ОВДП 238968 купон · 10 січня 2027 2 485,50 ₴']);
    expect(b.state.calls.filter((c) => c === 'GET /api/holdings')).toHaveLength(holdingsBefore);
  });

  it('A refresh that fails shows the failure instead of the old payments, and the retry brings the new ones', async () => {
    const b = books();
    const s = deposit(b, 'Депозит Mono', [
      period('2026-11-06', '2026-12-06', 'Due', { net: '109.87' }),
    ]);
    await openWith(b, [paymentsCard({}, { title: 'Оновлення' })]);
    b.state.schedules = { [s.id]: [] };
    b.state.failing = ['GET /api/deposits'];
    TestBed.inject(EntriesStore).written.update((n) => n + 1);
    await settle();
    expect(wordsOf('Оновлення')).toBe('Не вдалося завантажити. Спробувати ще раз');
    b.state.failing = [];
    all<HTMLButtonElement>('ws-dash-card button')
      .find((x) => x.textContent?.trim() === 'Спробувати ще раз')
      ?.click();
    await settle();
    expect(wordsOf('Оновлення')).toContain('виплат немає');
  });

  it('Subjects fail to load: the retry asks for them', async () => {
    const b = books();
    bond(b, 'ОВДП 238968', 'UA238968', [coupon(b, '2027-01-10', 'Upcoming')]);
    b.state.failing = ['GET /api/subjects'];
    await openWith(b, [paymentsCard({}, { title: 'Об’єкти' })]);
    expect(wordsOf('Об’єкти')).toBe('Не вдалося завантажити. Спробувати ще раз');
    b.state.failing = [];
    all<HTMLButtonElement>('ws-dash-card button')
      .find((x) => x.textContent?.trim() === 'Спробувати ще раз')
      ?.click();
    await settle();
    expect(rows('Об’єкти')).toEqual(['ОВДП 238968 купон · 10 січня 2027 2 485,50 ₴']);
  });

  it('Recorded payment: a payment recorded elsewhere leaves «До запису» when entries were written', async () => {
    const b = books();
    const s = deposit(b, 'Депозит Mono', [
      period('2026-11-06', '2026-12-06', 'Due', { net: '109.87' }),
    ]);
    await openWith(b, [paymentsCard({}, { title: 'Запис' })]);
    expect(wordsOf('Запис')).toContain('До запису 1');
    b.state.schedules = {
      [s.id]: [period('2026-11-06', '2026-12-06', 'Recorded', { net: '109.87' })],
    };
    TestBed.inject(EntriesStore).written.update((n) => n + 1);
    await settle();
    expect(wordsOf('Запис')).not.toContain('До запису');
  });

  it('asks for the deposits and holdings once for two cards', async () => {
    const b = books();
    bond(b, 'ОВДП 238968', 'UA238968', [coupon(b, '2027-01-10', 'Upcoming')]);
    await openWith(b, [
      paymentsCard({}, { title: 'А' }),
      paymentsCard({ days: 30 }, { title: 'Б' }),
    ]);
    expect(b.state.calls.filter((c) => c === 'GET /api/deposits')).toHaveLength(1);
    expect(b.state.calls.filter((c) => c === 'GET /api/holdings')).toHaveLength(1);
  });

  it('a link leads to the subject', async () => {
    const b = books();
    const s = bond(b, 'ОВДП 238968', 'UA238968', [coupon(b, '2027-01-10', 'Upcoming')]);
    await openWith(b, [paymentsCard({}, { title: 'Лінк' })]);
    expect($('ws-dash-card a.dash-line-name').getAttribute('href')).toBe(`/subjects/${s.id}`);
  });
});
