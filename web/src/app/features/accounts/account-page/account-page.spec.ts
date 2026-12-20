import {
  $,
  all,
  button,
  choose,
  dialog,
  entry,
  fill,
  pickDay,
  ledger,
  submitDialog,
  text,
} from '../../../../testing/entries-fixture';
import { TestBed } from '@angular/core/testing';

import { cleanUp, settle, startApp } from '../../../../testing/test-app';
import { Toasts } from '../../../ui/toast/toast';

function mono() {
  return ledger((f) => [
    entry(
      [
        [f.salary, f.uah.id, '-5000'],
        [f.monoBlack, f.uah.id, '5000'],
      ],
      { kind: 'Income', description: 'Зарплата', datetime: '2024-03-01T10:00:00Z' },
    ),
    entry(
      [
        [f.monoBlack, f.uah.id, '-810.74'],
        [f.groceries, f.uah.id, '810.74'],
      ],
      { kind: 'Spending', description: 'Сільпо', datetime: '2024-03-10T12:32:00Z' },
    ),
    entry(
      [
        [f.salary, f.usd.id, '-120'],
        [f.monoBlack, f.usd.id, '120'],
      ],
      { kind: 'Income', description: 'Повернення', datetime: '2024-11-24T17:02:00Z' },
    ),
  ]);
}

const figures = () => text(all('.balance-item .amount'));

describe('account page', () => {
  afterEach(cleanUp);

  it('shows the balances per asset and the register with the balance after each posting', async () => {
    const l = mono();
    await startApp(l.state, `/accounts/${l.monoBlack.id}`);
    expect($('.topbar-title h1').textContent).toBe('Mono Black');
    expect($('.topbar-back').textContent).toBe('Рахунки');
    const facts = text(all('.detail-aside .detail-item'));
    expect(facts.map((f) => f.replace(/\s+/g, ' '))).toEqual(['ТипАктив', 'ПапкаБанки']);
    expect(
      document.querySelector('.page.page-detail > .detail-aside + .detail-main'),
    ).not.toBeNull();
    expect(figures()).toEqual(['4 189,26 ₴', '120,00 $']);
    expect(text(all('.balance-item .form-note'))).toEqual(['UAH · Гривня', 'USD · Долар США']);
    const rows = all('.scroll-area .card.list .row');
    expect(text(rows.map((r) => r.querySelector<HTMLElement>('.row-title')!))).toEqual([
      'Повернення',
      'Сільпо',
      'Зарплата',
    ]);
    expect(text(rows.map((r) => r.querySelector<HTMLElement>('.row-amt .amount')!))).toEqual([
      '+120,00 $',
      '−810,74 ₴',
      '+5 000,00 ₴',
    ]);
    expect(text(rows.map((r) => r.querySelector<HTMLElement>('.row-balance')!))).toEqual([
      'залишок 120,00 $',
      'залишок 4 189,26 ₴',
      'залишок 5 000,00 ₴',
    ]);
    expect(rows[1]!.querySelector('.row-sub')?.textContent).toBe(
      '10.03.2024 14:32 · Витрата · Продукти',
    );
    expect(rows[1]!.getAttribute('href')).toMatch(/^\/entries\/\d+$/);
  });

  it('shows the balances at the end of a chosen day', async () => {
    const l = mono();
    await startApp(l.state, `/accounts/${l.monoBlack.id}`);
    await pickDay('#account-date', '2024-03-05');
    expect(figures()).toEqual(['5 000,00 ₴']);
    await pickDay('#account-date', '2024-03-10');
    expect(figures()).toEqual(['4 189,26 ₴']);
    await pickDay('#account-date', '2024-02-01');
    expect(text(all('.scroll-area p.form-note'))).toEqual(['На цю дату залишку немає.']);
    const asked = l.state.calls.filter((c) => c === 'GET /api/balances');
    expect(asked.length).toBeGreaterThanOrEqual(3);
  });

  it('filters the register by asset when the account has several', async () => {
    const l = mono();
    await startApp(l.state, `/accounts/${l.monoBlack.id}`);
    expect(text(all('.pill-group .pill-filter'))).toEqual(['Усі', 'UAH', 'USD']);
    all<HTMLButtonElement>('.pill-group .pill-filter')[1]!.click();
    await settle();
    expect(all('.pill-group .pill-filter')[1]!.getAttribute('aria-pressed')).toBe('true');
    expect(text(all('.scroll-area .card.list .row-title'))).toEqual(['Сільпо', 'Зарплата']);
    all<HTMLButtonElement>('.pill-group .pill-filter')[0]!.click();
    await settle();
    expect(all('.scroll-area .card.list .row')).toHaveLength(3);
  });

  it('offers the asset filter from the account’s balances even when the first page has one asset', async () => {
    const l = mono();
    l.state.pageSize = 1;
    await startApp(l.state, `/accounts/${l.monoBlack.id}`);
    expect(all('.scroll-area .card.list .row')).toHaveLength(1);
    expect(text(all('.pill-group .pill-filter'))).toEqual(['Усі', 'UAH', 'USD']);
  });

  it('has no filter for an account with one asset, and pages the register with «Показати ще»', async () => {
    const l = mono();
    l.state.pageSize = 2;
    const harness = await startApp(l.state, `/accounts/${l.groceries.id}`);
    expect(all('.pill-group')).toHaveLength(0);
    expect(text(all('.scroll-area .card.list .row-title'))).toEqual(['Сільпо']);
    await harness.navigateByUrl(`/accounts/${l.monoBlack.id}`);
    await settle();
    expect(all('.scroll-area .card.list .row')).toHaveLength(2);
    button('Показати ще').click();
    await settle();
    expect(all('.scroll-area .card.list .row')).toHaveLength(3);
  });

  it('opens the entry dialog with the account chosen, and shows the new posting', async () => {
    const l = mono();
    await startApp(l.state, `/accounts/${l.monoBlack.id}`);
    $<HTMLButtonElement>('.topbar .new-entry').click();
    await settle();
    expect($<HTMLSelectElement>('#entry-account').selectedOptions[0]?.textContent).toContain(
      'Mono Black',
    );
    await choose($('#entry-category'), 'Їжа › Продукти');
    await fill('#entry-amount', '100');
    await submitDialog();
    expect(text(all('.scroll-area .card.list .row-title'))[0]).toBe('Витрата');
    expect(figures()).toEqual(['4 089,26 ₴', '120,00 $']);
  });

  it('says so for an account that is not in the wallet', async () => {
    const l = mono();
    await startApp(l.state, '/accounts/12345');
    expect($('.empty h3').textContent).toBe('Рахунок не знайдено');
  });
});

describe('income categories read positive', () => {
  afterEach(cleanUp);

  it('shows the balances of «Доходи» with the opposite sign and keeps expenses as they are', async () => {
    const l = mono();
    await startApp(l.state, '/categories/income');
    const salary = all('.scroll-area .tree-item').find(
      (r) => r.querySelector('.tree-label')?.textContent === 'Зарплата',
    )!;
    expect(
      text(
        Array.from(
          salary.querySelectorAll<HTMLElement>(
            '.tree-balance > .tree-balances > .tree-amt > .amount',
          ),
        ),
      ),
    ).toEqual(['5 000,00 ₴', '120,00 $']);
  });

  it('shows the page of an income category with its balance, register and running balance positive', async () => {
    const l = mono();
    await startApp(l.state, `/accounts/${l.salary.id}`);
    expect(figures()).toEqual(['5 000,00 ₴', '120,00 $']);
    const rows = all('.row-group a.row');
    expect(
      text(
        rows.map((r) =>
          r.querySelector<HTMLElement>('.row-amt .amount:not(.row-balance .amount)')!,
        ),
      ),
    ).toEqual(['+120,00 $', '+5 000,00 ₴']);
    expect(text(rows.map((r) => r.querySelector<HTMLElement>('.row-balance')!))).toEqual([
      'залишок 120,00 $',
      'залишок 5 000,00 ₴',
    ]);
    expect(rows[0]!.querySelector('.amt-pos')).not.toBeNull();
  });
});

describe('«Рахунки» with balances', () => {
  afterEach(cleanUp);

  it('shows non-zero balances per account, tickers when there are none, and links the name', async () => {
    const l = mono();
    await startApp(l.state, '/accounts');
    const row = (name: string) =>
      all('.scroll-area .tree-item').find(
        (r) => r.querySelector('.tree-label')?.textContent === name,
      )!;
    expect(
      text(
        Array.from(
          row('Mono Black').querySelectorAll<HTMLElement>(
            '.tree-balance > .tree-balances > .tree-amt > .amount',
          ),
        ),
      ),
    ).toEqual(['4 189,26 ₴', '120,00 $']);
    expect(row('Mono Black').querySelectorAll('.tree-balance ws-amount')).toHaveLength(2);
    expect(row('Mono Black').querySelector('a.tree-label')?.getAttribute('href')).toBe(
      `/accounts/${l.monoBlack.id}`,
    );
    expect(row('Bank UAH').querySelector('.amount')).toBeNull();
    expect(row('Bank UAH').querySelector('.tree-tickers')?.textContent).toBe('UAH');
  });

  it('refreshes the balances after an entry is recorded', async () => {
    const l = mono();
    await startApp(l.state, '/accounts');
    $<HTMLButtonElement>('.topbar .new-entry').click();
    await settle();
    await choose($('#entry-account'), 'Банки › Bank UAH');
    await choose($('#entry-category'), 'Їжа › Продукти');
    await fill('#entry-amount', '45,5');
    await submitDialog();
    const bank = all('.scroll-area .tree-item').find(
      (r) => r.querySelector('.tree-label')?.textContent === 'Bank UAH',
    )!;
    expect(text([bank.querySelector<HTMLElement>('.tree-balance')!])).toEqual(['−45,50 ₴']);
  });
});

describe('account page actions', () => {
  afterEach(cleanUp);
  const actions = () => text(all('.detail-aside .toolbar button'));
  const act = async (label: string) => {
    button(label).click();
    await settle();
    await settle();
  };

  it('offers edit, move and archive in the side column', async () => {
    const l = mono();
    await startApp(l.state, `/accounts/${l.monoBlack.id}`);
    expect(actions()).toEqual(['Редагувати', 'Перемістити…', 'Архівувати']);
  });

  it('edits the account from its page, and the page shows the new name', async () => {
    const l = mono();
    await startApp(l.state, `/accounts/${l.monoBlack.id}`);
    await act('Редагувати');
    expect($<HTMLInputElement>('#account-name').value).toBe('Mono Black');
    await fill('#account-name', 'Mono Black 2');
    await submitDialog();
    await settle();
    expect(document.querySelector('.cdk-dialog-container')).toBeNull();
    expect($('.topbar-title h1').textContent).toBe('Mono Black 2');
  });

  it('moves the account from its page into another folder, and the page shows the folder', async () => {
    const l = mono();
    await startApp(l.state, `/accounts/${l.monoBlack.id}`);
    await act('Перемістити…');
    expect(dialog().querySelector('h2')?.textContent).toBe('Перемістити рахунок');
    all<HTMLInputElement>('.cdk-dialog-container input[type="radio"]')[0]!.click();
    await settle();
    button('Перемістити').click();
    await settle();
    await settle();
    expect(l.state.calls.some((c) => c.endsWith(`/api/accounts/${l.monoBlack.id}/move`))).toBe(
      true,
    );
    expect(document.querySelector('.cdk-dialog-container')).toBeNull();
    const facts = text(all('.detail-aside .detail-item')).map((f) => f.replace(/\s+/g, ' '));
    expect(facts[1]).toContain('Верхній рівень');
  });

  it('archives the account and then restores it, with the button and the toast following', async () => {
    const l = mono();
    await startApp(l.state, `/accounts/${l.monoBlack.id}`);
    await act('Архівувати');
    expect(actions()).toEqual(['Редагувати', 'Перемістити…', 'Відновити']);
    await act('Відновити');
    expect(actions()).toEqual(['Редагувати', 'Перемістити…', 'Архівувати']);
    expect(l.state.calls).toContain(`POST /api/accounts/${l.monoBlack.id}/retire`);
    expect(l.state.calls).toContain(`POST /api/accounts/${l.monoBlack.id}/reactivate`);
  });

  it('offers no actions on a system account', async () => {
    const l = mono();
    await startApp(l.state, `/accounts/${l.conversion.id}`);
    expect(actions()).toEqual([]);
  });

  it('marks an archived account with a pill', async () => {
    const l = mono();
    await startApp(l.state, `/accounts/${l.monoBlack.id}`);
    expect(document.querySelector('.detail-aside .pill')).toBeNull();
    await act('Архівувати');
    expect(document.querySelector('.detail-aside .pill')?.textContent?.trim()).toBe('В архіві');
  });

  it('says so, instead of doing nothing, when the account cannot be loaded for an action', async () => {
    const l = mono();
    await startApp(l.state, `/accounts/${l.monoBlack.id}`);
    l.state.accounts = l.state.accounts.filter((a) => a.id !== l.monoBlack.id);
    await act('Редагувати');
    expect(document.querySelector('.cdk-dialog-container')).toBeNull();
    expect(
      TestBed.inject(Toasts)
        .messages()
        .map((m) => m.title),
    ).toEqual(['Не вдалося завантажити рахунок']);
  });

  it('asks for the accounts once when an action is used first', async () => {
    const l = mono();
    await startApp(l.state, `/accounts/${l.monoBlack.id}`);
    const before = l.state.calls.filter((c) => c === 'GET /api/accounts').length;
    await act('Редагувати');
    expect(l.state.calls.filter((c) => c === 'GET /api/accounts').length - before).toBe(1);
  });
});
