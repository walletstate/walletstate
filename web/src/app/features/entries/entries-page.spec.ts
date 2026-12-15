import {
  $,
  all,
  button,
  choose,
  dialog,
  entry,
  fill,
  ledger,
  submitDialog,
  text,
  toasts,
} from '../../../testing/entries-fixture';
import { TestBed } from '@angular/core/testing';

import { cleanUp, settle, startApp } from '../../../testing/test-app';

const titles = () => text(all('.scroll-area .row-title'));

describe('«Операції»', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    cleanUp();
  });

  const browserIn = (zone: string) =>
    vi
      .spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
      .mockReturnValue({ timeZone: zone } as Intl.ResolvedDateTimeFormatOptions);

  it('shows times in the wallet’s zone, not the browser’s', async () => {
    browserIn('Europe/Lisbon');
    const { state } = ledger((f) => [
      entry(
        [
          [f.monoBlack, f.uah.id, '-5'],
          [f.groceries, f.uah.id, '5'],
        ],
        { kind: 'Spending', description: 'Пізня', datetime: '2026-03-05T23:30:00Z' },
      ),
    ]);
    state.zone = 'Europe/Kyiv';
    await startApp(state, '/entries');
    expect(text(all('.scroll-area h2'))[0]).toContain('6 березня');
    expect(text(all('.scroll-area .row-sub'))[0]).toMatch(/01:30$/);
    state.zone = 'Europe/Lisbon';
    cleanUp();
    TestBed.resetTestingModule();
    await startApp(state, '/entries');
    expect(text(all('.scroll-area h2'))[0]).toContain('5 березня');
    expect(text(all('.scroll-area .row-sub'))[0]).toMatch(/23:30$/);
  });

  it('defaults «Нова операція» to now in the wallet’s zone', async () => {
    browserIn('Europe/Lisbon');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-03-05T23:30:00Z'));
    const { state } = ledger();
    state.zone = 'Europe/Kyiv';
    await startApp(state, '/entries');
    $<HTMLButtonElement>('.topbar .new-entry').click();
    await settle();
    expect($<HTMLInputElement>('#entry-datetime').value).toBe('2026-03-06T01:30');
  });

  it('shows the empty state, which offers «Нова операція»', async () => {
    const { state } = ledger();
    await startApp(state, '/entries');
    expect($('.empty h3').textContent).toBe('Операцій ще немає');
    $('.empty button').click();
    await settle();
    expect(dialog().querySelector('h2')?.textContent).toBe('Нова операція');
  });

  it('lists entries newest first, grouped by day, with the money each moved', async () => {
    const { state } = ledger((f) => [
      entry(
        [
          [f.monoBlack, f.uah.id, '-810.74'],
          [f.groceries, f.uah.id, '810.74'],
        ],
        { kind: 'Spending', description: 'Сільпо', datetime: '2026-11-26T12:32:00Z' },
      ),
      entry(
        [
          [f.bankUah, f.uah.id, '-91900'],
          [f.conversion, f.uah.id, '91800'],
          [f.conversion, f.usd.id, '-2000'],
          [f.bankUsd, f.usd.id, '2000'],
          [f.commission, f.uah.id, '100'],
        ],
        { kind: 'Exchange', datetime: '2026-11-26T09:05:00Z' },
      ),
      entry(
        [
          [f.salary, f.uah.id, '-62400'],
          [f.bankUah, f.uah.id, '62400'],
        ],
        { kind: 'Income', description: 'Зарплата', datetime: '2020-03-05T15:00:00Z' },
      ),
    ]);
    await startApp(state, '/entries');
    expect(titles()).toEqual(['Сільпо', 'Обмін', 'Зарплата']);
    const rows = all('.scroll-area .row');
    expect(text([rows[0]!.querySelector<HTMLElement>('.row-sub')!])).toEqual([
      'Витрата · Mono Black → Продукти · 14:32',
    ]);
    expect(text(Array.from(rows[0]!.querySelectorAll<HTMLElement>('.amount')))).toEqual([
      '−810,74 ₴',
    ]);
    expect(text(Array.from(rows[1]!.querySelectorAll<HTMLElement>('.amount')))).toEqual([
      '−91 900,00 ₴',
      '+2 000,00 $',
    ]);
    expect(rows[1]!.querySelector('.amount.amt-pos')?.textContent).toContain('+2');
    expect(rows[2]!.querySelector('.amount.amt-pos')?.textContent).toContain('+62');
    expect(text(all('.scroll-area h2')).length).toBe(2);
    expect(text(all('.scroll-area h2'))[1]).toBe('5 березня 2020 р.');
    expect(rows[0]!.querySelector('a')!.getAttribute('href')).toMatch(/^\/entries\/\d+$/);
  });

  it('loads the next page on «Показати ще»', async () => {
    const { state } = ledger((f) =>
      [1, 2, 3].map((n) =>
        entry(
          [
            [f.monoBlack, f.uah.id, `-${n}`],
            [f.groceries, f.uah.id, `${n}`],
          ],
          { kind: 'Spending', description: `Операція ${n}`, datetime: `2026-11-2${n}T10:00:00Z` },
        ),
      ),
    );
    state.pageSize = 2;
    await startApp(state, '/entries');
    expect(titles()).toEqual(['Операція 3', 'Операція 2']);
    button('Показати ще').click();
    await settle();
    expect(titles()).toEqual(['Операція 3', 'Операція 2', 'Операція 1']);
    expect(all('button').some((b) => b.textContent?.trim() === 'Показати ще')).toBe(false);
  });

  it('records a spending through «Нова операція» and shows it first', async () => {
    const { state } = ledger();
    await startApp(state, '/entries');
    $<HTMLButtonElement>('.topbar .new-entry').click();
    await settle();
    expect(text(all('.cdk-dialog-container [role="tab"]'))).toEqual([
      'Витрата',
      'Дохід',
      'Переказ',
      'Обмін',
      'Розширена',
    ]);
    await choose($('#entry-account'), 'Банки › Mono Black');
    await choose($('#entry-category'), 'Їжа › Продукти');
    await fill('#entry-amount', '810,74');
    await fill('#entry-description', 'Сільпо');
    await submitDialog();
    expect(document.querySelector('.cdk-dialog-container')).toBeNull();
    expect(toasts()).toEqual([['Операцію записано', 'Сільпо']]);
    expect(titles()).toEqual(['Сільпо']);
    expect(state.entries[0]!.postings.map((p) => [p.amount])).toEqual([['-810.74'], ['810.74']]);
    expect(state.entries[0]!.kind).toBe('Spending');
  });

  it('shows what is missing on the fields and sends nothing', async () => {
    const { state } = ledger();
    await startApp(state, '/entries');
    $<HTMLButtonElement>('.topbar .new-entry').click();
    await settle();
    await submitDialog();
    expect(dialog()).toBeTruthy();
    expect(text(all('.cdk-dialog-container .field-error'))).toEqual([
      'Введіть суму.',
      'Оберіть рахунок.',
      'Оберіть категорію.',
    ]);
    expect(state.entries).toHaveLength(0);
  });
});
