import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { afterEach, beforeEach, vi } from 'vitest';

import { $, all, button, choose, entry, ledger, text } from '../../../testing/entries-fixture';
import { account, accounts } from '../../../testing/fake-api';
import { cleanUp, settle, startApp } from '../../../testing/test-app';
import { EntriesStore } from '../../core/entries/entries-store';

const url = () => TestBed.inject(Router).url;

/** The cards of the page by heading, each with its rows as the cells of the table show them. */
const cards = () =>
  all('main .totals-card, .scroll-area .totals-card').map(
    (c) => c.querySelector('h2')?.textContent,
  );
const rowsOf = (title: string) => {
  const card = all('.totals-card').find((c) => c.querySelector('h2')?.textContent === title);
  return Array.from(card?.querySelectorAll('tbody tr') ?? []).map((tr) => ({
    name: tr.querySelector('th')?.textContent?.replace(/\s+/g, ' ').trim(),
    cells: Array.from(tr.querySelectorAll('td')).map((td) =>
      td.textContent?.replace(/\s+/g, ' ').trim(),
    ),
    row: tr,
  }));
};

/** A wallet in December 2026 with spendings on «Продукти» and «Кафе» (folder «Їжа») against the same days of November. */
function books() {
  const f = ledger((f) => [
    entry(
      [
        [f.monoBlack, f.uah.id, '-1000'],
        [f.groceries, f.uah.id, '1000'],
      ],
      { kind: 'Spending', datetime: '2026-12-05T10:00:00Z' },
    ),
    entry(
      [
        [f.monoBlack, f.uah.id, '-800'],
        [f.groceries, f.uah.id, '800'],
      ],
      { kind: 'Spending', datetime: '2026-11-05T10:00:00Z' },
    ),
    entry(
      [
        [f.salary, f.uah.id, '-40000'],
        [f.bankUah, f.uah.id, '40000'],
      ],
      { kind: 'Income', datetime: '2026-12-01T10:00:00Z' },
    ),
    entry(
      [
        [f.monoBlack, f.usd.id, '-50'],
        [f.commission, f.usd.id, '50'],
      ],
      { kind: 'Spending', datetime: '2026-12-02T10:00:00Z' },
    ),
  ]);
  const cafe = account('Кафе', 'Expense', { folder: f.food.id });
  const gym = account('Спортзал', 'Expense', { isActive: false });
  f.state.accounts = [...f.state.accounts, ...accounts(cafe, gym)];
  f.state.entries.push(
    entry(
      [
        [f.monoBlack, f.uah.id, '-500'],
        [cafe, f.uah.id, '500'],
      ],
      { kind: 'Spending', datetime: '2026-12-07T10:00:00Z' },
    ),
    entry(
      [
        [f.monoBlack, f.uah.id, '-300'],
        [gym, f.uah.id, '300'],
      ],
      { kind: 'Spending', datetime: '2026-11-04T10:00:00Z' },
    ),
  );
  return { ...f, cafe, gym };
}

describe('«Аналітика»', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-13T10:00:00Z'));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    cleanUp();
  });

  it('shows this month against the same days of the last one, with both dates', async () => {
    const { state } = books();
    await startApp(state, '/analytics');
    expect($('.totals-dates').textContent?.replace(/\s+/g, ' ').trim()).toBe(
      '1–13 грудня 2026 порівняно з 1–13 листопада 2026',
    );
    expect(cards()).toEqual(['Підсумок', 'Витрати', 'Доходи']);
    expect(text(all('.totals-card thead th')).slice(4, 8)).toEqual([
      'Категорія',
      '1–13 грудня',
      '1–13 листопада',
      'Різниця',
    ]);
    expect(rowsOf('Витрати').map((r) => r.name)).toEqual([
      'Їжа',
      'Продукти',
      'Кафе',
      'Банк',
      'Комісії',
      'Спортзалархів',
    ]);
  });

  it('shows every sum with the compared one and the change, and «—» without a base', async () => {
    const { state } = books();
    await startApp(state, '/analytics');
    const cell = (name: string, column: number) =>
      rowsOf('Витрати').find((r) => r.name === name)?.cells[column];
    expect(cell('Їжа', 0)).toBe('1 500,00 ₴було 800,00 ₴ · +88 %');
    expect(cell('Їжа', 1)).toBe('800,00 ₴');
    expect(cell('Їжа', 2)).toBe('+88 %');
    expect(cell('Продукти', 0)).toBe('1 000,00 ₴було 800,00 ₴ · +25 %');
    expect(cell('Кафе', 0)).toBe('500,00 ₴було 0,00 ₴ · —');
    expect(cell('Кафе', 2)).toBe('—');
    expect(cell('Спортзалархів', 0)).toBe('0,00 ₴було 300,00 ₴ · −100 %');
  });

  it('keeps assets apart: one line per asset in a row and in the summary, income as positive amounts', async () => {
    const { state } = books();
    await startApp(state, '/analytics');
    const summary = rowsOf('Підсумок').map((r) => [r.name, ...r.cells]);
    expect(summary[0]?.[0]).toBe('UAH');
    expect(summary[0]?.[1]).toContain('40 000,00 ₴');
    expect(summary[0]?.[2]).toContain('1 500,00 ₴');
    expect(summary[0]?.[3]).toContain('+38 500,00 ₴');
    expect(summary[1]?.[0]).toBe('USD');
    expect(summary[1]?.[3]).toContain('−50,00 $');
    expect(rowsOf('Доходи').map((r) => r.name)).toEqual(['Зарплата']);
    expect(rowsOf('Доходи')[0]?.cells[0]).toContain('40 000,00 ₴');
    expect(all('.totals-summary .amt-pos').length).toBe(1);
  });

  it('links each category sum to «Операції» with its category, asset and period, and the compared sum with its dates', async () => {
    const { state, groceries, uah } = books();
    await startApp(state, '/analytics');
    const links = (name: string) =>
      Array.from(
        rowsOf('Витрати')
          .find((r) => r.name === name)
          ?.row.querySelectorAll('a') ?? [],
      );
    const [sum, was, ...rest] = links('Продукти');
    expect(sum?.getAttribute('href')).toBe(
      `/entries?period=this-month&category=${groceries.id}&asset=${uah.id}`,
    );
    expect(sum?.getAttribute('aria-label')?.replace(/\s/g, ' ')).toBe(
      'Операції категорії Продукти: 1 000,00 ₴, 1–13 грудня 2026',
    );
    expect(was?.getAttribute('href')).toBe(
      `/entries?from=2026-11-01&to=2026-11-13&category=${groceries.id}&asset=${uah.id}`,
    );
    expect(was?.getAttribute('aria-label')?.replace(/\s/g, ' ')).toBe(
      'Операції категорії Продукти: 800,00 ₴, 1–13 листопада 2026',
    );
    expect(rest.length).toBe(0);
    expect(links('Їжа')).toEqual([]);
    expect(all('.totals-card tfoot a')).toEqual([]);
  });

  it('makes a zero sum plain muted text, not a link', async () => {
    const { state } = books();
    await startApp(state, '/analytics');
    const gym = rowsOf('Витрати').find((r) => r.name === 'Спортзалархів')!;
    const [sum] = Array.from(gym.row.querySelectorAll('td'));
    expect(sum?.querySelector('.totals-lines > span:first-child a')).toBeNull();
    expect(
      sum?.querySelector('.totals-lines > span:first-child .amt-muted')?.textContent,
    ).toContain('0,00');
    const cafe = rowsOf('Витрати').find((r) => r.name === 'Кафе')!;
    expect(Array.from(cafe.row.querySelectorAll('a')).length).toBe(1);
  });

  it('keeps the phone’s compared sum plain text and the wide before column a link', async () => {
    const { state } = books();
    await startApp(state, '/analytics');
    const row = rowsOf('Витрати').find((r) => r.name === 'Продукти')!.row;
    expect(row.querySelectorAll('.totals-note a').length).toBe(0);
    expect(row.querySelector('.totals-note')?.textContent).toContain('800,00');
    expect(row.querySelectorAll('td:first-of-type a.totals-sum').length).toBe(1);
    expect(row.querySelectorAll('td.totals-before a.totals-sum').length).toBe(1);
    expect(all('.totals-sum [tabindex]')).toEqual([]);
  });

  it('leaves the compared sums out without a comparison', async () => {
    const { state } = books();
    await startApp(state, '/analytics?compare=none');
    expect(state.calls.some((c) => c.includes('analytics'))).toBe(true);
    expect($('.totals-dates').textContent?.trim()).toBe('1–13 грудня 2026');
    expect(all('.totals-before, .totals-diff, .totals-note, .totals-was')).toEqual([]);
    expect(all('.totals-table.is-compared')).toEqual([]);
    expect(rowsOf('Витрати').find((r) => r.name === 'Продукти')?.cells).toEqual(['1 000,00 ₴']);
  });

  it('asks the server for the previous period with the period explicit, and never sends `none`', async () => {
    const { state } = books();
    await startApp(state, '/analytics');
    expect(state.analytics).toEqual(['period=this-month&compare=previous']);
    await choose($<HTMLSelectElement>('.totals-compare select'), 'Без порівняння');
    expect(state.analytics?.at(-1)).toBe('period=this-month');
    expect(state.analytics?.some((q) => q.includes('none'))).toBe(false);
  });

  it('drops an invalid comparison from the address', async () => {
    const { state } = books();
    await startApp(state, '/analytics?compareFrom=2026-11-01&category=1');
    await settle();
    expect(url()).toBe('/analytics?category=1');
    expect($('.totals-dates').textContent).toContain('порівняно з');
  });

  it('chooses «Без порівняння» and «Свої дати» and keeps them in the address', async () => {
    const { state } = books();
    await startApp(state, '/analytics');
    await choose($<HTMLSelectElement>('.totals-compare select'), 'Без порівняння');
    expect(url()).toBe('/analytics?compare=none');
    expect(all('.totals-before')).toEqual([]);

    await choose($<HTMLSelectElement>('.totals-compare select'), 'Попередній період');
    expect(url()).toBe('/analytics');

    await choose($<HTMLSelectElement>('.totals-compare select'), 'Свої дати');
    expect(url()).toBe('/analytics?compareFrom=2026-11-01&compareTo=2026-11-13');
    const dates = all<HTMLInputElement>('.totals-compare input[type="date"]');
    expect(dates.map((d) => d.value)).toEqual(['2026-11-01', '2026-11-13']);
    dates[1]!.value = '2026-11-10';
    dates[1]!.dispatchEvent(new Event('change'));
    await settle();
    expect(url()).toBe('/analytics?compareFrom=2026-11-01&compareTo=2026-11-10');
    expect($('.totals-dates').textContent).toContain('1–10 листопада 2026');
  });

  it('shows «Цей місяць» as selected without a chip or a count, and writes it only when chosen again elsewhere', async () => {
    const { state } = books();
    await startApp(state, '/analytics');
    expect(all('.active-filters .filter-chip')).toEqual([]);
    expect(all('.filters-badge')).toEqual([]);
    button('Фільтри').click();
    await settle();
    const pressed = all('.cdk-dialog-container .period-opt').filter(
      (o) => o.getAttribute('aria-pressed') === 'true',
    );
    expect(text(pressed)).toEqual(['Цей місяць']);
    all('.cdk-dialog-container .period-opt')
      .find((o) => o.textContent?.trim() === 'Минулий місяць')!
      .click();
    await settle();
    expect(url()).toBe('/analytics?period=last-month');
    expect(text(all('.active-filters .filter-chip'))[0]).toContain('Минулий місяць');
    expect($('.totals-dates').textContent).toContain('1–30 листопада 2026');
  });

  it('opens «Свій період» from the default, writes a start date, and returns to this month on reset', async () => {
    const { state } = books();
    await startApp(state, '/analytics');
    button('Фільтри').click();
    await settle();
    const option = (label: string) =>
      all('.cdk-dialog-container .period-opt').find((o) => o.textContent?.trim() === label)!;
    option('Свій період').click();
    await settle();
    expect(url()).toBe('/analytics');
    expect($('.totals-dates').textContent).toContain('1–13 грудня 2026');
    expect(state.analytics?.at(-1)).toContain('period=this-month');
    expect(
      rowsOf('Витрати')
        .find((r) => r.name === 'Продукти')
        ?.row.querySelector('a')
        ?.getAttribute('href'),
    ).toContain('period=this-month');
    const from = $<HTMLInputElement>('.cdk-dialog-container .period-dates input');
    expect(option('Свій період').getAttribute('aria-pressed')).toBe('true');
    expect(option('Цей місяць').getAttribute('aria-pressed')).toBe('false');
    from.value = '2026-01-01';
    from.dispatchEvent(new Event('change'));
    await settle();
    expect(url()).toBe('/analytics?from=2026-01-01');
    expect($('.totals-dates').textContent?.trim()).toBe('з 1 січня 2026');

    $('.cdk-dialog-container .filter-panel-head button').click();
    await settle();
    expect(url()).toBe('/analytics');
    expect($('.totals-dates').textContent).toContain('1–13 грудня 2026');
    expect(option('Цей місяць').getAttribute('aria-pressed')).toBe('true');
  });

  it('says what is compared: «Свої дати» without dates asks for no comparison and gives way to a new period', async () => {
    const { state } = books();
    await startApp(state, '/analytics?from=2026-01-01');
    const select = () => $<HTMLSelectElement>('.totals-compare select');
    expect(select().value).toBe('previous');
    await choose(select(), 'Свої дати');
    expect(select().value).toBe('dates');
    expect(all<HTMLInputElement>('.totals-compare input[type="date"]').map((d) => d.value)).toEqual(
      ['', ''],
    );
    expect(state.analytics?.at(-1)).toBe('from=2026-01-01');

    all('button')
      .find((b) => b.textContent?.startsWith('Фільтри'))!
      .click();
    await settle();
    all('.cdk-dialog-container .period-opt')
      .find((o) => o.textContent?.trim() === 'Цей місяць')!
      .click();
    await settle();
    expect(select().value).toBe('previous');
    expect(state.analytics?.at(-1)).toBe('period=this-month&compare=previous');
    expect($('.totals-dates').textContent).toContain('порівняно з');
  });

  it('goes back from «Свої дати» with the address', async () => {
    const { state } = books();
    const harness = await startApp(state, '/analytics?from=2026-01-01');
    await choose($<HTMLSelectElement>('.totals-compare select'), 'Свої дати');
    await TestBed.inject(Router).navigateByUrl('/analytics?from=2026-02-01');
    await settle();
    expect($<HTMLSelectElement>('.totals-compare select').value).toBe('previous');
    expect(harness).toBeTruthy();
  });

  it('shows the order error from the typed dates and drops it when they change', async () => {
    const { state } = books();
    await startApp(state, '/analytics');
    await choose($<HTMLSelectElement>('.totals-compare select'), 'Свої дати');
    const [from, to] = all<HTMLInputElement>('.totals-compare input[type="date"]');
    from!.value = '2026-11-20';
    from!.dispatchEvent(new Event('change'));
    to!.value = '2026-11-10';
    to!.dispatchEvent(new Event('change'));
    await settle();
    expect(all('.field-error').length).toBe(1);
    to!.value = '';
    to!.dispatchEvent(new Event('change'));
    await settle();
    expect(all('.field-error')).toEqual([]);
  });

  it('counts nothing for the default period and offers no reset, until a value is picked', async () => {
    const { state } = books();
    await startApp(state, '/analytics');
    button('Фільтри').click();
    await settle();
    expect(all('.cdk-dialog-container .filter-count')).toEqual([]);
    expect(
      all('.cdk-dialog-container .filter-panel-head button, .cdk-dialog-container button').map(
        (b) => b.textContent?.trim(),
      ),
    ).not.toContain('Скинути');
    expect(
      all('.cdk-dialog-container .period-opt[aria-pressed="true"]').map((o) =>
        o.textContent?.trim(),
      ),
    ).toEqual(['Цей місяць']);
    all('.cdk-dialog-container .period-opt')
      .find((o) => o.textContent?.trim() === 'Минулий місяць')!
      .click();
    await settle();
    expect(all('.cdk-dialog-container .filter-count').map((c) => c.textContent?.trim())).toEqual([
      '1',
    ]);
    expect(text(all('.cdk-dialog-container button')).includes('Скинути')).toBe(true);
  });

  it('reloads the lookups once when an answer names a category the wallet list lacks', async () => {
    const { state, monoBlack, uah } = books();
    await startApp(state, '/analytics');
    const loads = () => state.calls.filter((c) => c === 'GET /api/accounts').length;
    const before = loads();
    const late = account('Нова категорія', 'Expense');
    state.accounts = [...state.accounts, ...accounts(late)];
    state.entries.push(
      entry(
        [
          [monoBlack, uah.id, '-70'],
          [late, uah.id, '70'],
        ],
        { kind: 'Spending', datetime: '2026-12-09T10:00:00Z' },
      ),
    );
    await TestBed.inject(EntriesStore).changed();
    await settle();
    expect(loads()).toBe(before + 1);
    expect(rowsOf('Витрати').some((r) => r.name === 'Нова категорія')).toBe(true);
    await TestBed.inject(EntriesStore).changed();
    await settle();
    expect(loads()).toBe(before + 1);
  });

  it('shows a failed load with a retry', async () => {
    const { state } = books();
    state.failing = ['GET /api/analytics/categories'];
    await startApp(state, '/analytics');
    expect($('ws-error-state').textContent).toContain('Не вдалося завантажити суми');
    state.failing = [];
    $('ws-error-state button').click();
    await settle();
    expect(cards()).toContain('Витрати');
  });
});
