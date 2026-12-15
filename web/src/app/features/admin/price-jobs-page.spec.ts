import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { $, all, dialog, submitDialog, text } from '../../../testing/entries-fixture';
import { fakeState, johnAdmin, wallet } from '../../../testing/fake-api';
import { priceRun } from '../../../testing/fake-price-jobs';
import { cleanUp, settle, startApp } from '../../../testing/test-app';

function admin(more: Partial<ReturnType<typeof fakeState>> = {}) {
  const state = fakeState({ wallets: [wallet('10', 'Домашній')], ...more });
  state.session = { ...state.session!, user: johnAdmin, walletId: wallet('10', '').id };
  return state;
}

const wide = () => all('.jobs-wide tbody tr');
const phone = () => all('.jobs-phone .row');

describe('price jobs page', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }).setSystemTime('2026-12-15T10:00:00Z'));
  afterEach(() => {
    vi.useRealTimers();
    cleanUp();
  });

  it('is in the admin side bar after «Користувачі»', async () => {
    await startApp(admin(), '/admin/price-jobs');
    const links = all('.sidenav .navlink').map((a) => a.textContent?.trim());
    expect(links.slice(-2)).toEqual(['Користувачі', 'Ціни з джерел']);
    expect($('.sidenav .navlink.active').textContent?.trim()).toBe('Ціни з джерел');
    expect($('h1').textContent).toBe('Ціни з джерел');
  });

  it('lists the four jobs with their last run and next run', async () => {
    const state = admin({
      priceRuns: {
        NbuRates: [priceRun('NbuRates', '2026-12-15', '2026-12-15', { pricesWritten: 41 })],
        CoinGecko: [
          priceRun('CoinGecko', '2026-12-15', '2026-12-15', {
            status: 'PartlyFailed',
            pricesWritten: 99,
            problemCount: 1,
          }),
        ],
        Inzhur: [
          priceRun('Inzhur', '2026-12-15', '2026-12-15', { status: 'Failed', pricesWritten: 0 }),
        ],
      },
    });
    await startApp(state, '/admin/price-jobs');
    expect(wide().map((r) => r.querySelector('.job-name')?.textContent)).toEqual([
      'Курси НБУ',
      'Криптовалюти (CoinGecko)',
      'Фонди Inzhur',
      'ОВДП: накопичений купон',
    ]);
    const last = (i: number) => text([wide()[i]!.querySelectorAll<HTMLElement>('td')[1]!])[0];
    expect(last(0)).toMatch(/^Успішно Сьогодні, \d\d:\d\d · 41 ціна$/);
    expect(last(1)).toMatch(/^З проблемами Сьогодні, \d\d:\d\d · 99 цін · 1 проблема$/);
    expect(last(2)).toMatch(/^Не вдалося Сьогодні, \d\d:\d\d · 0 цін$/);
    expect(last(3)).toBe('Ще не запускалось');
    expect(wide().map((r) => r.querySelectorAll('td')[2]?.textContent?.trim())).toEqual(
      Array(4).fill(expect.stringMatching(/^Завтра о \d\d:\d\d$/)),
    );
    expect(wide()[0]!.querySelector('.job-name')!.getAttribute('href')).toBe(
      '/admin/price-jobs/NbuRates',
    );
  });

  it('shows the same jobs as rows with a run button on a phone', async () => {
    await startApp(admin(), '/admin/price-jobs');
    expect(phone().map((r) => r.querySelector('.row-title')?.textContent)).toEqual([
      'Курси НБУ',
      'Криптовалюти (CoinGecko)',
      'Фонди Inzhur',
      'ОВДП: накопичений купон',
    ]);
    expect(phone()[0]!.querySelector('button')!.getAttribute('aria-label')).toBe(
      'Запустити «Курси НБУ»',
    );
  });

  it('starts a run from the list and opens the job', async () => {
    const state = admin();
    await startApp(state, '/admin/price-jobs');
    wide()[0]!.querySelector<HTMLButtonElement>('button')!.click();
    await settle();
    expect($('.modal-head h2').textContent).toBe('Запустити «Курси НБУ»');
    await submitDialog();
    expect(state.runRequests).toEqual([{ job: 'NbuRates', from: '2026-12-15', to: '2026-12-15' }]);
    expect(TestBed.inject(Router).url).toBe('/admin/price-jobs/NbuRates');
    expect(all('.runs tbody tr')).toHaveLength(1);
  });

  it('keeps the dialog open with the reason when the job is already running', async () => {
    const state = admin({
      priceRuns: {
        NbuRates: [priceRun('NbuRates', '2026-12-15', '2026-12-15', { status: 'Running' })],
      },
    });
    await startApp(state, '/admin/price-jobs');
    wide()[0]!.querySelector<HTMLButtonElement>('button')!.click();
    await settle();
    await submitDialog();
    expect(dialog().querySelector('.form-error')?.textContent).toContain(
      'Завдання вже виконується',
    );
  });

  it('shows a failed load with a retry', async () => {
    const state = admin();
    state.failing = ['GET /api/admin/price-jobs'];
    await startApp(state, '/admin/price-jobs');
    expect($('.error-state h3').textContent).toBe('Не вдалося завантажити завдання');
    state.failing = [];
    $<HTMLButtonElement>('.error-state button').click();
    await settle();
    expect(wide()).toHaveLength(4);
  });

  it('is closed to a member', async () => {
    const state = fakeState({ wallets: [wallet('10', 'Домашній')] });
    state.session = { ...state.session!, walletId: wallet('10', '').id };
    await startApp(state, '/admin/price-jobs');
    expect(TestBed.inject(Router).url).not.toContain('/admin');
  });
});
