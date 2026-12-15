import {
  $,
  all,
  button,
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
import { bondTerms } from '../../../testing/fake-holdings';
import { cleanUp, settle, startApp } from '../../../testing/test-app';

const uah = asset('UAH', 'Гривня', 'Fiat', { symbol: '₴' });
const usd = asset('USD', 'Долар США', 'Fiat', { symbol: '$' });
const global = asset('UA4000238968', 'ОВДП 238968', 'Bond', {
  scale: 0,
  identifiers: { isin: 'UA4000238968' },
});
const own = asset('UA-OWN', 'Власна облігація', 'Bond', { scope: 'Wallet' });

function state(admin = false) {
  const s = fakeState({
    wallets: [wallet('10', 'Домашній')],
    assets: [uah, usd, global, own],
    walletAssets: walletAssets(walletAsset(uah), walletAsset(usd), walletAsset(global)),
  });
  s.session = {
    ...s.session!,
    ...(admin ? { user: johnAdmin } : {}),
    walletId: wallet('10', '').id,
  };
  return s;
}

const rows = () =>
  all('#bond-terms-title')
    .map((h) => h.closest('section')!)
    .flatMap((c) => Array.from(c.querySelectorAll('tbody tr')))
    .map((r) => text(Array.from(r.querySelectorAll<HTMLElement>('th, td'))).join(' | '));

/** Fills the dialog the way the scenario does: 1 000 face value, issued 10 January 2024, maturing 9 December 2026. */
async function enterDates(): Promise<void> {
  await fill('#bond-face', '1000');
  await fill('#bond-issued', '2024-01-10');
  await fill('#bond-matures', '2026-12-09');
}

describe('bond terms on the asset page', () => {
  afterEach(cleanUp);

  it('lists the payments per unit of a global bond and does not offer to edit them', async () => {
    const s = state();
    s.bondTerms = [
      bondTerms(global.id, uah.id, {
        coupons: [
          { date: '2026-06-09', amount: '82.85' },
          { date: '2026-12-09', amount: '82.85' },
        ],
      }),
    ];
    await startApp(s, `/assets/${global.id}`);
    expect($('#bond-terms-title').textContent).toBe('Умови облігації');
    expect(
      all('#bond-terms-title')[0]!.closest('section')!.textContent!.replace(/\s/g, ' '),
    ).toContain('Однакові для всіх власників · веде адміністратор');
    expect(rows().map((r) => r.replace(/\s/g, ' '))).toEqual([
      '9 чер 2026 | Купон | 82,85 ₴',
      '9 гру 2026 | Купон | 82,85 ₴',
      '9 гру 2026 | Погашення | 1 000,00 ₴',
    ]);
    expect(text(all('button'))).not.toContain('Умови облігації…');
  });

  it('says the terms are not set, and offers no editing of a global bond to a member', async () => {
    const s = state();
    await startApp(s, `/assets/${global.id}`);
    expect(document.body.textContent).toContain('Умови облігації ще не задано');
    expect(text(all('button'))).not.toContain('Умови облігації…');
  });

  it('is not shown for assets that are not bonds', async () => {
    const s = state();
    await startApp(s, `/assets/${uah.id}`);
    expect(document.querySelector('#bond-terms-title')).toBeNull();
  });

  it('sets the terms of an own bond with generated coupons that stay editable', async () => {
    const s = state();
    await startApp(s, `/assets/${own.id}`);
    expect(document.body.textContent).toContain(
      'Власна облігація · ці умови бачить лише цей гаманець',
    );
    button('Умови облігації…').click();
    await settle();
    expect(dialog().querySelector('h2')?.textContent).toBe('Умови облігації');
    await enterDates();
    await fill('#bond-rate', '16,57');
    button('Згенерувати').click();
    await settle();
    const dates = all<HTMLInputElement>('.cdk-dialog-container input[type="date"]')
      .slice(2)
      .map((i) => i.value);
    expect(dates).toEqual([
      '2024-06-09',
      '2024-12-09',
      '2025-06-09',
      '2025-12-09',
      '2026-06-09',
      '2026-12-09',
    ]);
    expect($<HTMLInputElement>('input[aria-label="Купон 1: на одиницю"]').value).toBe('82,85');
    await fill('input[aria-label="Купон 1: на одиницю"]', '80');
    $<HTMLButtonElement>('button[aria-label="Прибрати купон 2"]').click();
    await settle();
    await submitDialog();
    expect(toasts()[0]?.[0]).toBe('Умови облігації збережено');
    const saved = s.bondTerms?.find((t) => t.asset === own.id);
    expect(saved).toMatchObject({
      faceValue: '1000',
      faceAsset: uah.id,
      issuedOn: '2024-01-10',
      maturesOn: '2026-12-09',
    });
    expect(saved?.coupons).toHaveLength(5);
    expect(saved?.coupons[0]).toEqual({ date: '2024-06-09', amount: '80' });
    expect(rows()).toHaveLength(6);
  });

  it('asks for what generation needs and checks the rows before saving', async () => {
    const s = state();
    await startApp(s, `/assets/${own.id}`);
    button('Умови облігації…').click();
    await settle();
    button('Згенерувати').click();
    await settle();
    expect(dialog().textContent).toContain('Спершу введіть номінал.');
    await enterDates();
    button('Згенерувати').click();
    await settle();
    expect(dialog().textContent).toContain('Введіть річну ставку');
    button('Новий купон').click();
    await settle();
    await fill('input[aria-label="Купон 1: дата"]', '2030-01-01');
    await fill('input[aria-label="Купон 1: на одиницю"]', '0');
    await submitDialog();
    expect(dialog().textContent).toContain('не пізніше погашення');
    expect(dialog().textContent).toContain('Введіть суму більше 0');
    expect(s.bondTerms).toEqual([]);
  });

  it('shows a coupon finer than the currency per unit and the face value normally', async () => {
    const s = state();
    s.bondTerms = [
      bondTerms(global.id, uah.id, { coupons: [{ date: '2026-12-09', amount: '82.855' }] }),
    ];
    await startApp(s, `/assets/${global.id}`);
    expect(rows().map((r) => r.replace(/\s/g, ' '))).toEqual([
      '9 гру 2026 | Купон | 82,855 ₴',
      '9 гру 2026 | Погашення | 1 000,00 ₴',
    ]);
  });

  it('removes the terms after a confirmation', async () => {
    const s = state();
    s.bondTerms = [bondTerms(own.id, uah.id)];
    await startApp(s, `/assets/${own.id}`);
    expect(rows().length).toBeGreaterThan(0);
    button('Умови облігації…').click();
    await settle();
    expect($<HTMLInputElement>('#bond-face').value).toBe('1000');
    button('Прибрати умови').click();
    await settle();
    expect(document.body.textContent).toContain('Прибрати умови облігації?');
    $('.btn-danger').click();
    await settle();
    expect(s.bondTerms).toEqual([]);
    expect(document.body.textContent).toContain('Умови облігації ще не задано');
  });
});

describe('bond terms in administration', () => {
  afterEach(cleanUp);

  it('lets an administrator generate and save the terms of a global bond, and a member sees them', async () => {
    const s = state(true);
    await startApp(s, `/admin/assets/${global.id}`);
    expect(document.body.textContent).toContain('Однакові для всіх власників · ви їх ведете');
    button('Умови облігації…').click();
    await settle();
    expect(dialog().textContent).toContain('UA4000238968 · глобальний актив');
    await enterDates();
    await fill('#bond-rate', '16,57');
    button('Згенерувати').click();
    await settle();
    await submitDialog();
    expect(s.calls).toContain(`PUT /api/admin/assets/${global.id}/bond`);
    const saved = s.bondTerms?.find((t) => t.asset === global.id);
    expect(saved?.coupons.map((c) => `${c.date} ${c.amount}`)).toEqual([
      '2024-06-09 82.85',
      '2024-12-09 82.85',
      '2025-06-09 82.85',
      '2025-12-09 82.85',
      '2026-06-09 82.85',
      '2026-12-09 82.85',
    ]);
    expect(rows()).toHaveLength(7);
  });
});

describe('asset type locked by bond terms', () => {
  afterEach(cleanUp);

  it('shows the lock under «Тип» when a custom bond with terms changes type', async () => {
    const s = state();
    s.bondTerms = [bondTerms(own.id, uah.id)];
    await startApp(s, `/assets/${own.id}`);
    button('Редагувати').click();
    await settle();
    const type = $<HTMLSelectElement>('#asset-type');
    type.value = 'Other';
    type.dispatchEvent(new Event('input'));
    type.dispatchEvent(new Event('change'));
    await submitDialog();
    const error = $('#asset-type').closest('.field')!.querySelector('.field-error');
    expect(error?.textContent).toContain('Тип не можна змінити');
    expect(s.assets.find((a) => a.id === own.id)?.type).toBe('Bond');
  });
});
