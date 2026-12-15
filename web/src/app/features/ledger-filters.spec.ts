import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { afterEach, vi } from 'vitest';

import { $, all, button, entry, ledger, must, text } from '../../testing/entries-fixture';
import { cleanUp, settle, startApp } from '../../testing/test-app';

const url = () => TestBed.inject(Router).url;
const titles = () => text(all('.scroll-area .row-title'));
const chips = () =>
  all('.active-filters .filter-chip').map((c) =>
    c.firstElementChild?.textContent?.replace(/\s+/g, ' ').trim(),
  );
const tag = (key: string, value: string) => ({ key, value });

/** Ticks the checkbox of the row with this label in the open filter sheet. */
async function tick(label: string): Promise<void> {
  const row = must(
    all('.cdk-dialog-container .check-row').find((r) => r.textContent?.trim() === label),
    `row ${label}`,
  );
  row.querySelector<HTMLInputElement>('input')!.click();
  await settle();
}

async function openSheet(section?: string): Promise<void> {
  button('Фільтри').click();
  await settle();
  if (section) {
    const head = all('.cdk-dialog-container .filter-section-head').find(
      (h) => h.firstElementChild?.textContent === section,
    );
    if (head?.getAttribute('aria-expanded') === 'false') {
      head.click();
      await settle();
    }
  }
}

/** A wallet with a purchase from Mono Black on groceries, one on bank fees, and a salary. */
function wallet() {
  return ledger((f) => [
    entry(
      [
        [f.monoBlack, f.uah.id, '-810.74'],
        [f.groceries, f.uah.id, '810.74'],
      ],
      {
        kind: 'Spending',
        description: 'Сільпо',
        datetime: '2026-11-14T09:00:00Z',
        tags: [tag('trip', 'lviv'), tag('with', 'family')],
      },
    ),
    entry(
      [
        [f.monoBlack, f.uah.id, '-50'],
        [f.commission, f.uah.id, '50'],
      ],
      { kind: 'Spending', description: 'Комісія', datetime: '2026-11-13T09:00:00Z' },
    ),
    entry(
      [
        [f.salary, f.uah.id, '-62400'],
        [f.bankUah, f.uah.id, '62400'],
      ],
      { kind: 'Income', description: 'Зарплата', datetime: '2026-11-12T09:00:00Z' },
    ),
  ]);
}

/** A `ResizeObserver` that reports the page as `width` px wide. */
function stubPageWidth(width: number): void {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly callback: (entries: unknown[]) => void) {}
      observe = () => queueMicrotask(() => this.callback([{ contentRect: { width } }]));
      unobserve = () => undefined;
      disconnect = () => undefined;
    },
  );
}

describe('filters on «Операції»', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    cleanUp();
  });

  it('filters from the sheet: the list, the address, the badge and the chip follow at once', async () => {
    const l = wallet();
    await startApp(l.state, '/entries');
    expect(titles()).toEqual(['Сільпо', 'Комісія', 'Зарплата']);
    expect(document.querySelector('.filters-badge')).toBeNull();
    await openSheet('Категорії');
    await tick('Продукти');
    expect(url()).toBe(`/entries?category=${l.groceries.id}`);
    expect(titles()).toEqual(['Сільпо']);
    expect(chips()).toEqual(['Категорія: Продукти']);
    expect($('.filters-badge').textContent).toBe('1');
  });

  it('checks a folder in the sheet and finds what its items hold', async () => {
    const l = wallet();
    await startApp(l.state, '/entries');
    await openSheet('Рахунки');
    await tick('Банки');
    expect(url()).toBe(`/entries?folder=${l.banks.id}`);
    expect(chips()).toEqual(['Рахунки: Банки']);
    expect(titles()).toEqual(['Сільпо', 'Комісія', 'Зарплата']);
    const covered = all('.cdk-dialog-container .check-row.is-inherited');
    expect(text(covered).sort()).toEqual(['Bank UAH', 'Bank USD', 'Mono Black']);
  });

  it('names every chip from the address, and unknown ids as unknown', async () => {
    const l = wallet();
    await startApp(
      l.state,
      `/entries?period=last-month&kind=Opening&account=999&category=${l.groceries.id}&folder=998&tag=trip=lviv&amountMin=1000`,
    );
    expect(chips()).toEqual([
      'Період: Минулий місяць',
      'Тип: Початковий баланс',
      'Рахунок: невідомий',
      'Категорія: Продукти',
      'Папка: невідома',
      'Тег: trip=lviv',
      'Сума: від 1 000',
    ]);
    expect(all('.filters-btn .filters-badge').map((b) => b.textContent)).toEqual(['7']);
  });

  it('survives a reload: the same address gives the same list and chips', async () => {
    const l = wallet();
    await startApp(l.state, `/entries?category=${l.groceries.id}&tag=trip=lviv`);
    expect(titles()).toEqual(['Сільпо']);
    expect(chips()).toEqual(['Категорія: Продукти', 'Тег: trip=lviv']);
  });

  it('drops an invalid value from the address and keeps the rest', async () => {
    const l = wallet();
    await startApp(l.state, '/entries?period=next-decade&kind=Spending');
    expect(url()).toBe('/entries?kind=Spending');
    expect(titles()).toEqual(['Сільпо', 'Комісія']);
    expect(chips()).toEqual(['Тип: Витрата']);
  });

  it('removes one value with its chip', async () => {
    const l = wallet();
    await startApp(l.state, `/entries?category=${l.groceries.id}&kind=Spending`);
    expect(chips()).toEqual(['Тип: Витрата', 'Категорія: Продукти']);
    all('.active-filters .filter-chip button')[0]!.click();
    await settle();
    expect(url()).toBe(`/entries?category=${l.groceries.id}`);
    expect(chips()).toEqual(['Категорія: Продукти']);
  });

  it('clears every value with «Скинути все»', async () => {
    const l = wallet();
    await startApp(l.state, `/entries?category=${l.groceries.id}&kind=Spending`);
    button('Скинути все').click();
    await settle();
    expect(url()).toBe('/entries');
    expect(chips()).toEqual([]);
  });

  it('adds a tag of a row to the filters already on', async () => {
    const l = wallet();
    await startApp(l.state, '/entries?tag=trip=lviv');
    const links = all('.scroll-area .card.list > .row .tag-link');
    must(links.find((t) => t.textContent?.replace(/\s/g, '') === 'withfamily')).click();
    await settle();
    expect(url()).toBe('/entries?tag=trip=lviv&tag=with=family');
    expect(chips()).toEqual(['Тег: trip=lviv', 'Тег: with=family']);
  });

  it('says nothing matches, and «Скинути фільтри» clears the address', async () => {
    const l = wallet();
    await startApp(l.state, '/entries?q=немає такого');
    expect($('.empty h3').textContent).toBe('Немає операцій за цими фільтрами');
    button('Скинути фільтри').click();
    await settle();
    expect(url()).toBe('/entries');
    expect(titles()).toEqual(['Сільпо', 'Комісія', 'Зарплата']);
  });

  it('shows no separate tag filter control', async () => {
    const l = wallet();
    await startApp(l.state, '/entries');
    expect(document.querySelector('ws-tag-filter')).toBeNull();
    expect(all('button').some((b) => b.textContent?.trim() === 'Тег')).toBe(false);
  });

  it('shows the panel as a column from a page of 1176 px, and no «Фільтри» button', async () => {
    stubPageWidth(1200);
    const l = wallet();
    await startApp(l.state, '/entries');
    await settle();
    expect(document.querySelector('.has-filter-column .filter-panel')).not.toBeNull();
    expect(all('button').some((b) => b.textContent?.trim() === 'Фільтри')).toBe(false);
    expect(titles()).toEqual(['Сільпо', 'Комісія', 'Зарплата']);
  });

  it('shows the button and no column on a narrower page', async () => {
    stubPageWidth(1100);
    const l = wallet();
    await startApp(l.state, '/entries');
    await settle();
    expect(document.querySelector('.has-filter-column')).toBeNull();
    expect(document.querySelector('.filters-btn')).not.toBeNull();
  });

  it('closes the sheet when the page grows wide enough for the column, with one panel left', async () => {
    const callbacks: ((entries: unknown[]) => void)[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly callback: (entries: unknown[]) => void) {}
        observe = () => {
          callbacks.push(this.callback);
          queueMicrotask(() => this.callback([{ contentRect: { width: 1100 } }]));
        };
        unobserve = () => undefined;
        disconnect = () => undefined;
      },
    );
    const l = wallet();
    await startApp(l.state, '/entries');
    await settle();
    await openSheet();
    expect(document.querySelector('.cdk-dialog-container .filter-panel')).not.toBeNull();
    callbacks.forEach((callback) => callback([{ contentRect: { width: 1200 } }]));
    await settle();
    expect(document.querySelector('.cdk-dialog-container')).toBeNull();
    expect(all('.filter-panel').length).toBe(1);
    expect(document.querySelector('.has-filter-column .filter-panel')).not.toBeNull();
  });
});

describe('filters on the account page', () => {
  afterEach(cleanUp);

  const rowTitles = () => text(all('.scroll-area .card.list .row-title'));

  it('filters the register by category from the sheet, with the running balances', async () => {
    const l = wallet();
    await startApp(l.state, `/accounts/${l.monoBlack.id}`);
    expect(rowTitles()).toEqual(['Сільпо', 'Комісія']);
    await openSheet('Категорії');
    await tick('Продукти');
    expect(url()).toBe(`/accounts/${l.monoBlack.id}?category=${l.groceries.id}`);
    expect(rowTitles()).toEqual(['Сільпо']);
    expect(chips()).toEqual(['Категорія: Продукти']);
    expect($('.filters-badge').textContent).toBe('1');
    expect($('.scroll-area .row-balance').textContent?.replace(/\s/g, ' ')).toContain('−860,74');
  });

  it('applies a tag of the register as a filter, added to the ones on', async () => {
    const l = wallet();
    await startApp(l.state, `/accounts/${l.monoBlack.id}?category=${l.groceries.id}`);
    const tags = all('.scroll-area .card.list .row-group .tag-link');
    must(tags.find((t) => t.textContent?.replace(/\s/g, '') === 'triplviv')).click();
    await settle();
    expect(url()).toBe(`/accounts/${l.monoBlack.id}?category=${l.groceries.id}&tag=trip=lviv`);
    expect(chips()).toEqual(['Категорія: Продукти', 'Тег: trip=lviv']);
  });

  it('says no postings match, and «Скинути фільтри» clears the address', async () => {
    const l = wallet();
    await startApp(l.state, `/accounts/${l.monoBlack.id}?category=${l.salary.id}`);
    expect($('.empty h3').textContent).toBe('Немає рухів за цими фільтрами');
    button('Скинути фільтри').click();
    await settle();
    expect(url()).toBe(`/accounts/${l.monoBlack.id}`);
    expect(rowTitles()).toEqual(['Сільпо', 'Комісія']);
  });

  it("keeps the asset pills in step with the filter's assets", async () => {
    const l = wallet();
    await startApp(l.state, `/accounts/${l.monoBlack.id}?asset=${l.usd.id}`);
    expect(chips()).toEqual(['Актив: USD']);
    expect(rowTitles()).toEqual([]);
  });
});
