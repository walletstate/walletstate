import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import type { PriceRunView } from '../../api/generated';
import {
  $,
  all,
  button,
  choose,
  dialog,
  fill,
  submitDialog,
  text,
  toasts,
} from '../../../testing/entries-fixture';
import { genericError } from '../../core/errors/messages';
import { asset, fakeState, johnAdmin, wallet } from '../../../testing/fake-api';
import { priceRun, serverToday } from '../../../testing/fake-price-jobs';
import { cleanUp, settle, startApp } from '../../../testing/test-app';
import { pollMs } from './price-job-page';

const usd = asset('USD', 'Долар США', 'Fiat');
const btc = asset('BTC', 'Bitcoin', 'Crypto');
const xyz = asset('XYZ', 'Xyz Token', 'Crypto');
const reit = asset('REIT', 'Inzhur REIT', 'Fund');
const energy = asset('ENRG', 'Inzhur Energy', 'Fund');
const bond = asset('OVDP', 'ОВДП 2027', 'Bond');
const stock = asset('AAPL', 'Apple', 'Stock');

function admin(more: Partial<ReturnType<typeof fakeState>> = {}) {
  const state = fakeState({
    wallets: [wallet('10', 'Домашній')],
    assets: [usd, btc, xyz, reit, energy, bond, stock],
    ...more,
  });
  state.session = { ...state.session!, user: johnAdmin, walletId: wallet('10', '').id };
  state.users = [johnAdmin];
  return state;
}

const mapped = (a: { id: string; ticker: string; name: string; type: string }, key?: string) =>
  ({ asset: a.id, ticker: a.ticker, name: a.name, type: a.type, isActive: true, key }) as never;

const runRows = () => all('.runs tbody tr:not(.problems)');
const cells = (row: HTMLElement) => text(Array.from(row.querySelectorAll<HTMLElement>('td')));
/** An asset row as «chip name ticker», the key and the actions: the parts of the first cell are blocks. */
const assetRowOf = (row: HTMLElement) => [
  ['.chip', '.asset-cell > div > div', '.cell-sub']
    .map((q) => row.querySelector(q)!.textContent)
    .join(' '),
  ...Array.from(row.querySelectorAll('td'))
    .slice(1)
    .map((td) => td.textContent?.trim()),
];
const facts = () =>
  all('.detail-item').map((i) => [
    i.querySelector('.stat-label')!.textContent,
    i.querySelector('span:last-child')!.textContent,
  ]);
const assetRows = () => all('.report-table:not(.runs) tbody tr');
const menuItem = (label: string) =>
  all<HTMLButtonElement>('.menu .menu-item').find((b) => b.textContent?.trim() === label)!;

async function openMenu(row: HTMLElement): Promise<void> {
  row.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!.click();
  await settle();
}

describe('price job page', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }).setSystemTime('2026-12-15T10:00:00Z'));
  afterEach(() => {
    vi.useRealTimers();
    cleanUp();
  });

  it('shows what the job does, with a way back in the top bar', async () => {
    await startApp(admin(), '/admin/price-jobs/CoinGecko');
    expect($('h1').textContent).toBe('Криптовалюти (CoinGecko)');
    expect($('.topbar-back').textContent).toBe('Ціни з джерел');
    expect($('.topbar-back').getAttribute('href')).toBe('/admin/price-jobs');
    expect(facts()).toEqual([
      ['Джерело', 'api.coingecko.com, безкоштовний доступ'],
      ['Розклад', 'Щодня о 03:00 за Києвом'],
      ['Що завантажує', 'Обрані активи, ціна до USD'],
      ['Можна дозавантажити', 'До 365 днів назад'],
    ]);
  });

  it('says how far back each job can be reloaded', async () => {
    const reloads = async (job: string) => {
      await startApp(admin(), `/admin/price-jobs/${job}`);
      const value = facts()[3]![1];
      cleanUp();
      TestBed.resetTestingModule();
      return value;
    };
    expect(await reloads('NbuRates')).toBe('Будь-яку минулу дату або проміжок');
    expect(await reloads('Inzhur')).toBe('Лише сьогодні: історії джерело не віддає');
  });

  it('lists the runs with who started them, dates, duration, status and prices', async () => {
    const state = admin({
      priceRuns: {
        NbuRates: [
          priceRun('NbuRates', '2026-11-01', '2026-11-30', {
            trigger: 'Manual',
            requestedBy: johnAdmin.id,
            startedAt: '2026-12-15T09:00:00Z',
            finishedAt: '2026-12-15T09:04:05Z',
            status: 'Succeeded',
            pricesWritten: 1230,
          }),
          priceRun('NbuRates', '2026-12-14', '2026-12-14', {
            startedAt: '2026-12-14T01:00:00Z',
            finishedAt: '2026-12-14T01:01:12Z',
            status: 'Failed',
            pricesWritten: 0,
            problemCount: 1,
          }),
          priceRun('NbuRates', '2025-12-31', '2026-01-02', { pricesWritten: 3 }),
        ],
      },
    });
    await startApp(state, '/admin/price-jobs/NbuRates');
    expect(text(all('.runs thead th'))).toEqual([
      'Запуск',
      'Дати',
      'Почато',
      'Тривалість',
      'Статус',
      'Цін',
    ]);
    const rows = runRows().map(cells);
    expect(rows[0]).toEqual([
      'Вручну · John',
      '01.11–30.11.2026',
      expect.stringMatching(/^Сьогодні, \d\d:\d\d$/),
      '4 хв 5 с',
      'Успішно',
      '1 230',
    ]);
    expect(rows[1]).toEqual([
      'За розкладом',
      '14.12.2026',
      expect.stringMatching(/^Вчора, \d\d:\d\d$/),
      '1 хв 12 с',
      'Не вдалося',
      '0',
    ]);
    expect(rows[2]![1]).toBe('31.12.2025–02.01.2026');
  });

  it('has no «Активи» for the NBU, only the note that currencies come from the catalogue', async () => {
    await startApp(admin(), '/admin/price-jobs/NbuRates');
    expect(text(all('.card-head-main h3'))).toEqual(['Про завдання']);
    expect(document.body.textContent).toContain(
      'Валюти беруться з каталогу за кодом ISO 4217, тому окремо додавати активи не треба.',
    );
  });

  it('says there are no runs and no assets yet, each with its next step', async () => {
    await startApp(admin(), '/admin/price-jobs/BondAccrual');
    expect(text(all('.empty h3'))).toEqual(['Ще не було запусків', 'Активів ще немає']);
    expect(text(all('.empty p'))[1]).toBe(
      'Додайте глобальні облігації з умовами, ціну яких рахувати щодня.',
    );
    expect(text(all('.empty button'))).toEqual(['Додати актив']);
  });

  it('shows a failed load of the runs with a retry', async () => {
    const state = admin();
    state.failing = ['GET /api/admin/price-jobs/NbuRates/runs'];
    await startApp(state, '/admin/price-jobs/NbuRates');
    expect($('.error-state h3').textContent).toBe('Не вдалося завантажити запуски');
    state.failing = [];
    $<HTMLButtonElement>('.error-state button').click();
    await settle();
    expect(all('.error-state')).toHaveLength(0);
    expect(text(all('.empty h3'))).toEqual(['Ще не було запусків']);
  });

  it('says the job does not exist', async () => {
    await startApp(admin(), '/admin/price-jobs/Nope');
    expect($('.error-state h3').textContent).toBe('Не вдалося завантажити завдання');
    expect($('.error-state p').textContent).toBe('Такого завдання немає. Поверніться до списку.');
  });

  it('shows more runs, a page at a time', async () => {
    const state = admin({
      runPageSize: 2,
      priceRuns: {
        NbuRates: [
          priceRun('NbuRates', '2026-12-15', '2026-12-15'),
          priceRun('NbuRates', '2026-12-14', '2026-12-14'),
          priceRun('NbuRates', '2026-12-13', '2026-12-13'),
        ],
      },
    });
    await startApp(state, '/admin/price-jobs/NbuRates');
    expect(runRows()).toHaveLength(2);
    button('Показати ще').click();
    await settle();
    expect(runRows().map((r) => cells(r)[1])).toEqual(['15.12.2026', '14.12.2026', '13.12.2026']);
    expect(all('button').some((b) => b.textContent?.trim() === 'Показати ще')).toBe(false);
  });

  describe('problems of a run', () => {
    const partly = (job: 'CoinGecko' | 'NbuRates', asset: string) =>
      priceRun(job, '2026-12-15', '2026-12-15', {
        status: 'PartlyFailed',
        trigger: 'Schedule',
        problemCount: 3,
        problems: [
          {
            asset: asset as never,
            date: '2026-12-15',
            message: 'CoinGecko не має ціни для «no-such-coin»',
          },
        ],
      });

    it('lists them under the opened run with the ticker, the date and the message', async () => {
      const run = partly('CoinGecko', xyz.id);
      const state = admin({
        priceRuns: { CoinGecko: [run] },
        priceMappings: { CoinGecko: [mapped(btc, 'bitcoin'), mapped(xyz, 'no-such-coin')] },
      });
      await startApp(state, '/admin/price-jobs/CoinGecko');
      expect(all('.problem-list')).toHaveLength(0);
      $<HTMLButtonElement>('.run-who').click();
      await settle();
      expect($('.run-who').getAttribute('aria-expanded')).toBe('true');
      expect(text(all('.problem-list li'))).toEqual([
        'XYZ15.12.2026CoinGecko не має ціни для «no-such-coin»',
      ]);
      expect($('.problems .form-note').textContent?.trim()).toBe('і ще 2 проблеми');
      $<HTMLButtonElement>('.run-who').click();
      await settle();
      expect(all('.problem-list')).toHaveLength(0);
    });

    it('names an asset of a job without a mapping from the catalogue', async () => {
      const state = admin({ priceRuns: { NbuRates: [partly('NbuRates', usd.id)] } });
      await startApp(state, '/admin/price-jobs/NbuRates');
      $<HTMLButtonElement>('.run-who').click();
      await settle();
      expect(text(all('.problem-list .mono'))).toEqual(['USD']);
    });

    it('says a run had no problems', async () => {
      const state = admin({
        priceRuns: { NbuRates: [priceRun('NbuRates', '2026-12-15', '2026-12-15')] },
      });
      await startApp(state, '/admin/price-jobs/NbuRates');
      $<HTMLButtonElement>('.run-who').click();
      await settle();
      expect($('.problems').textContent?.trim()).toBe('Проблем немає.');
    });
  });

  describe('a running run', () => {
    const running = (): PriceRunView =>
      priceRun('NbuRates', '2026-11-01', '2026-11-30', {
        trigger: 'Manual',
        requestedBy: johnAdmin.id,
        status: 'Running',
        finishedAt: null,
        pricesWritten: 0,
      });
    const reads = (state: ReturnType<typeof admin>) =>
      state.calls.filter((c) => c.startsWith('GET /api/admin/price-runs/')).length;

    beforeEach(() => {
      vi.useRealTimers();
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
      vi.setSystemTime('2026-12-15T10:00:00Z');
    });

    it('shows «Триває» and changes to its final status every 5 seconds without reloading', async () => {
      const run = running();
      const state = admin({ priceRuns: { NbuRates: [run] } });
      await startApp(state, '/admin/price-jobs/NbuRates');
      expect(cells(runRows()[0]!).slice(3)).toEqual(['—', 'Триває', '—']);
      expect($('.runs .pill').className).toContain('pill-dot');

      await vi.advanceTimersByTimeAsync(pollMs - 1);
      expect(reads(state)).toBe(0);
      await vi.advanceTimersByTimeAsync(1);
      await settle();
      expect(reads(state)).toBe(1);
      expect(cells(runRows()[0]!)[4]).toBe('Триває');

      state.priceRuns!.NbuRates![0] = {
        ...run,
        status: 'Succeeded',
        startedAt: '2026-12-15T10:00:00Z',
        finishedAt: '2026-12-15T10:00:09Z',
        pricesWritten: 30,
      };
      await vi.advanceTimersByTimeAsync(pollMs);
      await settle();
      expect(cells(runRows()[0]!).slice(3)).toEqual(['9 с', 'Успішно', '30']);

      const seen = reads(state);
      await vi.advanceTimersByTimeAsync(pollMs * 3);
      expect(reads(state)).toBe(seen);
    });

    it('stops asking when the page is left', async () => {
      const state = admin({ priceRuns: { NbuRates: [running()] } });
      const harness = await startApp(state, '/admin/price-jobs/NbuRates');
      await harness.navigateByUrl('/admin/price-jobs');
      await settle();
      await vi.advanceTimersByTimeAsync(pollMs * 3);
      expect(reads(state)).toBe(0);
    });

    it('does not start a read while the previous one is still in flight', async () => {
      const state = admin({ priceRuns: { NbuRates: [running()] }, runReadDelay: 8000 });
      await startApp(state, '/admin/price-jobs/NbuRates');
      await vi.advanceTimersByTimeAsync(pollMs);
      expect(reads(state)).toBe(1);
      await vi.advanceTimersByTimeAsync(pollMs);
      expect(reads(state)).toBe(1);
      await vi.advanceTimersByTimeAsync(3000);
      await vi.advanceTimersByTimeAsync(pollMs * 2);
      expect(reads(state)).toBe(2);
    });

    it('does not ask when nothing is running', async () => {
      const state = admin({
        priceRuns: { NbuRates: [priceRun('NbuRates', '2026-12-15', '2026-12-15')] },
      });
      await startApp(state, '/admin/price-jobs/NbuRates');
      await vi.advanceTimersByTimeAsync(pollMs * 3);
      expect(reads(state)).toBe(0);
    });
  });

  describe('run dialog', () => {
    const open = async (job: string, more: Partial<ReturnType<typeof fakeState>> = {}) => {
      const state = admin(more);
      await startApp(state, `/admin/price-jobs/${job}`);
      button('Запустити').click();
      await settle();
      return state;
    };

    it('runs a range chosen with «Проміжок», and the run appears on top as «Триває»', async () => {
      const state = await open('NbuRates');
      expect($('.modal-head h2').textContent).toBe('Запустити «Курси НБУ»');
      expect(text(all('.cdk-dialog-container .segmented button'))).toEqual([
        'Одна дата',
        'Проміжок',
      ]);
      expect($<HTMLInputElement>('#run-from').value).toBe('2026-12-15');
      button('Проміжок').click();
      await settle();
      await fill('#run-from', '2026-11-01');
      await fill('#run-to', '2026-11-30');
      expect(dialog().textContent).toContain('до 366 днів');
      await submitDialog();
      expect(state.runRequests).toEqual([
        { job: 'NbuRates', from: '2026-11-01', to: '2026-11-30' },
      ]);
      expect(all('.cdk-dialog-container')).toHaveLength(0);
      expect(cells(runRows()[0]!)).toEqual([
        'Вручну · John',
        '01.11–30.11.2026',
        expect.stringMatching(/^Сьогодні, \d\d:\d\d$/),
        '—',
        'Триває',
        '—',
      ]);
    });

    it('runs one date by default, today', async () => {
      const state = await open('NbuRates');
      await submitDialog();
      expect(state.runRequests).toEqual([
        { job: 'NbuRates', from: '2026-12-15', to: '2026-12-15' },
      ]);
    });

    it('offers only today for a job whose source has no history', async () => {
      const state = await open('Inzhur');
      expect(all('.cdk-dialog-container .segmented')).toHaveLength(0);
      const date = $<HTMLInputElement>('#run-today');
      expect(date.disabled).toBe(true);
      expect(date.value).toBe('15.12.2026, сьогодні');
      expect(dialog().textContent).toContain('лише сьогоднішню');
      await submitDialog();
      expect(state.runRequests).toEqual([{ job: 'Inzhur', from: '2026-12-15', to: '2026-12-15' }]);
    });

    it("takes today from the server's market-data zone, not from the browser", async () => {
      vi.setSystemTime('2026-12-16T10:00:00Z');
      const state = await open('CoinGecko');
      expect(serverToday).toBe('2026-12-15');
      expect($<HTMLInputElement>('#run-from').value).toBe('2026-12-15');
      expect($('#run-from').getAttribute('max')).toBe('2026-12-15');
      expect($('#run-from').getAttribute('min')).toBe('2025-12-15');
      await fill('#run-from', '2026-12-16');
      await submitDialog();
      expect(dialog().querySelector('.field-error')?.textContent).toBe(
        'Дата не може бути пізнішою за сьогодні.',
      );
      await fill('#run-from', '2026-12-15');
      await submitDialog();
      expect(state.runRequests).toEqual([
        { job: 'CoinGecko', from: '2026-12-15', to: '2026-12-15' },
      ]);
    });

    it('keeps a date within the history of the job', async () => {
      await open('CoinGecko');
      expect($('#run-from').getAttribute('min')).toBe('2025-12-15');
      expect($('#run-from').getAttribute('max')).toBe('2026-12-15');
      expect(dialog().textContent).toContain('Найраніша дата — 15.12.2025.');
      await fill('#run-from', '2025-12-01');
      await submitDialog();
      expect(dialog().querySelector('.field-error')?.textContent).toBe(
        'Найраніша дата — 15.12.2025.',
      );
      expect(all('.cdk-dialog-container')).toHaveLength(1);
    });

    it('says what is wrong with a range before asking the server', async () => {
      const state = await open('NbuRates');
      button('Проміжок').click();
      await settle();
      await fill('#run-from', '2026-11-30');
      await fill('#run-to', '2026-11-01');
      await submitDialog();
      expect(text(all('.cdk-dialog-container .field-error'))).toEqual([
        'Кінець проміжку не може бути раніше за початок.',
      ]);
      await fill('#run-from', '2025-01-01');
      await fill('#run-to', '2026-12-16');
      await submitDialog();
      expect(text(all('.cdk-dialog-container .field-error'))).toEqual([
        'Дата не може бути пізнішою за сьогодні.',
      ]);
      await fill('#run-to', '2026-12-15');
      await submitDialog();
      expect(text(all('.cdk-dialog-container .field-error'))).toEqual([
        'Один запуск охоплює не більше 366 днів.',
      ]);
      await fill('#run-from', '');
      await submitDialog();
      expect(text(all('.cdk-dialog-container .field-error'))).toEqual(['Введіть дату.']);
      expect(state.runRequests).toBeUndefined();
    });
  });

  describe('mapping', () => {
    it('lists the mapped assets with their keys, ordered by ticker', async () => {
      const state = admin({
        priceMappings: { CoinGecko: [mapped(xyz, 'no-such-coin'), mapped(btc, 'bitcoin')] },
      });
      await startApp(state, '/admin/price-jobs/CoinGecko');
      expect(text(all('.report-table:not(.runs) thead th'))).toEqual([
        'Актив',
        'Ключ у джерелі',
        'Дії',
      ]);
      expect(assetRows().map(assetRowOf)).toEqual([
        ['BTC Bitcoin BTC', 'bitcoin', ''],
        ['XYZ Xyz Token XYZ', 'no-such-coin', ''],
      ]);
      expect(text(all('.card-head-main .form-note')).pop()).toBe(
        '2 активи · ключ — id монети на CoinGecko',
      );
    });

    it('maps a fund: the picker has the global funds that are not mapped yet', async () => {
      const state = admin({ priceMappings: { Inzhur: [mapped(energy, 'inzhur-energy')] } });
      await startApp(state, '/admin/price-jobs/Inzhur');
      button('Додати актив').click();
      await settle();
      expect($('.modal-head h2').textContent).toBe('Додати актив до «Фонди Inzhur»');
      expect(text(all('#map-asset option'))).toEqual(['Оберіть актив', 'REIT · Inzhur REIT']);
      await choose($<HTMLSelectElement>('#map-asset'), 'REIT');
      await fill('#map-key', ' inzhur-reit ');
      await submitDialog();
      expect(all('.cdk-dialog-container')).toHaveLength(0);
      expect(assetRows().map(assetRowOf)).toEqual([
        ['ENR Inzhur Energy ENRG', 'inzhur-energy', ''],
        ['REI Inzhur REIT REIT', 'inzhur-reit', ''],
      ]);
      expect(state.priceMappings!.Inzhur!.map((m) => m.key)).toEqual([
        'inzhur-energy',
        'inzhur-reit',
      ]);
    });

    it('shows a taken key on «Ключ у джерелі» and keeps the dialog open', async () => {
      const state = admin({ priceMappings: { Inzhur: [mapped(energy, 'inzhur-reit')] } });
      await startApp(state, '/admin/price-jobs/Inzhur');
      button('Додати актив').click();
      await settle();
      await choose($<HTMLSelectElement>('#map-asset'), 'REIT');
      await fill('#map-key', 'inzhur-reit');
      await submitDialog();
      expect(all('.cdk-dialog-container')).toHaveLength(1);
      expect($('#map-key-error').textContent).toBe('Цей ключ уже має інший актив');
      expect($('#map-key').className).toContain('is-error');
    });

    it('asks for the asset and the key before sending', async () => {
      const state = admin();
      await startApp(state, '/admin/price-jobs/CoinGecko');
      button('Додати актив').click();
      await settle();
      await submitDialog();
      expect(text(all('.cdk-dialog-container .field-error'))).toEqual([
        'Оберіть актив.',
        'Введіть ключ.',
      ]);
      expect(state.calls.some((c) => c.startsWith('POST'))).toBe(false);
    });

    it('refuses a key longer than 128 characters on the field', async () => {
      const state = admin();
      await startApp(state, '/admin/price-jobs/CoinGecko');
      button('Додати актив').click();
      await settle();
      await choose($<HTMLSelectElement>('#map-asset'), 'BTC');
      await fill('#map-key', 'x'.repeat(129));
      await submitDialog();
      expect($('#map-key-error').textContent).toBe('Ключ має бути не довшим за 128 символів.');
      expect(state.calls.some((c) => c.startsWith('POST'))).toBe(false);
    });

    it('maps a bond without a key', async () => {
      const state = admin();
      await startApp(state, '/admin/price-jobs/BondAccrual');
      button('Додати актив').click();
      await settle();
      expect(all('#map-key')).toHaveLength(0);
      await choose($<HTMLSelectElement>('#map-asset'), 'OVDP');
      await submitDialog();
      expect(assetRows().map(assetRowOf)).toEqual([['OVD ОВДП 2027 OVDP', '']]);
      expect(text(all('.report-table:not(.runs) thead th'))).toEqual(['Актив', 'Дії']);
    });

    it('changes a key from the row menu', async () => {
      const state = admin({ priceMappings: { CoinGecko: [mapped(btc, 'bitcoin')] } });
      await startApp(state, '/admin/price-jobs/CoinGecko');
      await openMenu(assetRows()[0]!);
      expect(all('.menu .menu-item').map((i) => i.textContent?.trim())).toEqual([
        'Змінити ключ',
        'Прибрати',
      ]);
      menuItem('Змінити ключ').click();
      await settle();
      expect($('.modal-head h2').textContent).toBe('Ключ у джерелі для BTC');
      expect($<HTMLInputElement>('#map-key').value).toBe('bitcoin');
      expect(all('#map-asset')).toHaveLength(0);
      await fill('#map-key', 'bitcoin-2');
      await submitDialog();
      expect(assetRowOf(assetRows()[0]!)[1]).toBe('bitcoin-2');
    });

    it('removes an asset after a confirmation, and the prices stay', async () => {
      const state = admin({
        priceMappings: { CoinGecko: [mapped(btc, 'bitcoin'), mapped(xyz, 'no-such-coin')] },
      });
      await startApp(state, '/admin/price-jobs/CoinGecko');
      await openMenu(assetRows()[1]!);
      menuItem('Прибрати').click();
      await settle();
      expect(dialog().textContent).toContain('Уже завантажені ціни залишаться.');
      button('Скасувати').click();
      await settle();
      expect(assetRows()).toHaveLength(2);
      await openMenu(assetRows()[1]!);
      menuItem('Прибрати').click();
      await settle();
      $<HTMLButtonElement>('.cdk-dialog-container .btn-danger').click();
      await settle();
      expect(state.priceMappings!.CoinGecko!.map((m) => m.ticker)).toEqual(['BTC']);
      expect(assetRows()).toHaveLength(1);
    });

    it('keeps the row and shows the error when removing fails on the network', async () => {
      const state = admin({ priceMappings: { CoinGecko: [mapped(btc, 'bitcoin')] } });
      state.offline = [`DELETE /api/admin/price-jobs/CoinGecko/assets/${btc.id}`];
      await startApp(state, '/admin/price-jobs/CoinGecko');
      await openMenu(assetRows()[0]!);
      menuItem('Прибрати').click();
      await settle();
      $<HTMLButtonElement>('.cdk-dialog-container .btn-danger').click();
      await settle();
      expect(assetRows()).toHaveLength(1);
      expect(toasts().map((m) => m[0])).toEqual([genericError]);
    });

    it('keeps the row when the server refuses the removal', async () => {
      const state = admin({ priceMappings: { CoinGecko: [mapped(btc, 'bitcoin')] } });
      state.failing = [`DELETE /api/admin/price-jobs/CoinGecko/assets/${btc.id}`];
      await startApp(state, '/admin/price-jobs/CoinGecko');
      await openMenu(assetRows()[0]!);
      menuItem('Прибрати').click();
      await settle();
      $<HTMLButtonElement>('.cdk-dialog-container .btn-danger').click();
      await settle();
      expect(assetRows()).toHaveLength(1);
      expect(toasts()).toHaveLength(1);
    });

    it('drops the row when the asset was already removed elsewhere', async () => {
      const state = admin({ priceMappings: { CoinGecko: [mapped(btc, 'bitcoin')] } });
      await startApp(state, '/admin/price-jobs/CoinGecko');
      state.priceMappings!.CoinGecko = [];
      await openMenu(assetRows()[0]!);
      menuItem('Прибрати').click();
      await settle();
      $<HTMLButtonElement>('.cdk-dialog-container .btn-danger').click();
      await settle();
      expect(assetRows()).toHaveLength(0);
      expect(toasts()).toHaveLength(0);
    });

    it('goes to the job from the list of jobs', async () => {
      await startApp(admin(), '/admin/price-jobs');
      $<HTMLAnchorElement>('.jobs-wide .job-name[href$="/Inzhur"]').click();
      await settle();
      expect(TestBed.inject(Router).url).toBe('/admin/price-jobs/Inzhur');
    });
  });
});
