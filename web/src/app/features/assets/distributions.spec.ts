import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import type { AssetId, Distributions } from '../../api/generated';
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
import {
  asset,
  fakeState,
  johnAdmin,
  wallet,
  walletAsset,
  walletAssets,
} from '../../../testing/fake-api';
import { cleanUp, settle, startApp } from '../../../testing/test-app';

const uah = asset('UAH', 'Гривня', 'Fiat', { symbol: '₴' });
const usd = asset('USD', 'Долар США', 'Fiat', { symbol: '$' });
const global = asset('INZHUR', 'Inzhur REIT', 'Fund', {
  scale: 0,
  identifiers: { isin: 'UA4000227045' },
});
const own = asset('ULIS', 'ULIS Systematic', 'Fund', { scope: 'Wallet', scale: 0 });
const apple = asset('AAPL', 'Apple', 'Stock', { scope: 'Wallet', scale: 0 });

const pay = (payDate: string, amount: string, recordDate: string | null = null) => ({
  payDate,
  recordDate,
  amount,
  asset: uah.id as AssetId,
});

function monthly(): Distributions {
  return {
    asset: global.id,
    frequency: 'Monthly',
    payments: [
      pay('2026-01-20', '1.00'),
      pay('2026-02-20', '1.01'),
      pay('2026-03-20', '1.05'),
      pay('2026-04-20', '1.05', '2026-03-31'),
      pay('2026-05-20', '1.08', '2026-04-30'),
      pay('2026-06-20', '1.10', '2026-05-31'),
    ],
  };
}

function state(admin = false) {
  const s = fakeState({
    wallets: [wallet('10', 'Домашній')],
    assets: [uah, usd, global, own, apple],
    walletAssets: walletAssets(walletAsset(uah), walletAsset(usd), walletAsset(global)),
    distributions: [monthly()],
  });
  s.session = {
    ...s.session!,
    ...(admin ? { user: johnAdmin } : {}),
    walletId: wallet('10', '').id,
  };
  return s;
}

const section = () => $('#distributions-title').closest('section')!;
const rows = () =>
  Array.from(section().querySelectorAll('tbody tr')).map((r) =>
    text(Array.from(r.querySelectorAll<HTMLElement>('th, td'))).join(' | '),
  );
const input = (label: string) => $<HTMLInputElement>(`input[aria-label="${label}"]`);

describe('distributions on the asset page', () => {
  afterEach(cleanUp);

  it('lists the announced payments of a global fund newest first, read-only for a member', async () => {
    await startApp(state(), `/assets/${global.id}`);
    expect($('#distributions-title').textContent).toBe('Виплати');
    expect(section().textContent!.replace(/\s/g, ' ')).toContain(
      'Однакові для всіх власників · веде адміністратор',
    );
    const stats = text(Array.from(section().querySelectorAll<HTMLElement>('.detail-item')));
    expect(stats).toEqual([
      'ЧастотаЩомісяця',
      'Остання1,10 ₴на одиницю · 20 чер 2026',
      'Оголошено6 виплатз 20 січ 2026',
    ]);
    expect(rows()).toEqual([
      '20 чер 2026 | 31 тра 2026 | 1,10 ₴',
      '20 тра 2026 | 30 кві 2026 | 1,08 ₴',
      '20 кві 2026 | 31 бер 2026 | 1,05 ₴',
      '20 бер 2026 | — | 1,05 ₴',
    ]);
    button('Показати ще 2').click();
    await settle();
    expect(rows()).toHaveLength(6);
    expect(text(all('button'))).not.toContain('Виплати…');
  });

  it('is shown for funds and stocks only', async () => {
    await startApp(state(), `/assets/${uah.id}`);
    expect(document.querySelector('#distributions-title')).toBeNull();
  });

  it('says a global fund has no payments yet', async () => {
    const s = state();
    s.distributions = [];
    await startApp(s, `/assets/${global.id}`);
    expect(section().textContent).toContain('Виплат ще не задано');
    expect(text(all('button'))).not.toContain('Виплати…');
  });

  it('lets a member set the payments of an own fund, with the next date filled in by the frequency', async () => {
    const s = state();
    await startApp(s, `/assets/${own.id}`);
    expect(section().textContent).toContain('Власний актив · ці виплати бачить лише цей гаманець');
    button('Виплати…').click();
    await settle();
    expect(dialog().querySelector('h2')?.textContent).toBe('Виплати');
    await choose($<HTMLSelectElement>('#distribution-frequency'), 'Щокварталу');
    button('Нова виплата').click();
    await settle();
    expect(input('Виплата 1: дата виплати').value).toBe('');
    expect($<HTMLSelectElement>('select[aria-label="Виплата 1: валюта"]').value).toBe(uah.id);
    await fill('input[aria-label="Виплата 1: дата виплати"]', '2026-03-31');
    await fill('input[aria-label="Виплата 1: на одиницю"]', '3,4');
    button('Нова виплата').click();
    await settle();
    expect(input('Виплата 1: дата виплати').value).toBe('2026-06-30');
    expect(input('Виплата 1: на одиницю').value).toBe('3,4');
    expect(input('Виплата 2: дата виплати').value).toBe('2026-03-31');
    await submitDialog();
    expect(toasts()[0]?.[0]).toBe('Виплати збережено');
    expect(s.distributions?.find((d) => d.asset === own.id)).toMatchObject({
      frequency: 'Quarterly',
      payments: [
        { payDate: '2026-03-31', recordDate: null, amount: '3.4', asset: uah.id },
        { payDate: '2026-06-30', recordDate: null, amount: '3.4', asset: uah.id },
      ],
    });
    expect(rows()).toEqual(['30 чер 2026 | — | 3,40 ₴', '31 бер 2026 | — | 3,40 ₴']);
  });

  it('shows the mistakes on the rows and saves nothing', async () => {
    const s = state();
    await startApp(s, `/assets/${own.id}`);
    button('Виплати…').click();
    await settle();
    button('Нова виплата').click();
    await settle();
    await fill('input[aria-label="Виплата 1: дата виплати"]', '2026-03-31');
    await fill('input[aria-label="Виплата 1: дата реєстру"]', '2026-04-05');
    await fill('input[aria-label="Виплата 1: на одиницю"]', '1,123456789');
    button('Нова виплата').click();
    await settle();
    await fill('input[aria-label="Виплата 1: дата виплати"]', '2026-03-31');
    await fill('input[aria-label="Виплата 1: на одиницю"]', '');
    await submitDialog();
    const errors = text(all('.cdk-dialog-container .field-error'));
    expect(errors).toContain('На цю дату вже є виплата.');
    expect(errors).toContain('Дата реєстру не може бути пізніше дати виплати.');
    expect(errors).toContain('Не більше 8 знаків після коми для суми за одиницю.');
    expect(errors).toContain('Введіть суму.');
    expect(s.calls.some((c) => c.startsWith('PUT'))).toBe(false);
  });

  it('removes the payments after a confirmation', async () => {
    const s = state();
    s.distributions = [{ ...monthly(), asset: own.id }];
    await startApp(s, `/assets/${own.id}`);
    button('Виплати…').click();
    await settle();
    button('Прибрати виплати').click();
    await settle();
    expect(document.body.textContent).toContain('Прибрати виплати?');
    $('.btn-danger').click();
    await settle();
    expect(s.distributions).toEqual([]);
    expect(toasts()[0]?.[0]).toBe('Виплати прибрано');
    expect(section().textContent).toContain('Виплат ще не задано');
  });

  it('closes the dialog when the payments are already gone on removal', async () => {
    const s = state();
    s.distributions = [{ ...monthly(), asset: own.id }];
    await startApp(s, `/assets/${own.id}`);
    button('Виплати…').click();
    await settle();
    s.distributions = [];
    button('Прибрати виплати').click();
    await settle();
    $('.btn-danger').click();
    await settle();
    expect(document.querySelector('.cdk-dialog-container')).toBeNull();
    expect(toasts()[0]?.[0]).toBe('Не вдалося прибрати виплати');
    expect(section().textContent).toContain('Виплат ще не задано');
  });

  it('keeps the type of a fund that has payments', async () => {
    const s = state();
    s.distributions = [{ ...monthly(), asset: own.id }];
    await startApp(s, `/assets/${own.id}`);
    button('Редагувати').click();
    await settle();
    await choose($<HTMLSelectElement>('#asset-type'), 'Акція');
    await submitDialog();
    expect(dialog().textContent).toBeTruthy();
    expect(s.assets.find((a) => a.id === own.id)?.type).toBe('Fund');
  });
});

describe('distributions on the administration page', () => {
  afterEach(cleanUp);

  it('adds the next monthly payment prefilled, and members then see it', async () => {
    const s = state(true);
    await startApp(s, `/admin/assets/${global.id}`);
    expect(section().textContent).toContain('Однакові для всіх власників · ви їх ведете');
    button('Виплати…').click();
    await settle();
    expect(dialog().querySelector('.modal-title span')?.textContent).toBe(
      'Inzhur REIT · глобальний актив',
    );
    button('Нова виплата').click();
    await settle();
    expect(input('Виплата 1: дата виплати').value).toBe('2026-07-20');
    expect(input('Виплата 1: на одиницю').value).toBe('1,10');
    expect(input('Виплата 1: дата реєстру').value).toBe('');
    await fill('input[aria-label="Виплата 1: на одиницю"]', '1,15');
    await submitDialog();
    expect(s.distributions?.[0]?.payments.at(-1)).toMatchObject({
      payDate: '2026-07-20',
      amount: '1.15',
    });
    expect(rows()[0]).toBe('20 лип 2026 | — | 1,15 ₴');
    await TestBed.inject(Router).navigateByUrl(`/assets/${global.id}`);
    await settle();
    expect(rows()[0]).toBe('20 лип 2026 | — | 1,15 ₴');
  });

  it('does not show the card for a currency', async () => {
    await startApp(state(true), `/admin/assets/${usd.id}`);
    expect(document.querySelector('#distributions-title')).toBeNull();
  });
});
