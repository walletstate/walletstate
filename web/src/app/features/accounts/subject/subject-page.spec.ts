import {
  $,
  all,
  button,
  choose,
  type Ledger,
  ledger,
  text,
} from '../../../../testing/entries-fixture';
import { entry } from '../../../../testing/fake-entries';
import { cleanUp, settle, startApp } from '../../../../testing/test-app';

const year = new Date().getFullYear();

/** Income 1000 and a spending of 300 on «Квартира», and 500 put into it from Mono Black to Bank UAH. */
function entries(f: Ledger) {
  return [
    entry(
      [
        [f.salary, f.uah.id, '-1000', f.flat],
        [f.bankUah, f.uah.id, '1000'],
      ],
      { kind: 'Income', datetime: `${year}-01-15T12:00:00Z`, description: 'Оренда' },
    ),
    entry(
      [
        [f.monoBlack, f.uah.id, '-300'],
        [f.groceries, f.uah.id, '300', f.flat],
      ],
      { kind: 'Spending', datetime: `${year}-02-10T12:00:00Z` },
    ),
    entry(
      [
        [f.monoBlack, f.uah.id, '-500', f.flat],
        [f.bankUah, f.uah.id, '500', f.flat],
      ],
      { kind: 'Transfer', datetime: `${year}-02-11T12:00:00Z` },
    ),
  ];
}

const figures = () => text(all('.report-figure'));
const tableRows = (n = 0) =>
  Array.from(document.querySelectorAll('.report-table')[n]?.querySelectorAll('tr') ?? []).map((r) =>
    text(Array.from(r.querySelectorAll<HTMLElement>('th, td'))),
  );

describe('subject page', () => {
  afterEach(cleanUp);

  it('shows the link and folder, and income, expenses and the result from categories only', async () => {
    const l = ledger(entries);
    await startApp(l.state, `/subjects/${l.flat.id}`);
    expect($('.topbar-title h1').textContent).toBe('Квартира');
    expect($('.page .toolbar .form-note').textContent).toBe("Нерухомість · без зв'язку");
    expect(text(all('.report-stat .stat-label'))).toEqual(['Доходи', 'Витрати', 'Результат']);
    expect(figures()).toEqual(['1 000,00 ₴', '300,00 ₴', '+700,00 ₴']);
    expect(l.state.calls).toContain(`GET /api/subjects/${l.flat.id}/report`);
  });

  it('shows the period × category table by month with a result per month and a total', async () => {
    const l = ledger(entries);
    await startApp(l.state, `/subjects/${l.flat.id}`);
    expect($('.card h2').textContent).toBe('За місяцями');
    expect(tableRows(0)).toEqual([
      ['Місяць', 'Зарплата', 'Продукти', 'Результат'],
      ['Січень', '1 000,00 ₴', '—', '+1 000,00 ₴'],
      ['Лютий', '—', '300,00 ₴', '−300,00 ₴'],
      ['Разом', '1 000,00 ₴', '300,00 ₴', '+700,00 ₴'],
    ]);
  });

  it('shows the movements on accounts apart, not part of the result', async () => {
    const l = ledger(entries);
    await startApp(l.state, `/subjects/${l.flat.id}`);
    expect(text(all('.card h2'))).toEqual(['За місяцями', 'Рух по рахунках']);
    expect(tableRows(1)).toEqual([
      ['Місяць', 'Mono Black', 'Bank UAH'],
      ['Лютий', '−500,00 ₴', '+500,00 ₴'],
      ['Разом', '−500,00 ₴', '+500,00 ₴'],
    ]);
    expect(figures()).toEqual(['1 000,00 ₴', '300,00 ₴', '+700,00 ₴']);
    expect($('.page-note').textContent).toContain('не перераховуються');
  });

  it('says so when the period had only income and expenses', async () => {
    const l = ledger((f) => entries(f).slice(0, 2));
    await startApp(l.state, `/subjects/${l.flat.id}`);
    expect(text(all('.report-empty'))).toEqual(["За цей період об'єкт мав лише доходи й витрати."]);
  });

  it('changes the period: all time by year, a chosen year by month', async () => {
    const l = ledger((f) => [
      ...entries(f),
      entry(
        [
          [f.salary, f.uah.id, '-200', f.flat],
          [f.bankUah, f.uah.id, '200'],
        ],
        { kind: 'Income', datetime: `${year - 1}-06-01T12:00:00Z` },
      ),
    ]);
    await startApp(l.state, `/subjects/${l.flat.id}`);
    expect(figures()[0]).toBe('1 000,00 ₴');
    button('Увесь час').click();
    await settle();
    expect($('.card h2').textContent).toBe('За роками');
    expect(figures()[0]).toBe('1 200,00 ₴');
    expect(tableRows(0).map((r) => r[0])).toEqual(['Рік', String(year - 1), String(year), 'Разом']);
    button('Рік…').click();
    await settle();
    await choose($('select[aria-label="Рік"]'), String(year - 1));
    expect(figures()).toEqual(['200,00 ₴', '0,00 ₴', '+200,00 ₴']);
    expect(tableRows(0).map((r) => r[0])).toEqual(['Місяць', 'Червень', 'Разом']);
  });

  it('shows an empty state for a subject without postings', async () => {
    const l = ledger();
    await startApp(l.state, `/subjects/${l.deposit.id}`);
    expect($('.empty h3').textContent).toBe('За цей період нічого немає');
    expect($('.page .toolbar .form-note').textContent).toBe('Mono Black');
  });

  it('says a subject was not found', async () => {
    const l = ledger();
    await startApp(l.state, '/subjects/999999');
    expect($('.empty h3').textContent).toBe("Об'єкт не знайдено");
  });

  it('shows a failed report with a retry', async () => {
    const l = ledger(entries);
    l.state.failing = [`GET /api/subjects/${l.flat.id}/report`];
    await startApp(l.state, `/subjects/${l.flat.id}`);
    expect($('.error-state h3').textContent).toBe('Не вдалося завантажити звіт');
    l.state.failing = [];
    button('Спробувати ще раз').click();
    await settle();
    expect(figures()[0]).toBe('1 000,00 ₴');
  });

  it("has a back link to «Об'єкти»", async () => {
    const l = ledger(entries);
    await startApp(l.state, `/subjects/${l.flat.id}`);
    const back = $<HTMLAnchorElement>('.topbar-back');
    expect(back.getAttribute('href')).toBe('/subjects');
    expect(back.textContent).toBe("Об'єкти");
  });

  it('edits the subject from its page', async () => {
    const l = ledger(entries);
    await startApp(l.state, `/subjects/${l.flat.id}`);
    button('Редагувати').click();
    await settle();
    expect($<HTMLInputElement>('#subject-name').value).toBe('Квартира');
  });

  it('turns the table into a list on a phone', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('max-width'),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const l = ledger(entries);
    await startApp(l.state, `/subjects/${l.flat.id}`);
    expect(document.querySelector('.report-table')).toBeNull();
    const rows = all('.card .list .row');
    expect(text(rows.map((r) => r.querySelector('.row-title') as HTMLElement))).toEqual([
      'Січень',
      'Лютий',
      'Разом',
      'Лютий',
    ]);
    expect(rows[1]?.textContent).toContain('Продукти');
  });
});
