import type { AccountView } from '../../../api/generated';
import {
  $,
  all,
  dialog,
  entry,
  fill,
  ledger,
  submitDialog,
  text,
  toasts,
} from '../../../../testing/entries-fixture';
import { account, asset, walletAsset, walletAssets } from '../../../../testing/fake-api';
import { bondTerms, part, paymentOf, settings } from '../../../../testing/fake-holdings';
import { subject, subjects } from '../../../../testing/fake-subjects';
import { cleanUp, settle, startApp } from '../../../../testing/test-app';

type Ledger = ReturnType<typeof ledger>;

const day = (offset: number): string => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
const flat = (e: Element | null | undefined): string => (e?.textContent ?? '').replace(/\s/g, ' ');

/**
 * A bond held on three accounts that support only the bond: «ICU Broker» (30 units) pays to Bank UAH, «BCS Broker»
 * (20 units) pays to Mono Black, «Reserve» (10 units) has no payout rule. One coupon is due for all three.
 */
function threeParts(l: Ledger, taxed = false) {
  const bond = asset('UA4000238968', 'ОВДП 238968', 'Bond', {
    scale: 0,
    identifiers: { isin: 'UA4000238968' },
  });
  l.state.assets.push(bond);
  l.state.walletAssets = walletAssets(walletAsset(l.uah), walletAsset(l.usd), walletAsset(bond));
  const holding = subject('ОВДП 238968', { link: { type: 'Asset', asset: bond.id } });
  l.state.subjects = subjects(...l.state.subjects, { ...holding, kind: 'Bond' });
  l.state.bondTerms = [bondTerms(bond.id, l.uah.id, { maturesOn: day(60) })];
  const make = (name: string): AccountView =>
    account(name, 'Asset', { folder: l.banks.id, supportedAssets: [bond.id] });
  const icu = make('ICU Broker');
  const bcs = make('BCS Broker');
  const reserve = make('Reserve');
  l.state.accounts = [...l.state.accounts, icu, bcs, reserve];
  const opening = l.system.find((a) => a.role === 'Opening')!;
  l.state.entries = [
    ...l.state.entries,
    entry(
      [
        [icu, bond.id, '30'],
        [bcs, bond.id, '20'],
        [reserve, bond.id, '10'],
        [opening, bond.id, '-60'],
      ],
      { kind: 'Opening' },
    ),
  ];
  l.state.holdings = [
    settings(
      { ...holding, kind: 'Bond' },
      {
        payouts: [
          { account: icu.id, payoutAccount: l.bankUah.id },
          { account: bcs.id, payoutAccount: l.monoBlack.id },
        ],
        incomeAccount: l.salary.id,
        taxes: taxed ? [{ name: 'ПДФО', rate: '10', account: l.commission.id }] : [],
      },
    ),
  ];
  const mk = (acc: AccountView, units: string, gross: string, tax: string, to: string | null) =>
    part(
      'Due',
      {
        account: acc.id,
        units,
        gross,
        taxes: taxed ? [tax] : [],
        net: String(Number(gross) - (taxed ? Number(tax) : 0)),
        payoutAccount: to as never,
      },
      false,
    );
  l.state.holdingSchedules = {
    [holding.id]: {
      units: '60',
      payments: [
        paymentOf({ date: day(-1), type: 'Coupon', asset: l.uah.id, forecast: false }, [
          mk(icu, '30', '2400', '240', l.bankUah.id),
          mk(bcs, '20', '1600', '160', l.monoBlack.id),
          mk(reserve, '10', '800', '80', null),
        ]),
      ],
    },
  };
  return { bond, holding, icu, bcs, reserve };
}

const partRows = () => all('.pay-grid .pay-row.pay-part, .pay-grid .pay-row-due.pay-part');
const buttonsOf = (row: Element) =>
  text(Array.from(row.querySelectorAll<HTMLElement>('.pay-acts button')));

describe('a payment with several parts', () => {
  afterEach(cleanUp);

  it('lists the parts with their actions: due, and without a payout account', async () => {
    const l = ledger();
    const f = threeParts(l);
    await startApp(l.state, `/subjects/${f.holding.id}`);
    const rows = partRows();
    expect(rows).toHaveLength(3);
    expect(flat(rows[0])).toContain('ICU Broker');
    expect(flat(rows[0])).toContain('→ Bank UAH');
    expect(buttonsOf(rows[0]!)).toEqual(['Записати', "Прив'язати", 'Пропустити']);
    expect(flat(rows[2])).toContain('немає рахунку виплати');
    expect(buttonsOf(rows[2]!)).toEqual(['Налаштувати виплату', 'Пропустити']);
    expect(flat($('.pay-grid'))).toContain('до запису 3 з 3');
  });

  it('opens the payout settings from a part without a payout account', async () => {
    const l = ledger();
    const f = threeParts(l);
    await startApp(l.state, `/subjects/${f.holding.id}`);
    const row = partRows()[2]!;
    Array.from(row.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === 'Налаштувати виплату')!
      .click();
    await settle();
    expect(dialog().querySelector('h2')?.textContent).toBe('Налаштування виплат');
  });

  it('records one part: the others stay due and the payment keeps its count', async () => {
    const l = ledger();
    const f = threeParts(l);
    await startApp(l.state, `/subjects/${f.holding.id}`);
    Array.from(partRows()[0]!.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === 'Записати')!
      .click();
    await settle();
    expect(flat(dialog())).toContain('ICU Broker');
    await submitDialog();
    expect(
      l.state.calls.filter((c) => c.startsWith('POST') && c.endsWith('/holding/payments')),
    ).toHaveLength(1);
    expect(flat($('.pay-grid'))).toContain('до запису 2 з 3');
    expect(partRows().map((r) => flat(r).includes('записано'))).toEqual([true, false, false]);
  });

  it('skips a part and returns it', async () => {
    const l = ledger();
    const f = threeParts(l);
    await startApp(l.state, `/subjects/${f.holding.id}`);
    Array.from(partRows()[1]!.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === 'Пропустити')!
      .click();
    await settle();
    expect(toasts()[0]?.[0]).toBe('Виплату пропущено');
    let row = partRows()[1]!;
    expect(flat(row)).toContain('пропущено');
    expect(buttonsOf(row)).toEqual(['Повернути']);
    expect(flat($('.pay-grid'))).toContain('до запису 2 з 3');
    Array.from(row.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === 'Повернути')!
      .click();
    await settle();
    row = partRows()[1]!;
    expect(buttonsOf(row)).toEqual(['Записати', "Прив'язати", 'Пропустити']);
    expect(toasts().at(-1)?.[0]).toBe('Виплату повернуто до запису');
  });

  it('counts the due parts on «Інструменти» and expands the payment into them', async () => {
    const l = ledger();
    threeParts(l);
    await startApp(l.state, '/subjects/instruments');
    expect(text(all('.tabs .tab'))).toEqual(["Об'єкти", 'Інструменти 3']);
    const due = $('#due-title').closest('section')!;
    expect(flat(due)).toContain('3 з 3 частин до запису');
    expect(flat(due)).toContain('4 800,00');
    expect(due.querySelectorAll('.pay-part')).toHaveLength(3);
  });
});

describe('«Інструменти» with one due part among closed ones', () => {
  afterEach(cleanUp);

  it('shows the due part inline with its actions and its own sum', async () => {
    const l = ledger();
    const f = threeParts(l);
    const schedule = l.state.holdingSchedules![f.holding.id]!;
    const [p] = schedule.payments;
    const [a, b, c] = p!.parts;
    l.state.holdingSchedules![f.holding.id] = {
      ...schedule,
      payments: [
        paymentOf({ date: p!.date, type: 'Coupon', asset: l.uah.id, forecast: false }, [
          { ...a!, status: 'Recorded', entry: '9001' as never },
          b!,
          { ...c!, status: 'Skipped' },
        ]),
      ],
    };
    await startApp(l.state, '/subjects/instruments');
    const due = $('#due-title').closest('section')!;
    expect(due.querySelectorAll('.pay-part')).toHaveLength(0);
    expect(text(Array.from(due.querySelectorAll<HTMLElement>('.pay-acts button')))).toEqual([
      'Записати',
      "Прив'язати",
      'Пропустити',
    ]);
    expect(flat(due)).toContain('1 600,00');
    expect(flat(due)).not.toContain('4 800,00');
  });
});

describe('linking an entry to a due part', () => {
  afterEach(cleanUp);

  const inflow = (l: Ledger, amount: string, description: string, offset = -1) =>
    entry(
      [
        [l.bankUah, l.uah.id, amount],
        [l.salary, l.uah.id, `-${amount}`],
      ],
      { description, datetime: `${day(offset)}T10:00:00Z` },
    );

  async function openLink(l: Ledger, f: ReturnType<typeof threeParts>) {
    await startApp(l.state, `/subjects/${f.holding.id}`);
    Array.from(partRows()[0]!.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === "Прив'язати")!
      .click();
    await settle();
  }

  it('lists the candidates closest first and links the chosen one at the inflow', async () => {
    const l = ledger();
    const f = threeParts(l);
    l.state.entries = [
      ...l.state.entries,
      inflow(l, '2100', 'Far coupon'),
      inflow(l, '2390', 'Close coupon'),
    ];
    await openLink(l, f);
    expect(dialog().querySelector('h2')?.textContent).toBe("Прив'язати операцію");
    const rows = all('.cdk-dialog-container .cand-row');
    expect(rows.map((r) => flat(r))[0]).toContain('Close coupon');
    expect(rows.map((r) => flat(r))[1]).toContain('Far coupon');
    expect(dialog().querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
    rows[0]!.querySelector<HTMLInputElement>('input')!.click();
    await settle();
    expect(flat(dialog().querySelector('[role="status"]'))).toContain('Брутто');
    expect(flat(dialog().querySelector('.diff-note'))).toContain('−10,00');
    expect(dialog().querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(
      false,
    );
    await submitDialog();
    expect(l.state.calls.some((c) => c.endsWith('/holding/payments/link'))).toBe(true);
    expect(toasts().at(-1)?.[0]).toBe("Операцію прив'язано до виплати");
    expect(buttonsOf(partRows()[0]!)).toEqual(['Повернути']);
    expect(flat(partRows()[0])).toContain("прив'язано ›");
  });

  it('prefills the gross as inflow plus taxes and keeps the save disabled until it adds up', async () => {
    const l = ledger();
    const f = threeParts(l, true);
    l.state.entries = [...l.state.entries, inflow(l, '2160', 'Coupon after tax')];
    await openLink(l, f);
    all('.cdk-dialog-container .cand-row')[0]!.querySelector<HTMLInputElement>('input')!.click();
    await settle();
    expect($<HTMLInputElement>('#link-gross').value).toBe('2400');
    expect($<HTMLInputElement>('#link-tax-0').value).toBe('240');
    expect(flat(dialog())).toContain('Брутто − податки = надходження ✓');
    await fill('#link-gross', '2500');
    expect(flat(dialog())).toContain('Брутто − податки має дорівнювати надходженню');
    expect(dialog().querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
    await fill('#link-tax-0', '340');
    expect(dialog().querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(
      false,
    );
  });

  it('reloads the candidates with a message when the entry changed meanwhile', async () => {
    const l = ledger();
    const f = threeParts(l);
    l.state.entries = [...l.state.entries, inflow(l, '2400', 'Coupon')];
    await openLink(l, f);
    all('.cdk-dialog-container .cand-row')[0]!.querySelector<HTMLInputElement>('input')!.click();
    await settle();
    l.state.entries = l.state.entries.map((e) =>
      e.description === 'Coupon' ? { ...e, version: e.version + 1 } : e,
    );
    await submitDialog();
    expect(flat(dialog())).toContain('Операція змінилась, поки ви обирали');
    expect(dialog().querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
    expect(all('.cdk-dialog-container .cand-row')).toHaveLength(1);
  });

  it('searches by description beyond the window', async () => {
    const l = ledger();
    const f = threeParts(l);
    l.state.entries = [...l.state.entries, inflow(l, '777', 'Old payout', -90)];
    await openLink(l, f);
    expect(all('.cdk-dialog-container .cand-row')).toHaveLength(0);
    await fill('#link-search', 'old');
    await new Promise((r) => setTimeout(r, 600));
    await settle();
    expect(all('.cdk-dialog-container .cand-row').map((r) => flat(r))[0]).toContain('Old payout');
  });
});
