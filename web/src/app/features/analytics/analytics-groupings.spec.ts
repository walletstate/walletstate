import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { afterEach, beforeEach, vi } from 'vitest';

import { $, all, button, entry, ledger, text } from '../../../testing/entries-fixture';
import { account, accounts } from '../../../testing/fake-api';
import { subject, subjects } from '../../../testing/fake-subjects';
import { cleanUp, settle, startApp } from '../../../testing/test-app';
import { EntriesStore } from '../../core/entries/entries-store';

const url = () => TestBed.inject(Router).url;
const clean = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim();
const rowsOf = (title: string) =>
  Array.from(
    all('.totals-card')
      .find((c) => c.querySelector('h2')?.textContent === title)
      ?.querySelectorAll('tbody tr') ?? [],
  ).map((tr) => ({
    name: clean(tr.querySelector('th')),
    cells: Array.from(tr.querySelectorAll('td')).map((td) => clean(td)),
    row: tr,
  }));
const total = (title: string) =>
  clean(
    all('.totals-card')
      .find((c) => c.querySelector('h2')?.textContent === title)
      ?.querySelector('tfoot td'),
  );
const radio = (label: string) =>
  must(all<HTMLButtonElement>('.totals-group [role=radio]').find((b) => clean(b) === label));
const must = <T>(value: T | undefined): T => {
  if (value === undefined) throw new Error('missing');
  return value;
};
const pick = async (label: string) => {
  radio(label).click();
  await settle();
};
const requests = (state: { calls: string[] }, kind: string) =>
  state.calls.filter((c) => c === `GET /api/analytics/${kind}`).length;

/**
 * December 2026: groceries paid from Mono Black (1 000) and Bank UAH (500), 300 from both, 200 from a system account,
 * and 400 on the flat; the folders «Банки» and «Їжа».
 */
function books() {
  const f = ledger((f) => {
    const unsorted = must(f.system.find((a) => a.role === 'Unsorted'));
    return [
      entry(
        [
          [f.monoBlack, f.uah.id, '-1000'],
          [f.groceries, f.uah.id, '1000'],
        ],
        { kind: 'Spending', datetime: '2026-12-05T10:00:00Z' },
      ),
      entry(
        [
          [f.bankUah, f.uah.id, '-500'],
          [f.groceries, f.uah.id, '500'],
        ],
        { kind: 'Spending', datetime: '2026-12-06T10:00:00Z' },
      ),
      entry(
        [
          [f.monoBlack, f.uah.id, '-200'],
          [f.bankUah, f.uah.id, '-100'],
          [f.groceries, f.uah.id, '300'],
        ],
        { kind: 'Spending', datetime: '2026-12-07T10:00:00Z' },
      ),
      entry(
        [
          [unsorted, f.uah.id, '-200'],
          [f.groceries, f.uah.id, '200'],
        ],
        { kind: 'Spending', datetime: '2026-12-08T10:00:00Z' },
      ),
      entry(
        [
          [f.monoBlack, f.uah.id, '-400'],
          [f.groceries, f.uah.id, '400', f.flat],
        ],
        { kind: 'Spending', datetime: '2026-12-09T10:00:00Z' },
      ),
    ];
  });
  return f;
}

describe('«Аналітика» by account and by subject', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-13T10:00:00Z'));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    cleanUp();
  });

  it('Spending by account: the folder sums its accounts, the shared and unassigned sums follow, the total is the same', async () => {
    const { state } = books();
    await startApp(state, '/analytics?compare=none');
    expect(radio('Категорії').getAttribute('aria-checked')).toBe('true');
    const byCategory = total('Витрати');
    const summary = clean($('.totals-summary'));
    const categoryCalls = requests(state, 'categories');

    await pick('Рахунки');
    expect(rowsOf('Витрати').map((r) => [r.name, r.cells[0]])).toEqual([
      ['Банки', '1 900,00 ₴'],
      ['Mono Black', '1 400,00 ₴'],
      ['Bank UAH', '500,00 ₴'],
      ['Кілька рахунків', '300,00 ₴'],
      ['Без рахунку', '200,00 ₴'],
    ]);
    const monoBlack = rowsOf('Витрати').find((r) => r.name === 'Mono Black')?.row;
    expect(monoBlack?.querySelector('.totals-icon path')?.getAttribute('d')).toBe('M3 10h18');
    expect(total('Витрати')).toBe(byCategory);
    expect(clean($('.totals-summary'))).toBe(summary);
    expect($('.totals-group .form-note').textContent?.trim()).toBe(
      'Сума належить рахунку, з якого її сплачено або на який вона надійшла.',
    );
    expect(requests(state, 'categories')).toBe(categoryCalls);
    expect(requests(state, 'accounts')).toBeGreaterThan(0);
    expect(url()).toContain('groupBy=accounts');
  });

  it('shows «Кілька рахунків» and the others without a link and the table headings by grouping', async () => {
    const { state } = books();
    await startApp(state, '/analytics?groupBy=accounts');
    const rows = rowsOf('Витрати');
    for (const name of ['Кілька рахунків', 'Без рахунку'])
      expect(rows.find((r) => r.name === name)?.row.querySelectorAll('a').length).toBe(0);
    expect(text(all('.totals-card thead th')).slice(4, 5)).toEqual(['Рахунок']);
  });

  it('Grouping in a link: it is read from the address, kept by the other tab and written back', async () => {
    const { state } = books();
    await startApp(state, '/analytics?groupBy=subjects');
    expect(radio("Об'єкти").getAttribute('aria-checked')).toBe('true');
    expect(rowsOf('Витрати').map((r) => r.name)).toEqual([
      'Нерухомість',
      'Квартира',
      "Без об'єкта",
    ]);
    expect($('.totals-group .form-note').textContent?.trim()).toBe(
      "Сума належить об'єкту, указаному в рядку операції.",
    );

    await pick('Рахунки');
    expect(url()).toContain('groupBy=accounts');
    await pick('Категорії');
    expect(url()).not.toContain('groupBy');
    await pick("Об'єкти");

    all<HTMLAnchorElement>('.tab')
      .find((a) => clean(a) === 'Чиста вартість')
      ?.click();
    await settle();
    expect(url()).toContain('/analytics/net-worth');
    expect(url()).toContain('groupBy=subjects');
    all<HTMLAnchorElement>('.tab')
      .find((a) => clean(a) === 'Доходи й витрати')
      ?.click();
    await settle();
    expect(radio("Об'єкти").getAttribute('aria-checked')).toBe('true');
  });

  it('drops a grouping it does not know from the address and keeps the other parameters', async () => {
    const { state } = books();
    await startApp(state, '/analytics?groupBy=assets&period=this-year&compare=none');
    expect(url()).not.toContain('groupBy');
    expect(url()).toContain('period=this-year');
    expect(radio('Категорії').getAttribute('aria-checked')).toBe('true');
  });

  it('Only the folders: «Згорнути все» leaves the top-level folders, «Розгорнути все» opens them', async () => {
    const { state } = books();
    await startApp(state, '/analytics?groupBy=accounts&compare=none');
    button('Згорнути все').click();
    await settle();
    expect(rowsOf('Витрати').map((r) => r.name)).toEqual([
      'Банки',
      'Кілька рахунків',
      'Без рахунку',
    ]);
    expect(url()).not.toContain('collapse');
    button('Розгорнути все').click();
    await settle();
    expect(rowsOf('Витрати').length).toBe(5);
    expect(all('button').some((b) => clean(b) === 'Згорнути все')).toBe(true);

    await pick('Категорії');
    button('Згорнути все').click();
    await settle();
    expect(rowsOf('Витрати').map((r) => r.name)).toEqual(['Їжа']);
  });

  it('Entries of an account: the account replaces the filter’s accounts, the categories stay', async () => {
    const { state, monoBlack, groceries, uah } = books();
    await startApp(state, `/analytics?groupBy=accounts&category=${groceries.id}&compare=none`);
    const link = rowsOf('Витрати')
      .find((r) => r.name === 'Mono Black')
      ?.row.querySelector('a');
    expect(link?.getAttribute('href')).toBe(
      `/entries?period=this-month&account=${monoBlack.id}&category=${groceries.id}&asset=${uah.id}`,
    );
    expect(link?.getAttribute('aria-label')?.replace(/\s/g, ' ')).toBe(
      'Операції рахунку Mono Black: 1 400,00 ₴, 1–13 грудня 2026',
    );
  });

  it('keeps the filter’s accounts out of the account’s link', async () => {
    const { state, monoBlack, bankUah, uah } = books();
    await startApp(
      state,
      `/analytics?groupBy=accounts&account=${bankUah.id}&account=${monoBlack.id}&compare=none`,
    );
    const link = rowsOf('Витрати')
      .find((r) => r.name === 'Mono Black')
      ?.row.querySelector('a');
    expect(link?.getAttribute('href')).toBe(
      `/entries?period=this-month&account=${monoBlack.id}&asset=${uah.id}`,
    );
  });

  it('Wallet without subjects: «Без об’єкта» alone with the sums of the total, and nothing to collapse', async () => {
    const f = ledger((f) => [
      entry(
        [
          [f.monoBlack, f.uah.id, '-700'],
          [f.groceries, f.uah.id, '700'],
        ],
        { kind: 'Spending', datetime: '2026-12-05T10:00:00Z' },
      ),
    ]);
    f.state.subjects = [];
    f.state.folders = f.state.folders.filter((x) => x.kind !== 'Subjects');
    await startApp(f.state, '/analytics?groupBy=subjects&compare=none');
    expect(rowsOf('Витрати').map((r) => [r.name, r.cells[0]])).toEqual([
      ["Без об'єкта", '700,00 ₴'],
    ]);
    expect(rowsOf("Без об'єкта")).toEqual([]);
    expect(all('button').some((b) => /^(Згорнути|Розгорнути) все$/.test(clean(b) ?? ''))).toBe(
      false,
    );
  });

  it('does not reload the chart or the summary when the grouping changes', async () => {
    const { state } = books();
    await startApp(state, '/analytics?compare=none');
    const chart = state.seriesQueries?.length ?? 0;
    const categories = requests(state, 'categories');
    await pick('Рахунки');
    await pick("Об'єкти");
    expect(state.seriesQueries?.length ?? 0).toBe(chart);
    expect(requests(state, 'categories')).toBe(categories);
  });

  it('keeps the sum of a subject the client does not know in the total, and loads the subjects again for its row', async () => {
    const { state, monoBlack, groceries, uah } = books();
    await startApp(state, '/analytics?groupBy=subjects&compare=none');
    const byCategory = total('Витрати');
    const loads = () => state.calls.filter((c) => c === 'GET /api/subjects').length;
    const before = loads();
    const fresh = subject('Нова квартира');
    state.subjects = [...state.subjects, ...subjects(fresh)];
    state.entries.push(
      entry(
        [
          [monoBlack, uah.id, '-70'],
          [groceries, uah.id, '70', fresh],
        ],
        { kind: 'Spending', datetime: '2026-12-09T10:00:00Z' },
      ),
    );
    await TestBed.inject(EntriesStore).changed();
    await settle();
    expect(loads()).toBe(before + 1);
    expect(rowsOf('Витрати').some((r) => r.name === 'Нова квартира')).toBe(true);
    expect(total('Витрати')).not.toBe(byCategory);
    await pick('Категорії');
    const now = total('Витрати');
    await pick("Об'єкти");
    expect(total('Витрати')).toBe(now);
  });

  it('counts the sum of an account the client does not know in the total until the list is reloaded', async () => {
    const { state, groceries, uah } = books();
    await startApp(state, '/analytics?groupBy=accounts&compare=none');
    const fresh = account('Нова картка', 'Asset');
    state.accounts = [...state.accounts, ...accounts(fresh)];
    state.entries.push(
      entry(
        [
          [fresh, uah.id, '-70'],
          [groceries, uah.id, '70'],
        ],
        { kind: 'Spending', datetime: '2026-12-09T10:00:00Z' },
      ),
    );
    await TestBed.inject(EntriesStore).changed();
    await settle();
    expect(rowsOf('Витрати').some((r) => r.name === 'Нова картка')).toBe(true);
    const grouped = total('Витрати');
    await pick('Категорії');
    expect(total('Витрати')).toBe(grouped);
  });

  it('shows the tables when the categories cancel out, and the empty state when the tables have no rows', async () => {
    const f = ledger((f) => [
      entry(
        [
          [f.monoBlack, f.uah.id, '-500'],
          [f.groceries, f.uah.id, '500'],
        ],
        { kind: 'Spending', datetime: '2026-12-05T10:00:00Z' },
      ),
      entry(
        [
          [f.bankUah, f.uah.id, '500'],
          [f.groceries, f.uah.id, '-500'],
        ],
        { kind: 'Income', datetime: '2026-12-06T10:00:00Z' },
      ),
    ]);
    await startApp(f.state, '/analytics?compare=none&groupBy=accounts');
    expect(all('ws-empty')).toEqual([]);
    expect(rowsOf('Витрати').map((r) => r.name)).toEqual(['Банки', 'Mono Black', 'Bank UAH']);
    expect(radio('Рахунки').getAttribute('aria-checked')).toBe('true');
  });

  it('shows the plain empty state, without the switch, when the categories chosen cancel out', async () => {
    const f = ledger((f) => [
      entry(
        [
          [f.monoBlack, f.uah.id, '-500'],
          [f.groceries, f.uah.id, '500'],
        ],
        { kind: 'Spending', datetime: '2026-12-05T10:00:00Z' },
      ),
      entry(
        [
          [f.bankUah, f.uah.id, '500'],
          [f.groceries, f.uah.id, '-500'],
        ],
        { kind: 'Income', datetime: '2026-12-06T10:00:00Z' },
      ),
    ]);
    await startApp(f.state, '/analytics?compare=none');
    expect($('ws-empty').textContent).toContain('немає доходів і витрат');
    expect(all('.totals-group')).toEqual([]);
  });

  it('shows the empty state of a grouping with the switch, so that one can go back', async () => {
    const { state } = ledger();
    await startApp(state, '/analytics?compare=none&groupBy=subjects');
    expect(all('ws-empty').length).toBe(1);
    expect(radio("Об'єкти").getAttribute('aria-checked')).toBe('true');
    await pick('Категорії');
    expect(all('ws-empty').length).toBe(1);
    expect(all('.totals-group')).toEqual([]);
  });

  it('shows a failed grouping in place of the tables only, and the retry loads them', async () => {
    const { state } = books();
    state.failing = ['GET /api/analytics/accounts'];
    await startApp(state, '/analytics?groupBy=accounts&compare=none');
    expect($('ws-error-state').textContent).toContain('Не вдалося завантажити суми');
    expect(all('.totals-summary').length).toBe(1);
    expect(all('.totals-card h2').map((h) => h.textContent)).toEqual(['Підсумок']);
    expect(radio('Рахунки').getAttribute('aria-checked')).toBe('true');
    state.failing = [];
    $('ws-error-state button').click();
    await settle();
    expect(all('ws-error-state')).toEqual([]);
    expect(rowsOf('Витрати').map((r) => r.name)).toContain('Mono Black');
  });

  it('collapses and expands only the folders of the tables on screen', async () => {
    const { state } = books();
    await startApp(state, '/analytics?groupBy=accounts&compare=none');
    button('Згорнути все').click();
    await settle();
    expect(rowsOf('Витрати').some((r) => r.name === 'Mono Black')).toBe(false);

    await pick('Категорії');
    expect(rowsOf('Витрати').some((r) => r.name === 'Продукти')).toBe(true);
    button('Згорнути все').click();
    await settle();
    expect(rowsOf('Витрати').some((r) => r.name === 'Продукти')).toBe(false);

    await pick('Рахунки');
    expect(rowsOf('Витрати').some((r) => r.name === 'Mono Black')).toBe(false);
    button('Розгорнути все').click();
    await settle();
    expect(rowsOf('Витрати').some((r) => r.name === 'Mono Black')).toBe(true);

    await pick('Категорії');
    expect(rowsOf('Витрати').some((r) => r.name === 'Продукти')).toBe(false);
    expect(all('button').some((b) => clean(b) === 'Розгорнути все')).toBe(true);
  });
});
