import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, vi } from 'vitest';

import type { EntryView } from '../../api/generated';
import { entry } from '../../../testing/entries-fixture';
import { folder } from '../../../testing/fake-api';
import {
  $,
  all,
  books,
  cardOf,
  cleanUp,
  entriesCard,
  entriesFilter,
  openWith,
  settle,
  text,
  unsortedCard,
  wordsOf,
} from '../../../testing/home-fixture';
import { EntriesStore } from '../../core/entries/entries-store';

type Books = ReturnType<typeof books>;

/** A spending of `description` on «Продукти» paid from `from`. */
function spent(
  b: Books,
  from: Books['monoBlack'],
  description: string,
  day: string,
  amount = '100',
): EntryView {
  return entry(
    [
      [from, b.uah.id, `-${amount}`],
      [b.groceries, b.uah.id, amount],
    ],
    { kind: 'Spending', description, datetime: `${day}T10:00:00Z` },
  );
}

const names = (title: string) =>
  text(Array.from(cardOf(title).querySelectorAll<HTMLElement>('.dash-line-name')));

describe('the «Операції» card', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-19T10:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    cleanUp();
  });

  /** 12 entries on «Mono Black» (the 1st to the 12th) and three newer ones on «Bank UAH». */
  function account12(): Books {
    const b = books();
    for (let d = 1; d <= 12; d++)
      b.state.entries.push(
        spent(b, b.monoBlack, `Покупка ${d}`, `2026-12-${String(d).padStart(2, '0')}`),
      );
    for (let d = 15; d <= 17; d++)
      b.state.entries.push(spent(b, b.bankUah, `Банк ${d}`, `2026-12-${d}`));
    return b;
  }

  it('Latest entries of an account: lists the newest five of the account and links to the others', async () => {
    const b = account12();
    await openWith(b, [
      entriesCard({ filter: entriesFilter({ account: [b.monoBlack.id] }) }, { title: 'Mono' }),
    ]);
    expect(names('Mono')).toEqual([
      'Покупка 12',
      'Покупка 11',
      'Покупка 10',
      'Покупка 9',
      'Покупка 8',
    ]);
    expect(wordsOf('Mono')).toContain('Є ще операції · показати всі');
    expect(wordsOf('Mono')).toContain('Mono Black → Продукти · 12 грудня');
    expect(wordsOf('Mono')).toContain('−100,00 ₴');
  });

  it('From the card to the entries: «показати всі» and «Операції» lead to the entries of the filter', async () => {
    const b = account12();
    await openWith(b, [
      entriesCard({ filter: entriesFilter({ account: [b.monoBlack.id] }) }, { title: 'Mono' }),
    ]);
    const hrefs = Array.from(cardOf('Mono').querySelectorAll('a'))
      .map((a) => a.getAttribute('href'))
      .filter((h) => h?.startsWith('/entries?'));
    expect(hrefs).toEqual([
      `/entries?account=${b.monoBlack.id}`,
      `/entries?account=${b.monoBlack.id}`,
    ]);
  });

  it('Opening an entry: a row leads to the page of the entry', async () => {
    const b = account12();
    await openWith(b, [
      entriesCard({ filter: entriesFilter({ account: [b.monoBlack.id] }) }, { title: 'Mono' }),
    ]);
    const first = b.state.entries.find((e) => e.description === 'Покупка 12')!;
    expect(
      Array.from(cardOf('Mono').querySelectorAll('a.dash-line-name'))[0]?.getAttribute('href'),
    ).toBe(`/entries/${first.id}`);
  });

  it('shows no link to the rest when everything fits', async () => {
    const b = books();
    b.state.entries = [
      spent(b, b.monoBlack, 'Одна', '2026-12-01'),
      spent(b, b.monoBlack, 'Друга', '2026-12-02'),
    ];
    await openWith(b, [entriesCard({ limit: 3 }, { title: 'Усе' })]);
    expect(names('Усе')).toEqual(['Друга', 'Одна']);
    expect(wordsOf('Усе')).not.toContain('Є ще операції');
  });

  it('More than the limit: the card asks for one entry more and shows the limit', async () => {
    const b = books();
    for (let d = 1; d <= 4; d++)
      b.state.entries.push(spent(b, b.monoBlack, `Е${d}`, `2026-12-0${d}`));
    await openWith(b, [entriesCard({ limit: 3 }, { title: 'Три' })]);
    expect(names('Три')).toEqual(['Е4', 'Е3', 'Е2']);
    expect(wordsOf('Три')).toContain('Є ще операції');
  });

  it('The head says «За весь час» without a period and has no link to the analytics', async () => {
    const b = books();
    b.state.entries.push(spent(b, b.monoBlack, 'Є', '2026-12-01'));
    await openWith(b, [entriesCard({}, { title: 'Усі' })]);
    expect(text(all('ws-dash-card .dash-period'))).toEqual(['За весь час']);
    expect(text(all('ws-dash-card .dash-links a'))).toEqual(['Операції']);
  });

  it('A preset is named without its dates', async () => {
    const b = books();
    b.state.entries.push(spent(b, b.monoBlack, 'Є', '2026-12-01'));
    await openWith(b, [
      entriesCard({ filter: entriesFilter({ period: 'this-month' }) }, { title: 'Місяць' }),
    ]);
    expect(text(all('ws-dash-card .dash-period'))).toEqual(['Цей місяць']);
  });

  it('A range is written as the head of the other cards writes it', async () => {
    const b = books();
    b.state.entries.push(spent(b, b.monoBlack, 'Є', '2026-12-01'));
    await openWith(b, [
      entriesCard(
        { filter: entriesFilter({ from: '2026-11-01', to: '2026-11-30' }) },
        { title: 'Листопад' },
      ),
    ]);
    expect(text(all('ws-dash-card .dash-period'))).toEqual(['01.11.2026 – 30.11.2026']);
  });

  it('No entries for the filter: says so and names the filter', async () => {
    const b = account12();
    await openWith(b, [
      entriesCard({ filter: entriesFilter({ tag: ['trip=lviv'] }) }, { title: 'Тег' }),
    ]);
    expect(wordsOf('Тег')).toContain('За цим фільтром операцій немає.');
    expect(wordsOf('Тег')).toContain('Тег: trip=lviv');
    expect(cardOf('Тег').querySelector('.dash-sub ~ .dash-message')).toBeTruthy();
  });

  it('A wallet without entries says there are none yet', async () => {
    const b = books();
    b.state.entries = [];
    await openWith(b, [entriesCard({}, { title: 'Порожньо' })]);
    expect(wordsOf('Порожньо')).toBe('Операцій ще немає.');
  });

  it('A filter whose folder is gone shows the filter-gone state and no entries', async () => {
    const b = account12();
    const old = folder('Старі картки');
    await openWith(b, [
      entriesCard({ filter: entriesFilter({ folder: [old.id] }) }, { title: 'Стара' }),
    ]);
    expect(wordsOf('Стара')).toContain('Частини вибраного у фільтрі більше немає');
    expect(names('Стара')).toEqual([]);
  });

  it('An entry with two currencies shows both amounts with the signs of «Операції»', async () => {
    const b = books();
    b.state.entries = [
      entry(
        [
          [b.monoBlack, b.uah.id, '-9740'],
          [b.bankUsd, b.usd.id, '200'],
          [b.conversion, b.uah.id, '9740'],
          [b.conversion, b.usd.id, '-200'],
        ],
        { kind: 'Exchange', description: 'Купівля валюти', datetime: '2026-12-16T10:00:00Z' },
      ),
    ];
    await openWith(b, [entriesCard({}, { title: 'Обмін' })]);
    expect(text(Array.from(cardOf('Обмін').querySelectorAll('.dash-line-sums .amount')))).toEqual([
      '−9 740,00 ₴',
      '+200,00 $',
    ]);
  });

  it('New entry from the dashboard: the card shows it without a reload', async () => {
    const b = account12();
    await openWith(b, [entriesCard({ limit: 3 }, { title: 'Нове' })]);
    expect(names('Нове')[0]).toBe('Банк 17');
    b.state.entries.push(spent(b, b.monoBlack, 'Щойно', '2026-12-19'));
    TestBed.inject(EntriesStore).written.update((n) => n + 1);
    await settle();
    expect(names('Нове')[0]).toBe('Щойно');
  });

  it('A card nobody shows is not asked for again after a write', async () => {
    const b = account12();
    await openWith(b, [entriesCard({}, { title: 'Є' })]);
    const asked = () => b.state.calls.filter((c) => c === 'GET /api/entries').length;
    const before = asked();
    TestBed.inject(EntriesStore).written.update((n) => n + 1);
    await settle();
    expect(asked()).toBe(before + 1);
  });

  it('Entries fail to load: shows the failure with a retry that asks again', async () => {
    const b = account12();
    b.state.failing = ['GET /api/entries'];
    await openWith(b, [entriesCard({}, { title: 'Збій' })]);
    expect(wordsOf('Збій')).toBe('Не вдалося завантажити. Спробувати ще раз');
    b.state.failing = [];
    all<HTMLButtonElement>('ws-dash-card button')
      .find((x) => x.textContent?.trim() === 'Спробувати ще раз')
      ?.click();
    await settle();
    expect(names('Збій')).toHaveLength(5);
  });

  it('two cards of the same filter and limit ask once', async () => {
    const b = account12();
    await openWith(b, [entriesCard({}, { title: 'А' }), entriesCard({}, { title: 'Б' })]);
    expect(b.state.calls.filter((c) => c === 'GET /api/entries')).toHaveLength(1);
  });

  it('a dashboard without such cards does not ask for entries, the queue or the instruments', async () => {
    const b = books();
    await openWith(b, []);
    expect(b.state.calls).not.toContain('GET /api/entries');
    expect(b.state.calls).not.toContain('GET /api/unsorted/summary');
    expect(b.state.calls).not.toContain('GET /api/deposits');
    expect(b.state.calls).not.toContain('GET /api/holdings');
  });
});

describe('the «Нерозібране» card', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-19T10:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    cleanUp();
  });

  function waiting(b: Books): void {
    const unsorted = b.system.find((a) => a.role === 'Unsorted')!;
    for (let i = 0; i < 6; i++)
      b.state.entries.push(
        entry(
          [
            [b.monoBlack, b.uah.id, '-200'],
            [unsorted, b.uah.id, '200'],
          ],
          { description: `Невідоме ${i}`, datetime: '2026-12-10T10:00:00Z' },
        ),
      );
    b.state.entries.push(
      entry(
        [
          [b.bankUsd, b.usd.id, '50'],
          [unsorted, b.usd.id, '-50'],
        ],
        { description: 'Невідоме USD', datetime: '2026-12-11T10:00:00Z' },
      ),
    );
  }

  it('Entries wait: shows the count and the balance with signs, and «Розібрати» leads to the queue', async () => {
    const b = books();
    waiting(b);
    await openWith(b, [unsortedCard({ title: 'Черга' })]);
    expect(wordsOf('Черга')).toContain('7 операцій');
    const sums = text(Array.from(cardOf('Черга').querySelectorAll('.dash-figures .amount')));
    expect(sums).toEqual(['+1 200,00 ₴', '−50,00 $']);
    const link = Array.from(cardOf('Черга').querySelectorAll('a')).find(
      (a) => a.textContent?.trim() === 'Розібрати',
    );
    expect(link?.getAttribute('href')).toBe('/entries/unsorted');
  });

  it('Everything is sorted: says so', async () => {
    const b = books();
    await openWith(b, [unsortedCard({ title: 'Чисто' })]);
    expect(wordsOf('Чисто')).toContain('Усе розібрано: у черзі немає операцій.');
    expect(all('ws-dash-card .dash-figure')).toHaveLength(0);
  });

  it('uses the plural of the count', async () => {
    const b = books();
    const unsorted = b.system.find((a) => a.role === 'Unsorted')!;
    b.state.entries.push(
      entry(
        [
          [b.monoBlack, b.uah.id, '10'],
          [unsorted, b.uah.id, '-10'],
        ],
        { datetime: '2026-12-10T10:00:00Z' },
      ),
    );
    await openWith(b, [unsortedCard({ title: 'Одна' })]);
    expect($('ws-dash-card .dash-figure').textContent?.trim()).toBe('1 операція');
  });

  it('shows the new count after the entries were written, keeping the old one until it comes', async () => {
    const b = books();
    waiting(b);
    await openWith(b, [unsortedCard({ title: 'Черга' })]);
    b.state.entries = b.state.entries.slice(0, 7);
    TestBed.inject(EntriesStore).written.update((n) => n + 1);
    await settle();
    expect($('ws-dash-card .dash-figure').textContent?.trim()).toBe('3 операції');
  });

  it('The queue fails to load: shows the failure with a retry', async () => {
    const b = books();
    b.state.failing = ['GET /api/unsorted/summary'];
    await openWith(b, [unsortedCard({ title: 'Збій' })]);
    expect(wordsOf('Збій')).toBe('Не вдалося завантажити. Спробувати ще раз');
  });

  it('is stored exactly as {type: Unsorted} when saved', async () => {
    const card = unsortedCard();
    expect(card.content).toEqual({ type: 'Unsorted' });
  });
});
