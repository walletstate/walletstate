import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import {
  $,
  all,
  button,
  choose,
  dialog,
  fill,
  ledger,
  submitDialog,
  text,
  toasts,
} from '../../../../testing/entries-fixture';
import { period, terms } from '../../../../testing/fake-deposits';
import { cleanUp, settle, startApp } from '../../../../testing/test-app';

const day = (offset: number): string => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

/** «Депозит» becomes a deposit that matures in 20 days, with a recorded, a due and an upcoming period and one tax. */
function withDeposit(l: ReturnType<typeof ledger>): void {
  const opened = new Date();
  opened.setUTCFullYear(opened.getUTCFullYear() - 1);
  opened.setUTCDate(opened.getUTCDate() + 20);
  const dep = { ...l.deposit, kind: 'Deposit' as const };
  l.state.subjects = l.state.subjects.map((s) => (s.id === dep.id ? dep : s));
  l.state.deposits = [
    terms(dep, {
      asset: l.uah.id,
      openedOn: opened.toISOString().slice(0, 10),
      incomeAccount: l.salary.id,
      taxes: [{ name: 'ПДФО', rate: '18', account: l.commission.id }],
    }),
  ];
  l.state.schedules = {
    [dep.id]: [
      period('2026-08-06', '2026-09-06', 'Recorded', {
        gross: '140.38',
        taxes: ['25.27'],
        net: '115.11',
        entry: '9001' as never,
      }),
      period('2026-09-06', day(-1), 'Due', { gross: '144.90', taxes: ['26.08'], net: '118.82' }),
      period(day(-1), day(30), 'Upcoming', { gross: '141.62', taxes: ['25.49'], net: '116.13' }),
    ],
  };
}

async function openTerms(name: string): Promise<void> {
  $<HTMLButtonElement>(`button[aria-label="Дії з об'єктом ${name}"]`).click();
  await settle();
  all<HTMLButtonElement>('.menu .menu-item')
    .find((b) => b.textContent?.trim() === 'Умови депозиту…')!
    .click();
  await settle();
}

const tabs = () => text(all('.tabs .tab'));
const cards = () => text(all('.scroll-area .card h3'));

describe('deposits tab', () => {
  afterEach(cleanUp);

  it('carries the number of accruals to record and is part of the URL', async () => {
    const l = ledger();
    withDeposit(l);
    const harness = await startApp(l.state, '/subjects/instruments');
    expect(harness.routeDebugElement).toBeTruthy();
    expect(tabs()).toEqual(["Об'єкти", 'Інструменти 1']);
    expect($('.tabs .tab.active').textContent).toContain('Інструменти');
    expect(cards()).toEqual(['До запису', 'Погашення', 'Депозити']);
  });

  it('lists the due accrual with its net, and the deposit under maturities and all deposits', async () => {
    const l = ledger();
    withDeposit(l);
    await startApp(l.state, '/subjects/instruments');
    const due = $('#due-title').closest('section')!;
    expect(text(Array.from(due.querySelectorAll<HTMLElement>('.row-title')))).toEqual(['Депозит']);
    expect(due.textContent).toContain('118,82');
    expect(due.textContent).toContain('144,90');
    expect(due.textContent).toContain('Записати');
    const maturities = $('#maturity-title').closest('section')!;
    expect(maturities.textContent).toContain('Депозит');
    expect(maturities.textContent).toContain('пролонгується на 12 міс.');
    const rows = Array.from($('#all-title').closest('section')!.querySelectorAll('tbody tr'));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.textContent).toContain('14 %');
    expect(rows[0]?.textContent).toContain('до запису');
  });

  it('records a due accrual from the tab: the entry is created and the count goes away', async () => {
    const l = ledger();
    withDeposit(l);
    await startApp(l.state, '/subjects/instruments');
    button('Записати').click();
    await settle();
    expect(dialog().querySelector('h2')?.textContent).toBe('Записати нарахування');
    expect($<HTMLInputElement>('#record-gross').value).toBe('144,90');
    expect(dialog().textContent).toContain('+118,82');
    expect($<HTMLInputElement>('#record-description').value).toMatch(/^Відсотки · Депозит · /);
    await submitDialog();
    expect(l.state.calls).toContain(`POST /api/subjects/${l.deposit.id}/deposit/accruals`);
    expect(l.state.entries).toHaveLength(1);
    expect(l.state.entries[0]?.postings.map((p) => p.amount)).toEqual([
      '118.82',
      '26.08',
      '-144.9',
    ]);
    expect(toasts()[0]).toEqual(['Нарахування записано', undefined]);
    expect(tabs()).toEqual(["Об'єкти", 'Інструменти']);
    expect(document.querySelector('#due-title')).toBeNull();
  });

  it('reloads the overview once per recorded accrual and reads the due list from it', async () => {
    const l = ledger();
    withDeposit(l);
    await startApp(l.state, '/subjects/instruments');
    expect(l.state.calls.some((c) => c.includes('/deposit/schedule'))).toBe(false);
    const reloads = () => l.state.calls.filter((c) => c === 'GET /api/deposits').length;
    const before = reloads();
    button('Записати').click();
    await settle();
    await submitDialog();
    expect(reloads() - before).toBe(1);
    expect(l.state.calls.some((c) => c.includes('/deposit/schedule'))).toBe(false);
  });

  it('recomputes the taxes of a computed period from an edited gross, until a tax is edited', async () => {
    const l = ledger();
    withDeposit(l);
    await startApp(l.state, '/subjects/instruments');
    button('Записати').click();
    await settle();
    expect($<HTMLInputElement>('#record-tax-0').value).toBe('26,08');
    await fill('#record-gross', '200');
    expect($<HTMLInputElement>('#record-tax-0').value).toBe('36,00');
    await fill('#record-tax-0', '35');
    await fill('#record-gross', '300');
    expect($<HTMLInputElement>('#record-tax-0').value).toBe('35');
  });

  it('asks for the gross of a period without a rate and puts the taxes by the rates', async () => {
    const l = ledger();
    withDeposit(l);
    l.state.schedules![l.deposit.id] = [
      period('2026-09-06', day(-1), 'Due', { gross: null, taxes: null, net: null }),
    ];
    await startApp(l.state, '/subjects/instruments');
    expect($('#due-title').closest('section')!.textContent).toContain('суму не пораховано');
    button('Записати').click();
    await settle();
    expect($<HTMLInputElement>('#record-gross').value).toBe('');
    await submitDialog();
    expect(dialog().textContent).toContain('Введіть суму');
    await fill('#record-gross', '100');
    expect($<HTMLInputElement>('#record-tax-0').value).toBe('18,00');
  });

  it('redirects the old /subjects/deposits address to the instruments tab', async () => {
    const l = ledger();
    withDeposit(l);
    const harness = await startApp(l.state, '/subjects/deposits');
    expect(harness.routeNativeElement).toBeTruthy();
    expect(TestBed.inject(Router).url).toBe('/subjects/instruments');
    expect($('.tabs .tab.active').textContent).toContain('Інструменти');
  });

  it('explains how to add terms when there are no deposits', async () => {
    const l = ledger();
    await startApp(l.state, '/subjects/instruments');
    expect(text(all('.scroll-area .empty h3'))).toEqual(['Депозитів, облігацій і фондів ще немає']);
    expect(tabs()).toEqual(["Об'єкти", 'Інструменти']);
  });
});

describe('subjects with deposits', () => {
  afterEach(cleanUp);

  it('shows the rate and the maturity on the deposit row, and the menu opens the terms', async () => {
    const l = ledger();
    withDeposit(l);
    await startApp(l.state, '/subjects');
    const row = all('.tree-item').find((r) => r.textContent?.includes('Депозит'))!;
    expect(row.querySelector('.pill-accent')?.textContent?.trim()).toBe('14 %');
    expect(row.querySelector('.tree-tickers')?.textContent).toMatch(/^до .+ · Mono Black$/);
    $<HTMLButtonElement>('button[aria-label="Дії з об\'єктом Депозит"]').click();
    await settle();
    all<HTMLButtonElement>('.menu .menu-item')
      .find((b) => b.textContent?.trim() === 'Умови депозиту…')!
      .click();
    await settle();
    expect(dialog().querySelector('h2')?.textContent).toBe('Умови депозиту');
    expect($<HTMLInputElement>('#terms-account').value).toBe('Банки › Mono Black');
    expect($<HTMLInputElement>('input[aria-label="Ставка 1"]').value).toBe('14');
  });

  it('keeps the link of a deposit read-only in the subject dialog', async () => {
    const l = ledger();
    withDeposit(l);
    await startApp(l.state, '/subjects');
    $<HTMLButtonElement>('button[aria-label="Дії з об\'єктом Депозит"]').click();
    await settle();
    all<HTMLButtonElement>('.menu .menu-item')[0]!.click();
    await settle();
    expect($<HTMLInputElement>('#subject-deposit-link').value).toBe('Mono Black');
    expect(dialog().querySelector('[role="radiogroup"]')).toBeNull();
  });

  it('turns a subject into a deposit: account saved as the link, taxes prefilled, row shows the rate', async () => {
    const l = ledger();
    withDeposit(l);
    await startApp(l.state, '/subjects');
    $<HTMLButtonElement>('button[aria-label="Дії з об\'єктом Квартира"]').click();
    await settle();
    all<HTMLButtonElement>('.menu .menu-item')
      .find((b) => b.textContent?.trim() === 'Умови депозиту…')!
      .click();
    await settle();
    expect($<HTMLInputElement>('input[aria-label="Податок 1: назва"]').value).toBe('ПДФО');
    expect(dialog().textContent).toContain('взято з депозиту «Депозит»');
    await submitDialog();
    expect(dialog().querySelector('.field-error')?.textContent).toBeTruthy();
    await choose($<HTMLSelectElement>('#terms-account'), 'Банки › Bank UAH');
    await fill('input[aria-label="Ставка 1"]', '13,5');
    await submitDialog();
    const flat = l.state.subjects.find((s) => s.id === l.flat.id)!;
    expect(flat.link).toEqual({ type: 'Account', account: l.bankUah.id });
    expect(flat.kind).toBe('Deposit');
    expect(l.state.deposits?.find((d) => d.subject === l.flat.id)?.rates).toEqual([
      expect.objectContaining({ rate: '13.5' }),
    ]);
    expect(toasts()[0]?.[0]).toBe('Умови депозиту збережено');
    const row = all('.tree-item').find((r) => r.textContent?.includes('Квартира'))!;
    expect(row.querySelector('.pill-accent')?.textContent?.trim()).toBe('13,5 %');
  });

  it('removes the terms only after a confirmation: the subject is general again', async () => {
    const l = ledger();
    withDeposit(l);
    await startApp(l.state, '/subjects');
    await openTerms('Депозит');
    button('Прибрати умови').click();
    await settle();
    expect(all('.cdk-dialog-container h2').map((h) => h.textContent)).toContain(
      'Прибрати умови депозиту?',
    );
    expect(l.state.calls).not.toContain(`DELETE /api/subjects/${l.deposit.id}/deposit`);
    all<HTMLButtonElement>('.cdk-dialog-container button')
      .filter((b) => b.textContent?.trim() === 'Скасувати')
      .at(-1)!
      .click();
    await settle();
    expect(l.state.deposits).toHaveLength(1);
    button('Прибрати умови').click();
    await settle();
    button('Прибрати').click();
    await settle();
    expect(l.state.calls).toContain(`DELETE /api/subjects/${l.deposit.id}/deposit`);
    expect(l.state.deposits).toEqual([]);
    expect(toasts()[0]?.[0]).toBe('Умови депозиту прибрано');
    const row = all('.tree-item').find((r) => r.textContent?.includes('Депозит'))!;
    expect(row.querySelector('.pill-accent')).toBeNull();
  });

  it('loads the terms of a deposit itself when the overview is not loaded, and saves them', async () => {
    const l = ledger();
    withDeposit(l);
    l.state.failing = ['GET /api/deposits'];
    await startApp(l.state, '/subjects');
    await openTerms('Депозит');
    expect(l.state.calls).toContain(`GET /api/subjects/${l.deposit.id}/deposit`);
    expect($<HTMLInputElement>('input[aria-label="Ставка 1"]').value).toBe('14');
    expect($<HTMLInputElement>('input[aria-label="Податок 1: назва"]').value).toBe('ПДФО');
    await fill('input[aria-label="Ставка 1"]', '15');
    await submitDialog();
    expect(l.state.deposits).toHaveLength(1);
    expect(l.state.deposits?.[0]?.rates).toEqual([expect.objectContaining({ rate: '15' })]);
    expect(l.state.deposits?.[0]?.taxes).toHaveLength(1);
  });

  it('prefills new terms from the latest active deposit, not from a retired one', async () => {
    const l = ledger();
    withDeposit(l);
    const old = { ...l.car, kind: 'Deposit' as const };
    l.state.subjects = l.state.subjects.map((s) => (s.id === old.id ? old : s));
    l.state.deposits = [
      ...(l.state.deposits ?? []),
      terms(old, {
        asset: l.uah.id,
        incomeAccount: l.salary.id,
        taxes: [{ name: 'Збір', rate: '5', account: l.commission.id }],
      }),
    ];
    l.state.schedules![old.id] = [];
    await startApp(l.state, '/subjects');
    await openTerms('Квартира');
    expect($<HTMLInputElement>('input[aria-label="Податок 1: назва"]').value).toBe('ПДФО');
    expect(dialog().textContent).toContain('взято з депозиту «Депозит»');
  });

  it('shows the recorded periods a change would move, with their dates', async () => {
    const l = ledger();
    withDeposit(l);
    l.state.depositFailure = {
      error: 'DepositRecordedPeriodsMoved',
      details: { dates: ['2026-04-06'] },
    };
    await startApp(l.state, '/subjects');
    await openTerms('Депозит');
    await submitDialog();
    expect(dialog().querySelector('.form-error')?.textContent).toContain('6 кві 2026');
    expect(l.state.deposits).toHaveLength(1);
  });
});

describe('deposit page', () => {
  afterEach(cleanUp);

  it('reloads the schedule after a stale answer, so the refreshed message is true', async () => {
    const l = ledger();
    withDeposit(l);
    const id = l.deposit.id;
    await startApp(l.state, `/subjects/${id}`);
    const schedules = () => l.state.calls.filter((c) => c.endsWith('/deposit/schedule')).length;
    button('Записати').click();
    await settle();
    l.state.schedules![id] = l.state.schedules![id]!.map((p) =>
      p.status === 'Due' ? { ...p, status: 'Recorded' as const, entry: '9002' as never } : p,
    );
    const before = schedules();
    await submitDialog();
    expect(dialog().textContent).toContain('Ми оновили графік');
    expect(schedules()).toBeGreaterThan(before);
    expect(all('.report-table tbody tr').some((r) => r.textContent?.includes('Записати'))).toBe(
      false,
    );
  });

  it('shows the terms summary and the schedule: due first, forecast, then recorded linking to the entry', async () => {
    const l = ledger();
    withDeposit(l);
    await startApp(l.state, `/subjects/${l.deposit.id}`);
    expect(text(all('.detail-item .stat-label'))).toEqual([
      'Ставка',
      'Строк',
      'Відсотки',
      'Податки',
    ]);
    const summary = $('.detail-grid-4').textContent ?? '';
    expect(summary).toContain('14 %');
    expect(summary).toContain('12 міс., пролонгується');
    expect(summary).toContain('ПДФО 18 %');
    const rows = all('.report-table tbody tr').filter((r) =>
      r.closest('.card')?.querySelector('h3')?.textContent?.includes('Графік'),
    );
    expect(rows).toHaveLength(3);
    expect(rows[0]?.textContent).toContain('Записати');
    expect(rows[1]?.classList.contains('is-forecast')).toBe(true);
    expect(rows[1]?.textContent).toContain('прогноз');
    const link = rows[2]?.querySelector<HTMLAnchorElement>('a.pill');
    expect(link?.textContent?.trim()).toBe('записано ›');
    expect(link?.getAttribute('href')).toBe('/entries/9001');
    expect(text(all('.card h3'))).toContain('Графік нарахувань');
  });

  it('hides older recorded periods behind «Показати ще» and records from the page', async () => {
    const l = ledger();
    withDeposit(l);
    const id = l.deposit.id;
    const recorded = [1, 2, 3, 4].map((i) =>
      period(`2026-0${i}-06`, `2026-0${i + 1}-06`, 'Recorded', {
        gross: '10',
        taxes: ['1.8'],
        net: '8.2',
        entry: String(9100 + i) as never,
      }),
    );
    l.state.schedules![id] = [...recorded, ...l.state.schedules![id]!];
    await startApp(l.state, `/subjects/${id}`);
    const shownRecorded = () => all('a.pill-pos').length;
    expect(shownRecorded()).toBe(2);
    button('Показати ще 3 записаних').click();
    await settle();
    expect(shownRecorded()).toBe(5);
    button('Записати').click();
    await settle();
    await submitDialog();
    expect(l.state.entries).toHaveLength(1);
    expect(all('a.pill-pos').length).toBe(6);
    expect(all('.report-table tbody tr').some((r) => r.textContent?.includes('Записати'))).toBe(
      false,
    );
  });
});
