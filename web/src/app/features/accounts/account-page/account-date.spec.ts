import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { $, all, entry, ledger, pickDay, typeDay, text } from '../../../../testing/entries-fixture';
import { cleanUp, settle, startApp } from '../../../../testing/test-app';

function mono() {
  return ledger((f) => [
    entry(
      [
        [f.salary, f.uah.id, '-5000'],
        [f.monoBlack, f.uah.id, '5000'],
      ],
      { kind: 'Income', description: 'Зарплата', datetime: '2026-03-01T10:00:00Z' },
    ),
    entry(
      [
        [f.monoBlack, f.uah.id, '-810.74'],
        [f.groceries, f.uah.id, '810.74'],
      ],
      { kind: 'Spending', description: 'Сільпо', datetime: '2026-03-10T12:32:00Z' },
    ),
    entry(
      [
        [f.salary, f.usd.id, '-120'],
        [f.monoBlack, f.usd.id, '120'],
      ],
      { kind: 'Income', description: 'Повернення', datetime: '2026-11-24T17:02:00Z' },
    ),
  ]);
}

const figures = () => text(all('.balance-item .amount'));
const address = (): string => TestBed.inject(Router).url;
const rows = () => text(all('.scroll-area .card.list .row-title'));

describe('the date of the balance on the account page', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-20T10:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    cleanUp();
  });

  it('Date of the balance survives a reload: with the register’s filter beside it, in either order', async () => {
    const l = mono();
    await startApp(l.state, `/accounts/${l.monoBlack.id}`);
    expect($<HTMLInputElement>('#account-date').value).toBe('2026-12-20');
    await pickDay('#account-date', '2026-03-05');
    expect(address()).toBe(`/accounts/${l.monoBlack.id}?date=2026-03-05`);
    expect(figures()).toEqual(['5 000,00 ₴']);

    all<HTMLButtonElement>('.pill-group .pill-filter')[2]!.click();
    await settle();
    const filtered = address();
    expect(filtered).toContain('date=2026-03-05');
    expect(filtered).toContain('asset=');
    expect(rows()).toEqual(['Повернення']);

    TestBed.resetTestingModule();
    cleanUp();
    await startApp(l.state, filtered);
    expect($<HTMLInputElement>('#account-date').value).toBe('2026-03-05');
    expect(figures()).toEqual(['5 000,00 ₴']);
    expect(rows()).toEqual(['Повернення']);

    await pickDay('#account-date', '2026-03-10');
    expect(address()).toContain('asset=');
    expect(address()).toContain('date=2026-03-10');
    expect(figures()).toEqual(['4 189,26 ₴']);
    expect(rows()).toEqual(['Повернення']);
  });

  it('puts today back to nothing in the address, and drops a date that is none', async () => {
    const l = mono();
    await startApp(l.state, `/accounts/${l.monoBlack.id}?date=2026-03-05`);
    expect(figures()).toEqual(['5 000,00 ₴']);
    await pickDay('#account-date', '2026-12-20');
    expect(address()).toBe(`/accounts/${l.monoBlack.id}`);
    expect(figures()).toEqual(['4 189,26 ₴', '120,00 $']);

    for (const bad of ['abc', '2026-12-20', '2026-13-01']) {
      TestBed.resetTestingModule();
      cleanUp();
      await startApp(l.state, `/accounts/${l.monoBlack.id}?date=${bad}`);
      expect(address(), bad).toBe(`/accounts/${l.monoBlack.id}`);
      expect($<HTMLInputElement>('#account-date').value).toBe('2026-12-20');
    }
  });

  it('leads back to «Рахунки» on a past date, and to the categories without it', async () => {
    const l = mono();
    await startApp(l.state, `/accounts/${l.monoBlack.id}`);
    expect($('.topbar-back').getAttribute('href')).toBe('/accounts');
    await pickDay('#account-date', '2026-03-05');
    expect($('.topbar-back').getAttribute('href')).toBe('/accounts?date=2026-03-05');
    await pickDay('#account-date', '2026-12-20');
    expect($('.topbar-back').getAttribute('href')).toBe('/accounts');

    TestBed.resetTestingModule();
    cleanUp();
    await startApp(l.state, `/accounts/${l.groceries.id}?date=2026-03-05`);
    expect($('.topbar-back').getAttribute('href')).toBe('/categories/expenses');
  });

  it('Typing a date: the values it passes through are held, and Enter commits one entry and one load', async () => {
    const l = mono();
    await startApp(l.state, `/accounts/${l.monoBlack.id}`);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
    const loads = () => l.state.calls.filter((c) => c === 'GET /api/balances').length;
    const before = loads();
    await typeDay(
      '#account-date',
      ['', '0002-03-05', '0020-03-05', '0202-03-05', '2026-03-05'],
      'none',
    );
    expect(navigate).not.toHaveBeenCalled();
    expect(loads()).toBe(before);
    expect(address()).toBe(`/accounts/${l.monoBlack.id}`);
    $<HTMLInputElement>('#account-date').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    await settle();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(address()).toBe(`/accounts/${l.monoBlack.id}?date=2026-03-05`);
    expect(loads()).toBe(before + 1);
    expect(figures()).toEqual(['5 000,00 ₴']);
  });

  it('Typing a date: leaving the field commits it, and an empty value is undone', async () => {
    const l = mono();
    await startApp(l.state, `/accounts/${l.monoBlack.id}?date=2026-03-05`);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
    await typeDay('#account-date', ['', '0002-03-10', '2026-03-10'], 'blur');
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(address()).toBe(`/accounts/${l.monoBlack.id}?date=2026-03-10`);

    await typeDay('#account-date', ['2026-03-1', ''], 'Enter');
    expect(address()).toBe(`/accounts/${l.monoBlack.id}?date=2026-03-10`);
    expect($<HTMLInputElement>('#account-date').value).toBe('2026-03-10');
    expect(figures()).toEqual(['4 189,26 ₴']);
  });

  it('drops a date that is none and an invalid filter parameter together', async () => {
    const l = mono();
    await startApp(l.state, `/accounts/${l.monoBlack.id}?date=abc&period=nonsense`);
    expect(address()).toBe(`/accounts/${l.monoBlack.id}`);
  });
});
