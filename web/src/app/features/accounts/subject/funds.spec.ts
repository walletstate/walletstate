import type { AccountId, HoldingPayment } from '../../../api/generated';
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
import { payment, settings } from '../../../../testing/fake-holdings';
import { subject, subjects } from '../../../../testing/fake-subjects';
import { cleanUp, settle, startApp } from '../../../../testing/test-app';

type Ledger = ReturnType<typeof ledger>;

const day = (offset: number): string => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

/** The entries the tests' actions made: the holding's opening entry is not one. */
const made = (l: Ledger) => l.state.entries.filter((e) => e.kind !== 'Opening');

const flat = (e: Element | null | undefined): string => (e?.textContent ?? '').replace(/\s/g, ' ');

/** The wallet gets the fund INZHUR, an own stock AAPL, the broker account that holds the fund, and a subject for the fund. */
function withFund(l: Ledger) {
  const fund = asset('INZHUR', 'Inzhur REIT', 'Fund', { scale: 0 });
  const stock = asset('AAPL', 'Apple', 'Stock', { scale: 0 });
  l.state.assets.push(fund, stock);
  l.state.walletAssets = walletAssets(
    walletAsset(l.uah),
    walletAsset(l.usd),
    walletAsset(fund),
    walletAsset(stock),
  );
  const broker = account('ICU Broker', 'Asset', {
    folder: l.banks.id,
    supportedAssets: [fund.id, l.uah.id],
  });
  l.state.accounts = [...l.state.accounts, broker];
  const holding = subject('Inzhur REIT', { link: { type: 'Asset', asset: fund.id } });
  const apple = subject('Apple', { link: { type: 'Asset', asset: stock.id } });
  l.state.subjects = subjects(...l.state.subjects, holding, apple);
  l.state.distributions = [
    {
      asset: fund.id,
      frequency: 'Monthly',
      payments: [
        {
          payDate: day(-1),
          recordDate: day(-20),
          amount: '1.1',
          asset: l.uah.id,
        },
      ],
    },
  ];
  return { fund, stock, broker, holding, apple };
}

/** The part of the broker account, paid to Bank UAH; `held` sets it. */
const holder: { account: AccountId; payoutAccount: AccountId } = {
  account: '' as AccountId,
  payoutAccount: '' as AccountId,
};

const row = (kind: 'Distribution' | 'Dividend', date: string, more = {}) =>
  payment(date, kind, 'Upcoming', '' as never, {
    ...holder,
    perUnit: '1.1',
    units: '100',
    gross: '110',
    taxes: ['9.9', '5.5'],
    net: '94.6',
    ...more,
  });

/** The subject pays to Bank UAH, income «Зарплата», taxes 9 % and 5 %, and holds 100 units: a recorded, a due, an announced and two forecast payments. */
function held(l: Ledger, f: ReturnType<typeof withFund>, kind: 'Fund' | 'Stock' = 'Fund') {
  l.state.subjects = l.state.subjects.map((s) => (s.id === f.holding.id ? { ...s, kind } : s));
  holder.account = f.broker.id;
  holder.payoutAccount = l.bankUah.id;
  const opening = l.system.find((a) => a.role === 'Opening')!;
  l.state.entries = [
    ...l.state.entries,
    entry(
      [
        [f.broker, f.fund.id, '100'],
        [opening, f.fund.id, '-100'],
      ],
      { kind: 'Opening' },
    ),
  ];
  l.state.holdings = [
    settings(
      { ...f.holding, kind },
      {
        payouts: [{ account: f.broker.id, payoutAccount: l.bankUah.id }],
        incomeAccount: l.salary.id,
        taxes: [
          { name: 'ПДФО', rate: '9', account: l.commission.id },
          { name: 'Військовий збір', rate: '5', account: l.commission.id },
        ],
      },
    ),
  ];
  const uah = l.uah.id;
  l.state.holdingSchedules = {
    [f.holding.id]: {
      units: '100',
      payments: [
        {
          ...row('Distribution', '2026-04-20', {
            status: 'Recorded',
            entry: '9001',
            reinvested: '9',
          }),
          asset: uah,
          recordDate: '2026-03-31',
        },
        { ...row('Distribution', day(-1), { status: 'Due' }), asset: uah, recordDate: day(-20) },
        { ...row('Distribution', day(15)), asset: uah, recordDate: day(10) },
        { ...row('Distribution', day(45), { forecast: true }), asset: uah },
        { ...row('Distribution', day(75), { forecast: true }), asset: uah },
      ],
    },
  };
}

function setPayments(l: Ledger, f: ReturnType<typeof withFund>, payments: HoldingPayment[]): void {
  l.state.holdingSchedules = {
    ...l.state.holdingSchedules,
    [f.holding.id]: { units: '100', payments },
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

describe("fund rows on «Об'єкти»", () => {
  afterEach(cleanUp);

  it('shows the units and the next payment, and offers payout settings', async () => {
    const l = ledger();
    const f = withFund(l);
    held(l, f);
    setPayments(l, f, [{ ...row('Distribution', day(45), { forecast: true }), asset: l.uah.id }]);
    await startApp(l.state, '/subjects');
    const r = all('.tree-item').find((x) => x.textContent?.includes('Inzhur REIT'))!;
    expect(text(Array.from(r.querySelectorAll<HTMLElement>('.pill')))).toContain('100 шт.');
    expect(r.textContent).toMatch(/виплата \d+ \S+ · прогноз/);
    $<HTMLButtonElement>('button[aria-label="Дії з об\'єктом Inzhur REIT"]').click();
    await settle();
    expect(text(all('.menu .menu-item'))).toEqual([
      'Редагувати',
      'Налаштування виплат…',
      'Перемістити…',
      'Архівувати',
    ]);
  });

  it('starts the payout settings of a new fund from the last fund holding', async () => {
    const l = ledger();
    const f = withFund(l);
    held(l, f);
    await startApp(l.state, '/subjects');
    const row = all('.tree-item').find((x) => x.textContent?.includes('Apple'))!;
    expect(row.textContent).toContain('без налаштувань виплат');
    await menu("Дії з об'єктом Apple", 'Налаштування виплат…');
    expect($('label[for="payout-bond"]').textContent).toBe('Акція');
    expect($('label[for="payout-income"]').textContent).toBe('Категорія доходу від дивідендів');
    expect($<HTMLInputElement>('#payout-bond').value).toBe('Apple · AAPL');
    expect(all('.cdk-dialog-container .payout-row:not(.grid-head)')).toHaveLength(0);
    await choose($<HTMLSelectElement>('#payout-income'), 'Зарплата');
    await submitDialog();
    expect(l.state.holdings).toHaveLength(2);
  });

  it('reads the payments of a fund or a stock, not the terms of a bond', async () => {
    const l = ledger();
    const f = withFund(l);
    held(l, f);
    await startApp(l.state, '/subjects');
    await menu("Дії з об'єктом Apple", 'Налаштування виплат…');
    const asked = l.state.calls.filter((c) => /\/(distributions|bond)$/.test(c));
    expect(asked).toEqual([`GET /api/assets/${f.stock.id}/distributions`]);
  });

  it('prefills from a holding of the same kind only', async () => {
    const l = ledger();
    const f = withFund(l);
    held(l, f);
    const other = asset('ULIS', 'ULIS Systematic', 'Fund', { scale: 0 });
    l.state.assets.push(other);
    l.state.walletAssets = [...(l.state.walletAssets ?? []), walletAsset(other)];
    const second = subject('ULIS Systematic', { link: { type: 'Asset', asset: other.id } });
    l.state.subjects = subjects(...l.state.subjects, second);
    await startApp(l.state, '/subjects');
    await menu("Дії з об'єктом ULIS Systematic", 'Налаштування виплат…');
    expect($('label[for="payout-bond"]').textContent).toBe('Фонд');
    expect($<HTMLInputElement>('input[aria-label="Податок 2: назва"]').value).toBe(
      'Військовий збір',
    );
    expect(dialog().textContent).toContain('останнього об’єкта цього виду');
    await submitDialog();
    expect(toasts()[0]?.[0]).toBe('Налаштування виплат збережено');
    expect(l.state.subjects.find((s) => s.id === second.id)?.kind).toBe('Fund');
  });
});

describe('the page of a fund holding', () => {
  afterEach(cleanUp);

  it('shows the summary and a schedule with due, announced, forecast and recorded rows', async () => {
    const l = ledger();
    const f = withFund(l);
    held(l, f);
    await startApp(l.state, `/subjects/${f.holding.id}`);
    expect($('section.detail-grid')?.getAttribute('aria-label')).toBe('Фонд');
    const stats = text(all('.detail-item')).join(' || ');
    expect(stats).toContain('100 шт.');
    expect(stats).toContain('Остання виплата');
    expect(stats).toContain('Щомісяця');
    expect(flat($('#payouts-title').closest('section'))).toContain('→ Bank UAH');
    const heads = text(all('.pay-grid .pay-head .grid-head'));
    expect(heads).toEqual(['Виплата · рахунок', 'Шт.', 'На рахунок', 'Статус']);
    const body = all('.pay-grid .pay-row.pay').map((r) => flat(r));
    expect(body).toHaveLength(5);
    expect(body[0]).toContain('Записати');
    expect(body[0]).toContain('реєстр');
    expect(body[1]).toContain('очікується');
    expect(body[2]).toContain('прогноз');
    expect(body[3]).toContain('прогноз');
    expect(body[4]).toContain('записано ›');
    expect(body[4]).toContain('реінвестовано 9');
    expect(all('.pay-grid .pay-row.pay')[2]?.classList.contains('is-forecast')).toBe(true);
    expect(all('.pay-grid .pay-row.pay')[0]?.classList.contains('is-forecast')).toBe(false);
  });

  it('names the summary after a stock when the holding is a stock', async () => {
    const l = ledger();
    const f = withFund(l);
    l.state.assets = l.state.assets.map((a) => (a.id === f.fund.id ? { ...a, type: 'Stock' } : a));
    held(l, f, 'Stock');
    await startApp(l.state, `/subjects/${f.holding.id}`);
    expect($('section.detail-grid')?.getAttribute('aria-label')).toBe('Акція');
  });

  it('says the payments of the asset are not announced when they are not', async () => {
    const l = ledger();
    const f = withFund(l);
    held(l, f);
    l.state.distributions = [];
    setPayments(l, f, []);
    await startApp(l.state, `/subjects/${f.holding.id}`);
    expect(document.body.textContent).toContain('не оголошено');
    expect(document.body.textContent).toContain('оголосіть їх на сторінці активу');
  });
});

describe('«Інструменти» with funds', () => {
  afterEach(cleanUp);

  it('lists the due payment with a «виплата» pill, counts it, and has the «Фонди й акції» block', async () => {
    const l = ledger();
    const f = withFund(l);
    held(l, f);
    await startApp(l.state, '/subjects/instruments');
    expect(text(all('.tabs .tab'))).toEqual(["Об'єкти", 'Інструменти 1']);
    expect(text(all('.scroll-area .card h3'))).toEqual(['До запису', 'Фонди й акції']);
    const due = $('#due-title').closest('section')!;
    expect(flat(due)).toContain('Inzhur REIT · виплата');
    expect(flat(due)).toContain('реєстр');
    expect(flat(due)).toContain('1,10 ₴ / шт.');
    const funds = $('#funds-title').closest('section')!;
    const cells = text(Array.from(funds.querySelectorAll<HTMLElement>('tbody tr th, tbody tr td')));
    expect(cells[0]).toBe('Inzhur REIT');
    expect(cells[1]).toBe('100 шт.');
    expect(cells[2]).toBe('Щомісяця');
    expect(cells[3]).toBe('1,10 ₴');
    expect(cells[4]).toBe('до запису');
    expect(document.querySelector('#bonds-title')).toBeNull();
  });

  it('shows a dividend with its own pill', async () => {
    const l = ledger();
    const f = withFund(l);
    held(l, f);
    l.state.subjects = l.state.subjects.map((s) =>
      s.id === f.holding.id ? { ...s, kind: 'Stock' } : s,
    );
    setPayments(l, f, [{ ...row('Dividend', day(-1), { status: 'Due' }), asset: l.uah.id }]);
    await startApp(l.state, '/subjects/instruments');
    expect($('#due-title').closest('section')!.textContent).toContain('Inzhur REIT · дивіденд');
    button('Записати').click();
    await settle();
    expect(dialog().querySelector('h2')?.textContent).toBe('Записати дивіденд');
  });

  it('records the due distribution as plain income', async () => {
    const l = ledger();
    const f = withFund(l);
    held(l, f);
    await startApp(l.state, '/subjects/instruments');
    button('Записати').click();
    await settle();
    expect(dialog().querySelector('h2')?.textContent).toBe('Записати виплату');
    expect($<HTMLInputElement>('#record-gross').value).toBe('110');
    expect($<HTMLInputElement>('#record-tax-1').value).toBe('5,5');
    expect(flat(dialog())).toContain('+94,60');
    await submitDialog();
    const sent = made(l)[0]!;
    expect(sent.postings.map((p) => p.amount)).toEqual(['94.6', '9.9', '5.5', '-110']);
    expect(toasts()[0]?.[0]).toBe('Виплату записано');
    expect(l.state.calls.some((c) => c.endsWith('/holding/payments'))).toBe(true);
    expect(text(all('.tabs .tab'))).toEqual(["Об'єкти", 'Інструменти']);
  });

  it('records with reinvestment: the cost defaults to the net, the units grow', async () => {
    const l = ledger();
    const f = withFund(l);
    held(l, f);
    await startApp(l.state, '/subjects/instruments');
    button('Записати').click();
    await settle();
    expect(document.querySelector('#record-units')).toBeNull();
    $<HTMLButtonElement>('.cdk-dialog-container button[role="switch"]').click();
    await settle();
    expect(text(all('#record-account option'))).toEqual(['Оберіть…', 'Банки › ICU Broker']);
    expect($<HTMLSelectElement>('#record-account').value).toBe(f.broker.id);
    expect($<HTMLInputElement>('#record-cost').placeholder).toBe('94.6');
    expect(flat(dialog())).toContain('Не більше 94,60');
    await fill('#record-units', '9');
    expect(flat(dialog())).toContain('Ціна 10,51 ₴ за одиницю.');
    await fill('#record-cost', '94,5');
    expect(flat(dialog())).toContain('На «Bank UAH» лишиться 0,10');
    await submitDialog();
    const made1 = made(l)[0]!;
    expect(made1.postings.map((p) => [p.asset === f.fund.id ? 'F' : 'U', p.amount])).toEqual([
      ['U', '94.6'],
      ['U', '9.9'],
      ['U', '5.5'],
      ['U', '-110'],
      ['U', '-94.5'],
      ['U', '94.5'],
      ['F', '-9'],
      ['F', '9'],
    ]);
    expect(l.state.holdingSchedules![f.holding.id]?.units).toBe('109');
  });

  it('shows reinvestment mistakes on their fields and records nothing', async () => {
    const l = ledger();
    const f = withFund(l);
    held(l, f);
    await startApp(l.state, '/subjects/instruments');
    button('Записати').click();
    await settle();
    $<HTMLButtonElement>('.cdk-dialog-container button[role="switch"]').click();
    await settle();
    await choose($<HTMLSelectElement>('#record-account'), 'Оберіть');
    await fill('#record-cost', '200');
    await submitDialog();
    const errors = text(all('.cdk-dialog-container .field-error'));
    expect(errors).toContain('Вкажіть кількість.');
    expect(errors).toContain('Вартість не може перевищувати отриману суму.');
    expect(errors).toContain('Оберіть рахунок.');
    expect(made(l)).toHaveLength(0);
  });

  it('shows a server refusal of the reinvestment on its field', async () => {
    const l = ledger();
    const f = withFund(l);
    held(l, f);
    await startApp(l.state, '/subjects/instruments');
    button('Записати').click();
    await settle();
    $<HTMLButtonElement>('.cdk-dialog-container button[role="switch"]').click();
    await settle();
    await fill('#record-units', '9');
    // the account stops accepting the fund after the dialog opened
    l.state.accounts = l.state.accounts.map((a) =>
      a.id === f.broker.id ? { ...a, supportedAssets: [l.uah.id] } : a,
    );
    await submitDialog();
    expect(dialog().querySelector('#record-account')?.closest('.field')?.textContent).toContain(
      'Реінвестування не підходить',
    );
    expect(made(l)).toHaveLength(0);
  });
});
