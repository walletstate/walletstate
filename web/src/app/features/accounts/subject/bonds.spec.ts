import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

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
} from '../../../../testing/entries-fixture';
import { account, asset, walletAsset, walletAssets } from '../../../../testing/fake-api';
import { bondTerms, payment, settings } from '../../../../testing/fake-holdings';
import { subject, subjects } from '../../../../testing/fake-subjects';
import { cleanUp, settle, startApp } from '../../../../testing/test-app';

type Ledger = ReturnType<typeof ledger>;

const day = (offset: number): string => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

/** The wallet gets the bond UA4000238968 and a subject linked to it, with terms: 1 000 UAH face, a coupon of 82.85 per unit. */
function withBond(l: Ledger) {
  const bond = asset('UA4000238968', 'ОВДП 238968', 'Bond', {
    scale: 0,
    identifiers: { isin: 'UA4000238968' },
  });
  l.state.assets.push(bond);
  l.state.walletAssets = walletAssets(walletAsset(l.uah), walletAsset(l.usd), walletAsset(bond));
  const holding = subject('ОВДП 238968', { link: { type: 'Asset', asset: bond.id } });
  l.state.subjects = subjects(...l.state.subjects, holding);
  l.state.bondTerms = [bondTerms(bond.id, l.uah.id, { maturesOn: day(20) })];
  const broker = account('ICU Broker', 'Asset', { folder: l.banks.id, supportedAssets: [bond.id] });
  l.state.accounts = [...l.state.accounts, broker];
  return { bond, holding, broker };
}

/** «ICU Broker», which supports only the bond, holds 30 units. */
function holds(l: Ledger, f: ReturnType<typeof withBond>) {
  const opening = l.system.find((a) => a.role === 'Opening')!;
  l.state.entries = [
    ...l.state.entries,
    entry(
      [
        [f.broker, f.bond.id, '30'],
        [opening, f.bond.id, '-30'],
      ],
      { kind: 'Opening' },
    ),
  ];
}

/** «ICU Broker» holds 30 units and is paid to Bank UAH, income «Зарплата»: a recorded, a due and an upcoming coupon, and the redemption. */
function held(l: Ledger, f: ReturnType<typeof withBond>, taxed = false) {
  const kind = 'Bond' as const;
  holds(l, f);
  l.state.subjects = l.state.subjects.map((s) => (s.id === f.holding.id ? { ...s, kind } : s));
  l.state.holdings = [
    settings(
      { ...f.holding, kind },
      {
        payouts: [{ account: f.broker.id, payoutAccount: l.bankUah.id }],
        incomeAccount: l.salary.id,
        taxes: taxed ? [{ name: 'ПДФО', rate: '18', account: l.commission.id }] : [],
      },
    ),
  ];
  const mine = { account: f.broker.id, payoutAccount: l.bankUah.id };
  l.state.holdingSchedules = {
    [f.holding.id]: {
      units: '30',
      payments: [
        payment('2025-12-09', 'Coupon', 'Recorded', l.uah.id, { ...mine, entry: '9001' }),
        payment(
          day(-1),
          'Coupon',
          'Due',
          l.uah.id,
          taxed ? { ...mine, taxes: ['447.39'], net: '2038.11' } : mine,
        ),
        payment(day(10), 'Coupon', 'Upcoming', l.uah.id, mine),
        payment(day(20), 'Redemption', 'Upcoming', l.uah.id, mine),
      ],
    },
  };
}

async function menu(label: string, item: string): Promise<void> {
  $<HTMLButtonElement>(`button[aria-label="${label}"]`).click();
  await settle();
  all<HTMLButtonElement>('.menu .menu-item')
    .find((b) => b.textContent?.trim() === item)!
    .click();
  await settle();
}

/** The entries the tests' actions made: the holding's opening entry is not one. */
const made = (l: Ledger) => l.state.entries.filter((e) => e.kind !== 'Opening');

const flat = (e: Element | null | undefined): string => (e?.textContent ?? '').replace(/\s/g, ' ');
const tabs = () => text(all('.tabs .tab'));
const cards = () => text(all('.scroll-area .card h3'));

describe("bond rows on «Об'єкти»", () => {
  afterEach(cleanUp);

  it('shows the ticker, the units and the next payment, and the menu has payout settings and no deposit terms', async () => {
    const l = ledger();
    const f = withBond(l);
    held(l, f);
    await startApp(l.state, '/subjects');
    const row = all('.tree-item').find((r) => r.textContent?.includes('ОВДП 238968'))!;
    expect(row.querySelector('.tree-tickers')?.textContent).toContain('UA4000238968');
    expect(text(Array.from(row.querySelectorAll<HTMLElement>('.pill')))).toContain('30 шт.');
    expect(row.textContent).toMatch(/купон \d+ \S+/);
    $<HTMLButtonElement>('button[aria-label="Дії з об\'єктом ОВДП 238968"]').click();
    await settle();
    expect(text(all('.menu .menu-item'))).toEqual([
      'Редагувати',
      'Налаштування виплат…',
      'Перемістити…',
      'Архівувати',
    ]);
  });

  it('marks a bond subject without settings, and keeps «Умови депозиту…» for other subjects only', async () => {
    const l = ledger();
    withBond(l);
    await startApp(l.state, '/subjects');
    const row = all('.tree-item').find((r) => r.textContent?.includes('ОВДП 238968'))!;
    expect(row.textContent).toContain('без налаштувань виплат');
    $<HTMLButtonElement>('button[aria-label="Дії з об\'єктом Квартира"]').click();
    await settle();
    expect(text(all('.menu .menu-item'))).toContain('Умови депозиту…');
  });

  it('keeps the link of a holding read-only in the subject dialog', async () => {
    const l = ledger();
    const f = withBond(l);
    held(l, f);
    await startApp(l.state, '/subjects');
    await menu("Дії з об'єктом ОВДП 238968", 'Редагувати');
    expect($<HTMLInputElement>('#subject-holding-link').value).toBe('UA4000238968');
    expect(dialog().querySelector('[role="radiogroup"]')).toBeNull();
  });
});

describe('payout settings', () => {
  afterEach(cleanUp);

  it('sets up a bond: the account holding it needs a payout account that accepts the face asset', async () => {
    const l = ledger();
    const f = withBond(l);
    holds(l, f);
    await startApp(l.state, '/subjects');
    await menu("Дії з об'єктом ОВДП 238968", 'Налаштування виплат…');
    expect(dialog().querySelector('h2')?.textContent).toBe('Налаштування виплат');
    expect($<HTMLInputElement>('#payout-bond').value).toBe('ОВДП 238968 · UA4000238968');
    const row = dialog().querySelector('.payout-row:not(.grid-head)')!;
    expect(row.textContent).toContain('ICU Broker');
    expect(row.textContent).toContain('30 шт.');
    expect(row.textContent).toContain('потрібен рахунок виплати');
    const select = row.querySelector<HTMLSelectElement>('select')!;
    expect(select.options[0]?.textContent?.trim()).toBe('Оберіть…');
    const accounts = text(Array.from(select.options));
    expect(accounts).toContain('Банки › Bank UAH');
    expect(accounts).not.toContain('Банки › Bank USD');
    await submitDialog();
    expect(dialog().textContent).toContain(
      'Цей рахунок не може приймати виплати: оберіть рахунок виплати.',
    );
    await choose(select, 'Банки › Bank UAH');
    await choose($<HTMLSelectElement>('#payout-income'), 'Зарплата');
    await submitDialog();
    expect(l.state.holdings).toHaveLength(1);
    expect(l.state.holdings?.[0]).toMatchObject({
      payouts: [{ account: f.broker.id, payoutAccount: l.bankUah.id }],
      incomeAccount: l.salary.id,
      taxes: [],
    });
    expect(toasts()[0]).toEqual(['Налаштування виплат збережено', '«ОВДП 238968»']);
    const tree = all('.tree-item').find((r) => r.textContent?.includes('ОВДП 238968'))!;
    expect(tree.textContent).not.toContain('без налаштувань виплат');
  });

  it('pays an account that accepts the payment asset to itself by default and sends no rule for it', async () => {
    const l = ledger();
    const f = withBond(l);
    holds(l, f);
    l.state.accounts = l.state.accounts.map((a) =>
      a.id === f.broker.id ? { ...a, supportedAssets: [f.bond.id, l.uah.id] } : a,
    );
    await startApp(l.state, '/subjects');
    await menu("Дії з об'єктом ОВДП 238968", 'Налаштування виплат…');
    const select = dialog().querySelector<HTMLSelectElement>('.payout-row:not(.grid-head) select')!;
    expect(select.options[0]?.textContent?.trim()).toBe('той самий рахунок');
    expect(dialog().textContent).not.toContain('потрібен рахунок виплати');
    await choose($<HTMLSelectElement>('#payout-income'), 'Зарплата');
    await submitDialog();
    expect(l.state.holdings?.[0]?.payouts).toEqual([]);
  });

  it('adds a row for another account with «Додати рахунок» and removes it again', async () => {
    const l = ledger();
    const f = withBond(l);
    held(l, f);
    await startApp(l.state, '/subjects');
    await menu("Дії з об'єктом ОВДП 238968", 'Налаштування виплат…');
    expect(all('.cdk-dialog-container .payout-row:not(.grid-head)')).toHaveLength(1);
    button('Додати рахунок').click();
    await settle();
    const rows = all('.cdk-dialog-container .payout-row:not(.grid-head)');
    expect(rows).toHaveLength(2);
    await choose(rows[1]!.querySelectorAll<HTMLSelectElement>('select')[0]!, 'Банки › Mono Black');
    await choose(rows[1]!.querySelectorAll<HTMLSelectElement>('select')[1]!, 'Банки › Bank UAH');
    await submitDialog();
    expect(l.state.holdings?.[0]?.payouts).toEqual([
      { account: f.broker.id, payoutAccount: l.bankUah.id },
      { account: l.monoBlack.id, payoutAccount: l.bankUah.id },
    ]);
  });

  it('starts from the most recently changed holding: its income, taxes and the rules of the same accounts', async () => {
    const l = ledger();
    const f = withBond(l);
    held(l, f, true);
    const other = asset('UA4000239992', 'ОВДП 239992', 'Bond', { scale: 0 });
    l.state.assets.push(other);
    l.state.walletAssets = [...(l.state.walletAssets ?? []), walletAsset(other)];
    l.state.accounts = l.state.accounts.map((a) =>
      a.id === f.broker.id ? { ...a, supportedAssets: [f.bond.id, other.id] } : a,
    );
    const second = subject('ОВДП 239992', { link: { type: 'Asset', asset: other.id } });
    l.state.subjects = subjects(...l.state.subjects, second);
    const opening = l.system.find((a) => a.role === 'Opening')!;
    l.state.entries = [
      ...l.state.entries,
      entry(
        [
          [f.broker, other.id, '5'],
          [opening, other.id, '-5'],
        ],
        { kind: 'Opening' },
      ),
    ];
    await startApp(l.state, '/subjects');
    await menu("Дії з об'єктом ОВДП 239992", 'Налаштування виплат…');
    const select = dialog().querySelector<HTMLSelectElement>('.payout-row:not(.grid-head) select')!;
    expect(select.value).toBe(l.bankUah.id);
    expect($<HTMLSelectElement>('#payout-income').value).toBe(l.salary.id);
    expect($<HTMLInputElement>('input[aria-label="Податок 1: назва"]').value).toBe('ПДФО');
    expect(dialog().textContent).toContain('взято з облігації «ОВДП 238968»');
    button('Податок').click();
    await settle();
    await fill('input[aria-label="Податок 2: назва"]', 'Військовий збір');
    await fill('input[aria-label="Податок 2: ставка"]', '5');
    await choose(
      $<HTMLSelectElement>('select[aria-label="Податок 2: категорія"]'),
      'Банк › Комісії',
    );
    await submitDialog();
    const saved = l.state.holdings?.find((h) => h.subject === second.id);
    expect(saved?.taxes.map((t) => [t.name, t.rate])).toEqual([
      ['ПДФО', '18'],
      ['Військовий збір', '5'],
    ]);
    expect(saved?.payouts).toEqual([{ account: f.broker.id, payoutAccount: l.bankUah.id }]);
  });

  it('shows a refused payout account on its row', async () => {
    const l = ledger();
    const f = withBond(l);
    held(l, f);
    await startApp(l.state, `/subjects/${f.holding.id}`);
    button('Налаштування виплат').click();
    await settle();
    const select = dialog().querySelector<HTMLSelectElement>('.payout-row:not(.grid-head) select')!;
    expect(select.value).toBe(l.bankUah.id);
    l.state.accounts = l.state.accounts.map((a) =>
      a.id === l.bankUah.id ? { ...a, isActive: false } : a,
    );
    await submitDialog();
    const field = dialog().querySelector('.payout-row:not(.grid-head) .field');
    expect(field?.textContent).toContain('Цей рахунок чи категорію тут не можна використати');
    expect(l.state.holdings?.[0]?.payouts).toEqual([
      { account: f.broker.id, payoutAccount: l.bankUah.id },
    ]);
  });

  it('shows a failed save of settings that disappeared as an error', async () => {
    const l = ledger();
    const f = withBond(l);
    held(l, f);
    await startApp(l.state, `/subjects/${f.holding.id}`);
    button('Налаштування виплат').click();
    await settle();
    l.state.holdings = [];
    l.state.subjects = l.state.subjects.map((s) =>
      s.id === f.holding.id ? { ...s, link: null } : s,
    );
    await submitDialog();
    expect(dialog().querySelector('.form-error, .field-error')?.textContent).toBeTruthy();
  });

  it('removes the settings after a confirmation and the subject is ordinary again', async () => {
    const l = ledger();
    const f = withBond(l);
    held(l, f);
    await startApp(l.state, '/subjects');
    await menu("Дії з об'єктом ОВДП 238968", 'Налаштування виплат…');
    button('Прибрати налаштування').click();
    await settle();
    expect(document.body.textContent).toContain('Прибрати налаштування виплат?');
    $('.btn-danger').click();
    await settle();
    expect(l.state.holdings).toEqual([]);
    expect(toasts()[0]?.[0]).toBe('Налаштування виплат прибрано');
  });
});

describe('«Інструменти» tab', () => {
  afterEach(cleanUp);

  it('counts due payments with accruals and lists the blocks that have items', async () => {
    const l = ledger();
    const f = withBond(l);
    held(l, f);
    await startApp(l.state, '/subjects/instruments');
    expect(tabs()).toEqual(["Об'єкти", 'Інструменти 1']);
    expect(cards()).toEqual(['До запису', 'Погашення', 'Облігації']);
    const due = $('#due-title').closest('section')!;
    expect(due.textContent).toContain('ОВДП 238968 · купон');
    expect(flat(due)).toContain('2 485,50');
    expect(due.textContent).toContain('на Bank UAH');
    expect(text(Array.from(due.querySelectorAll<HTMLElement>('.pay-acts button')))).toEqual([
      'Записати',
      "Прив'язати",
      'Пропустити',
    ]);
    const maturities = $('#maturity-title').closest('section')!;
    expect(maturities.textContent).toContain('ОВДП 238968');
    expect(maturities.textContent).toContain('облігація · 30 шт.');
    const row = $('#bonds-title').closest('section')!.querySelector('tbody tr')!;
    expect(row.textContent).toContain('30 шт.');
    expect(flat(row)).toContain('1 000,00');
    expect(row.textContent).toContain('до запису');
  });

  it('hides blocks without items', async () => {
    const l = ledger();
    const f = withBond(l);
    held(l, f);
    l.state.holdingSchedules![f.holding.id] = {
      units: '30',
      payments: [payment(day(100), 'Coupon', 'Upcoming', l.uah.id)],
    };
    l.state.bondTerms = [bondTerms(f.bond.id, l.uah.id, { maturesOn: day(300) })];
    await startApp(l.state, '/subjects/instruments');
    expect(tabs()).toEqual(["Об'єкти", 'Інструменти']);
    expect(cards()).toEqual(['Облігації']);
  });

  it('records a due coupon: the entry is made, the count goes away and the block disappears', async () => {
    const l = ledger();
    const f = withBond(l);
    held(l, f, true);
    await startApp(l.state, '/subjects/instruments');
    button('Записати').click();
    await settle();
    expect(dialog().querySelector('h2')?.textContent).toBe('Записати купон');
    expect(flat(dialog())).toContain('ICU Broker');
    expect($<HTMLInputElement>('#record-gross').value).toBe('2485,5');
    expect($<HTMLInputElement>('#record-tax-0').value).toBe('447,39');
    expect(flat(dialog())).toContain('+2 038,11');
    await fill('#record-gross', '1000');
    expect($<HTMLInputElement>('#record-tax-0').value).toBe('180,00');
    await submitDialog();
    expect(l.state.calls).toContain(`POST /api/subjects/${f.holding.id}/holding/payments`);
    expect(made(l)).toHaveLength(1);
    expect(made(l)[0]?.postings.map((p) => p.amount)).toEqual(['820', '180.00', '-1000']);
    expect(toasts()[0]).toEqual(['Купон записано', undefined]);
    expect(tabs()).toEqual(["Об'єкти", 'Інструменти']);
    expect(document.querySelector('#due-title')).toBeNull();
  });

  it('records the redemption without taxes, as one amount, and the units are gone', async () => {
    const l = ledger();
    const f = withBond(l);
    held(l, f, true);
    l.state.holdingSchedules![f.holding.id] = {
      units: '30',
      payments: [
        payment(day(-1), 'Redemption', 'Due', l.uah.id, {
          account: f.broker.id,
          payoutAccount: l.bankUah.id,
        }),
      ],
    };
    l.state.bondTerms = [bondTerms(f.bond.id, l.uah.id, { maturesOn: day(-1) })];
    await startApp(l.state, '/subjects/instruments');
    expect($('#due-title').closest('section')!.textContent).toContain('ОВДП 238968 · погашення');
    button('Записати').click();
    await settle();
    expect(dialog().querySelector('h2')?.textContent).toBe('Записати погашення');
    expect(document.querySelector('#record-tax-0')).toBeNull();
    expect($<HTMLInputElement>('#record-gross').value).toBe('30000');
    expect(flat(dialog())).toContain('ICU Broker · 30 шт.');
    expect(flat(dialog())).toContain('−30 UA4000238968');
    expect(flat(dialog())).toContain('+30 000,00');
    await submitDialog();
    expect(toasts()[0]?.[0]).toBe('Погашення записано');
    expect(l.state.holdingSchedules![f.holding.id]?.units).toBe('0');
    const row = $('#bonds-title').closest('section')!.querySelector('tbody tr')!;
    expect(row.textContent).toContain('0 шт.');
  });

  it('shows a failed load with a way to try again, and an empty state without deposits and bonds', async () => {
    const l = ledger();
    l.state.failing = ['GET /api/holdings'];
    await startApp(l.state, '/subjects/instruments');
    expect($('.error-state h3').textContent).toBe('Не вдалося завантажити інструменти');
    l.state.failing = [];
    button('Спробувати ще раз').click();
    await settle();
    expect(text(all('.scroll-area .empty h3'))).toEqual(['Депозитів, облігацій і фондів ще немає']);
  });

  it('is still at /subjects/instruments after the old address redirects', async () => {
    const l = ledger();
    await startApp(l.state, '/subjects/deposits');
    expect(TestBed.inject(Router).url).toBe('/subjects/instruments');
  });
});

describe('bond subject page', () => {
  afterEach(cleanUp);

  it('shows the summary and the schedule: due first, then forecast, then recorded linking to the entry', async () => {
    const l = ledger();
    const f = withBond(l);
    held(l, f);
    await startApp(l.state, `/subjects/${f.holding.id}`);
    expect($('section.detail-grid')?.getAttribute('aria-label')).toBe('Облігація');
    const stats = text(all('.detail-grid .detail-item'));
    expect(stats[0]).toContain('30 шт.');
    expect(stats.join(' ')).toContain('1 000,00');
    const payouts = flat($('#payouts-title').closest('section'));
    expect(payouts).toContain('ICU Broker');
    expect(payouts).toContain('→ Bank UAH');
    const rows = all('.pay-grid .pay-row.pay');
    expect(rows.map((r) => /·\s*(\S+)/.exec(r.textContent ?? '')?.[1])).toEqual([
      'Купон',
      'Купон',
      'Погашення',
      'Купон',
    ]);
    expect(text(Array.from(rows[0]!.querySelectorAll('.pay-acts button')))).toEqual([
      'Записати',
      "Прив'язати",
      'Пропустити',
    ]);
    expect(rows[1]?.classList.contains('is-forecast')).toBe(true);
    expect(rows[1]?.textContent).toContain('очікується');
    const link = rows[3]!.querySelector<HTMLAnchorElement>('a.pill-link')!;
    expect(link.getAttribute('href')).toBe('/entries/9001');
    expect(link.textContent?.trim()).toBe('записано ›');
    expect(document.body.textContent).toContain("до того, як з'явилися облігації");
  });

  it('records a coupon from the page, and the page has payout settings instead of deposit terms', async () => {
    const l = ledger();
    const f = withBond(l);
    held(l, f);
    await startApp(l.state, `/subjects/${f.holding.id}`);
    expect(text(all('.toolbar button'))).toContain('Налаштування виплат');
    expect(text(all('.toolbar button'))).not.toContain('Умови депозиту');
    button('Записати').click();
    await settle();
    await submitDialog();
    expect(made(l)).toHaveLength(1);
    expect(text(all('.pay-grid a.pill-link'))).toEqual(['записано ›', 'записано ›']);
  });

  it('explains a holding whose bond has no terms', async () => {
    const l = ledger();
    const f = withBond(l);
    held(l, f);
    l.state.bondTerms = [];
    await startApp(l.state, `/subjects/${f.holding.id}`);
    expect(document.body.textContent).toContain('Задати умови облігації');
  });
});
