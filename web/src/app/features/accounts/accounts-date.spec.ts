import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import type { AccountView, Valuation } from '../../api/generated';
import {
  $,
  all,
  button,
  entry,
  ledger,
  must,
  text,
  typeDay,
} from '../../../testing/entries-fixture';
import { cleanUp, settle, startApp } from '../../../testing/test-app';
import { EntriesStore } from '../../core/entries/entries-store';
import { endOfDay } from '../../core/entries/entry-time';

const zone = 'Europe/Kyiv';

/** Mono Black 5 000 on 30 November and 4 189,26 now; Bank USD 1 000 $ since October; Privat 900 on 30 November, emptied since. */
function books() {
  const l = ledger((f) => [
    entry(
      [
        [f.monoBlack, f.uah.id, '5000'],
        [f.salary, f.uah.id, '-5000'],
      ],
      { datetime: '2026-11-20T10:00:00Z' },
    ),
    entry(
      [
        [f.monoBlack, f.uah.id, '-810.74'],
        [f.groceries, f.uah.id, '810.74'],
      ],
      { datetime: '2026-12-05T10:00:00Z' },
    ),
    entry(
      [
        [f.bankUsd, f.usd.id, '1000'],
        [f.salary, f.usd.id, '-1000'],
      ],
      { datetime: '2026-10-10T10:00:00Z' },
    ),
    entry(
      [
        [f.retired, f.uah.id, '900'],
        [f.salary, f.uah.id, '-900'],
      ],
      { datetime: '2026-11-01T10:00:00Z' },
    ),
    entry(
      [
        [f.retired, f.uah.id, '-900'],
        [f.groceries, f.uah.id, '900'],
      ],
      { datetime: '2026-12-10T10:00:00Z' },
    ),
  ]);
  const { state, uah, monoBlack, bankUsd, retired } = l;
  state.displayAsset = uah.id;
  const valued = (at: string, accounts: readonly [AccountView, string][]): Valuation => ({
    asset: uah.id,
    at,
    total: String(accounts.reduce((sum, [, total]) => sum + Number(total), 0)),
    unconverted: [],
    ownPriced: [],
    accounts: accounts.map(([a, total]) => ({
      account: a.id,
      total,
      unconverted: [],
      ownPriced: [],
      assets: [],
    })),
  });
  state.valuation = valued('2026-12-20T10:00:00Z', [
    [monoBlack, '4189.26'],
    [bankUsd, '42000'],
  ]);
  state.valuationsAt = {
    [endOfDay('2026-11-30', zone)]: valued('2026-11-30T21:59:59Z', [
      [monoBlack, '5000'],
      [bankUsd, '41000'],
      [retired, '900'],
    ]),
    [endOfDay('2026-10-31', zone)]: valued('2026-10-31T21:59:59Z', [[bankUsd, '41000']]),
  };
  return l;
}

const row = (name: string) =>
  must(
    all('.scroll-area .tree-item').find(
      (r) => r.querySelector('.tree-label')?.textContent === name,
    ),
    name,
  );
const balance = (name: string) => text([row(name).querySelector<HTMLElement>('.tree-balance')!]);
const names = () => text(all('.scroll-area .tree-item .tree-label'));
const strip = () => document.querySelector<HTMLElement>('.past-date');
const dateField = () => $<HTMLInputElement>('.date-field input');
const netWorth = () => text([$('.balance-figure')]);

/** Picks a date and looks at the page at once, without waiting for the requests it starts. */
async function pickDate(value: string): Promise<void> {
  const field = dateField();
  field.value = value;
  field.dispatchEvent(new Event('change'));
  await new Promise((resolve) => setTimeout(resolve, 10));
  TestBed.inject(ApplicationRef).tick();
}

async function chooseDate(value: string): Promise<void> {
  const field = dateField();
  field.value = value;
  field.dispatchEvent(new Event('change'));
  await settle();
}

const address = (): string => TestBed.inject(Router).url;

describe('«Рахунки» on a date', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-20T10:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    cleanUp();
  });

  it('Balances of a past date: shows the balances of that day and leads back to today', async () => {
    const { state } = books();
    await startApp(state, '/accounts');
    expect(strip()).toBeNull();
    expect(dateField().value).toBe('2026-12-20');
    expect(balance('Mono Black')).toEqual(['4 189,26 ₴']);

    await chooseDate('2026-11-30');
    expect(address()).toBe('/accounts?date=2026-11-30');
    expect(text([$('.past-date')])).toEqual([
      'Станом на 30.11.2026. Баланси й ціни на кінець цього дня, назви й папки теперішні.Повернутися до сьогодні',
    ]);
    expect(balance('Mono Black')).toEqual(['5 000,00 ₴']);
    expect(dateField().value).toBe('2026-11-30');
    expect(dateField().max).toBe('2026-12-20');

    button('Повернутися до сьогодні').click();
    await settle();
    expect(strip()).toBeNull();
    expect(address()).toBe('/accounts');
    expect(balance('Mono Black')).toEqual(['4 189,26 ₴']);
  });

  it('Net worth at the prices of the date: the card, the rows and the folders are those of the day', async () => {
    const { state } = books();
    await startApp(state, '/accounts');
    expect(netWorth()).toEqual(['46 189,26 ₴']);
    expect($('.balance-item .form-note').textContent?.trim()).toBe(
      'На зараз, у UAH, за останніми цінами',
    );

    await chooseDate('2026-10-31');
    expect(netWorth()).toEqual(['41 000,00 ₴']);
    expect($('.balance-item .form-note').textContent?.trim()).toBe(
      'На кінець 31.10.2026, у UAH, за цінами того дня',
    );
    expect(balance('Bank USD')).toEqual(['1 000,00 $≈41 000,00 ₴']);
    expect(balance('Банки')).toEqual(['≈41 000,00 ₴']);
  });

  it('Date in a link: opens on the date and keeps it through a reload', async () => {
    const { state } = books();
    await startApp(state, '/accounts?date=2026-11-30');
    expect(balance('Mono Black')).toEqual(['5 000,00 ₴']);
    expect(dateField().value).toBe('2026-11-30');
    expect(netWorth()).toEqual(['46 900,00 ₴']);
    expect(address()).toBe('/accounts?date=2026-11-30');

    TestBed.resetTestingModule();
    cleanUp();
    await startApp(state, '/accounts?date=2026-11-30');
    expect(balance('Mono Black')).toEqual(['5 000,00 ₴']);
  });

  it('Date that cannot be shown: a later day, today and a non-date are dropped, other parameters stay', async () => {
    const { state } = books();
    for (const bad of ['2027-01-01', 'abc', '2026-12-20', '2026-02-30', '']) {
      await startApp(state, `/accounts?date=${bad}&tag=trip`);
      expect(strip(), bad).toBeNull();
      expect(address(), bad).toBe('/accounts?tag=trip');
      expect(dateField().value).toBe('2026-12-20');
      TestBed.resetTestingModule();
      cleanUp();
    }
    await startApp(state, '/accounts?date=2027-01-01');
    expect(address()).toBe('/accounts');
    expect(balance('Mono Black')).toEqual(['4 189,26 ₴']);
  });

  it('Date that cannot be shown: a later day typed into the field is undone', async () => {
    const { state } = books();
    await startApp(state, '/accounts?date=2026-11-30');
    await chooseDate('2027-01-01');
    expect(dateField().value).toBe('2026-11-30');
    expect(address()).toBe('/accounts?date=2026-11-30');
  });

  it('Account archived since: shows with «В архіві» without «Показати архівні», and not today', async () => {
    const { state } = books();
    await startApp(state, '/accounts');
    expect(names()).not.toContain('Privat');

    await chooseDate('2026-11-30');
    expect(names()).toContain('Privat');
    expect(balance('Privat')).toEqual(['900,00 ₴']);
    expect(text([row('Privat').querySelector<HTMLElement>('.pill')!])).toEqual(['В архіві']);

    await chooseDate('2026-10-31');
    expect(names()).not.toContain('Privat');
  });

  it('To the account and back: the links carry the date and the way back returns to it', async () => {
    const { state, monoBlack } = books();
    await startApp(state, '/accounts?date=2026-11-30');
    const link = $<HTMLAnchorElement>('.scroll-area a.tree-label[href^="/accounts/"]');
    expect(link.getAttribute('href')).toBe(`/accounts/${monoBlack.id}?date=2026-11-30`);
    row('Mono Black').querySelector<HTMLAnchorElement>('a.tree-label')!.click();
    await settle();
    expect(address()).toBe(`/accounts/${monoBlack.id}?date=2026-11-30`);
    expect(text(all('.balance-item .amount'))).toEqual(['5 000,00 ₴']);
    const back = $<HTMLAnchorElement>('.topbar-back');
    expect(back.getAttribute('href')).toBe('/accounts?date=2026-11-30');
    back.click();
    await settle();
    expect(address()).toBe('/accounts?date=2026-11-30');
    expect(strip()).not.toBeNull();
    expect(balance('Mono Black')).toEqual(['5 000,00 ₴']);
  });

  it('keeps the tag filter when the date changes, and the date when the tag does', async () => {
    const { state } = books();
    await startApp(state, '/accounts?tag=trip');
    await chooseDate('2026-11-30');
    expect(address()).toBe('/accounts?tag=trip&date=2026-11-30');
    await chooseDate('2026-12-20');
    expect(address()).toBe('/accounts?tag=trip');
  });

  it('shows no figures of another date while a date loads, and drops a late answer of another date', async () => {
    const { state } = books();
    await startApp(state, '/accounts');
    state.atDelay = (at) => (at === endOfDay('2026-11-30', zone) ? 300 : 20);
    await pickDate('2026-11-30');
    expect(all('.tree-item')).toHaveLength(0);
    expect($('.scroll-area [aria-busy="true"]')).toBeTruthy();
    expect(all('.balance-figure')).toHaveLength(0);
    expect(document.body.textContent).not.toContain('4 189,26');
    expect(document.body.textContent).not.toContain('46 189,26');

    await pickDate('2026-10-31');
    await new Promise((resolve) => setTimeout(resolve, 400));
    await settle();
    expect(address()).toBe('/accounts?date=2026-10-31');
    expect(netWorth()).toEqual(['41 000,00 ₴']);
    expect(names()).not.toContain('Privat');
    expect(balance('Bank USD')).toEqual(['1 000,00 $≈41 000,00 ₴']);
    expect(row('Mono Black').querySelector('.tree-balance')).toBeNull();
  });

  it('shows a failure of a date with a retry, and the date can still be changed', async () => {
    const { state } = books();
    await startApp(state, '/accounts');
    state.failing = ['GET /api/balances'];
    await chooseDate('2026-11-30');
    expect($('.error-state h3').textContent).toBe('Не вдалося завантажити баланси на 30.11.2026');
    expect(all('.tree-item')).toHaveLength(0);
    expect(all('.balance-figure')).toHaveLength(0);
    expect(strip()).not.toBeNull();

    state.failing = [];
    button('Спробувати ще раз').click();
    await settle();
    expect(all('.error-state')).toHaveLength(0);
    expect(balance('Mono Black')).toEqual(['5 000,00 ₴']);

    state.failing = ['GET /api/valuation'];
    await chooseDate('2026-10-31');
    expect($('.error-state h3').textContent).toBe('Не вдалося завантажити баланси на 31.10.2026');
    state.failing = [];
    await chooseDate('2026-11-30');
    expect(balance('Mono Black')).toEqual(['5 000,00 ₴']);
  });

  it('refreshes the figures of the date after a write', async () => {
    const { state } = books();
    await startApp(state, '/accounts?date=2026-11-30');
    expect(balance('Mono Black')).toEqual(['5 000,00 ₴']);
    const salary = must(state.entries[0]);
    const before = state.calls.filter((c) => c === 'GET /api/balances').length;
    await TestBed.inject(EntriesStore).remove(salary.id, salary.version);
    await settle();
    expect(row('Mono Black').querySelector('.tree-balance')).toBeNull();
    expect(state.calls.filter((c) => c === 'GET /api/balances').length).toBeGreaterThan(before + 1);
  });

  it('works without a reporting currency: the balances of the day and an offer to choose one', async () => {
    const { state } = books();
    state.displayAsset = null;
    state.valuation = null;
    state.valuationsAt = {};
    await startApp(state, '/accounts?date=2026-11-30');
    expect(strip()).not.toBeNull();
    expect(all('.balance-figure')).toHaveLength(0);
    expect(balance('Mono Black')).toEqual(['5 000,00 ₴']);
    expect($('.scroll-area a[href="/settings"]')).toBeTruthy();
  });

  it('gives «Категорії» no date, even in the address', async () => {
    const { state } = books();
    await startApp(state, '/categories/expenses?date=2026-11-30');
    expect(document.querySelector('.date-field')).toBeNull();
    expect(strip()).toBeNull();
    expect(state.calls).not.toContain('GET /api/valuation');
  });

  it('Typing a date: the values it passes through are held, and Enter commits one entry and one load', async () => {
    const { state } = books();
    await startApp(state, '/accounts');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
    const loads = () => state.calls.filter((c) => c === 'GET /api/valuation').length;
    const before = loads();
    await typeDay(
      '.date-field input',
      ['', '0002-11-30', '0020-11-30', '0202-11-30', '2026-11-30'],
      'none',
    );
    expect(navigate).not.toHaveBeenCalled();
    expect(loads()).toBe(before);
    expect(strip()).toBeNull();
    dateField().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(address()).toBe('/accounts?date=2026-11-30');
    expect(loads()).toBe(before + 1);
    expect(balance('Mono Black')).toEqual(['5 000,00 ₴']);
  });

  it('Typing a date: leaving the field commits it; an empty or later value is undone only then', async () => {
    const { state } = books();
    await startApp(state, '/accounts?date=2026-11-30');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
    await typeDay('.date-field input', ['', '0002-10-31', '2026-10-31'], 'blur');
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(address()).toBe('/accounts?date=2026-10-31');

    await typeDay('.date-field input', ['2027-01-01'], 'none');
    expect(dateField().value).toBe('2027-01-01');
    expect(address()).toBe('/accounts?date=2026-10-31');
    dateField().dispatchEvent(new Event('blur'));
    await settle();
    expect(dateField().value).toBe('2026-10-31');
    expect(address()).toBe('/accounts?date=2026-10-31');

    await typeDay('.date-field input', [''], 'Enter');
    expect(address()).toBe('/accounts');
    expect(dateField().value).toBe('2026-12-20');
  });

  it('moves focus to the date field when «Повернутися до сьогодні» removes its button', async () => {
    const { state } = books();
    await startApp(state, '/accounts?date=2026-11-30');
    button('Повернутися до сьогодні').click();
    await settle();
    expect(strip()).toBeNull();
    expect(document.activeElement).toBe(dateField());
  });

  it('drops a date that is none and an invalid tag together', async () => {
    const { state } = books();
    await startApp(state, '/accounts?date=abc&tag=%3Dx');
    expect(address()).toBe('/accounts');
    TestBed.resetTestingModule();
    cleanUp();
    await startApp(state, '/accounts?tag=%3Dx&date=2027-01-01');
    expect(address()).toBe('/accounts');
  });

  it('keeps the folders folded while another date loads', async () => {
    const { state } = books();
    await startApp(state, '/accounts');
    row('Банки').click();
    await settle();
    const folded = names();
    expect(folded).not.toContain('Mono Black');
    await chooseDate('2026-11-30');
    expect(names()).toContain('Банки');
    expect(names()).not.toContain('Mono Black');
  });
});
