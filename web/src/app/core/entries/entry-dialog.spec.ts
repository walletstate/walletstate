import { TestBed } from '@angular/core/testing';

import {
  $,
  all,
  choose,
  dialog,
  entry,
  fill,
  ledger,
  pickTab,
  submitDialog,
  text,
  toasts,
} from '../../../testing/entries-fixture';
import { cleanUp, settle, startApp } from '../../../testing/test-app';
import { WalletAssetsStore } from '../wallet-assets/wallet-assets-store';
import { EntryLookups } from './entry-lookups';

const open = async (state: ReturnType<typeof ledger>['state'], url = '/entries') => {
  await startApp(state, url);
  $<HTMLButtonElement>('.topbar .new-entry').click();
  await settle();
};

const saved = (state: ReturnType<typeof ledger>['state']) =>
  state.entries[0]!.postings.map((p) => `${p.account} ${p.asset} ${p.amount}`);

describe('entry dialog', () => {
  afterEach(cleanUp);

  it('records an income on the account chosen, in the asset the account offers', async () => {
    const l = ledger();
    await open(l.state);
    await pickTab('Дохід');
    await choose($('#entry-account'), 'Банки › Bank USD');
    await choose($('#entry-category'), 'Зарплата');
    await fill('#entry-amount', '1 500,5');
    await submitDialog();
    expect(l.state.entries[0]!.kind).toBe('Income');
    expect(saved(l.state)).toEqual([
      `${l.salary.id} ${l.usd.id} -1500.5`,
      `${l.bankUsd.id} ${l.usd.id} 1500.5`,
    ]);
  });

  it('offers only the assets the account supports, the first one chosen', async () => {
    const l = ledger();
    await open(l.state);
    await choose($('#entry-account'), 'Банки › Bank UAH');
    expect(text(all('.cdk-dialog-container .segmented button'))).toEqual(['UAH']);
    await choose($('#entry-account'), 'Банки › Mono Black');
    expect(text(all('.cdk-dialog-container .segmented button'))).toEqual(['UAH', 'USD']);
    all<HTMLButtonElement>('.cdk-dialog-container .segmented button')[1]!.click();
    await settle();
    await choose($('#entry-category'), 'Їжа › Продукти');
    await fill('#entry-amount', '5');
    await submitDialog();
    expect(saved(l.state)[0]).toBe(`${l.monoBlack.id} ${l.usd.id} -5`);
  });

  it('does not offer archived accounts or a category of the wrong tree', async () => {
    const l = ledger();
    await open(l.state);
    const accounts = text(Array.from($<HTMLSelectElement>('#entry-account').options));
    expect(accounts).toContain('Банки › Mono Black');
    expect(accounts.join()).not.toContain('Privat');
    const categories = text(Array.from($<HTMLSelectElement>('#entry-category').options));
    expect(categories).toEqual(['Оберіть…', 'Їжа › Продукти', 'Банк › Комісії']);
  });

  it('records a transfer with a fee charged on top', async () => {
    const l = ledger();
    await open(l.state);
    await pickTab('Переказ');
    await choose($('#entry-from'), 'Банки › Mono Black');
    await choose($('#entry-to'), 'Банки › Bank UAH');
    await fill('#entry-amount', '5000');
    await choose($('#entry-fee-category'), 'Банк › Комісії');
    await fill('#entry-fee-amount', '25,50');
    await submitDialog();
    expect(l.state.entries[0]!.kind).toBe('Transfer');
    expect(saved(l.state)).toEqual([
      `${l.monoBlack.id} ${l.uah.id} -5025.5`,
      `${l.bankUah.id} ${l.uah.id} 5000`,
      `${l.commission.id} ${l.uah.id} 25.50`,
    ]);
  });

  it('refuses a transfer to the same account and a fee amount without a category', async () => {
    const l = ledger();
    await open(l.state);
    await pickTab('Переказ');
    await choose($('#entry-from'), 'Банки › Mono Black');
    await choose($('#entry-to'), 'Банки › Mono Black');
    await fill('#entry-amount', '1');
    await fill('#entry-fee-amount', '2');
    await submitDialog();
    expect(text(all('.cdk-dialog-container .field-error'))).toEqual([
      'Оберіть інший рахунок.',
      'Оберіть категорію комісії.',
    ]);
    expect(l.state.entries).toHaveLength(0);
  });

  it('previews the derived postings of an exchange with a fee and saves them', async () => {
    const l = ledger();
    await open(l.state);
    await pickTab('Обмін');
    await choose($('#entry-from-account'), 'Банки › Bank UAH');
    await fill('#entry-from-amount', '91 800,00');
    await choose($('#entry-to-account'), 'Банки › Bank USD');
    await fill('#entry-to-amount', '2000');
    await choose($('#entry-fee-category'), 'Банк › Комісії');
    await fill('#entry-fee-amount', '100');
    expect(text(all('.cdk-dialog-container .sum-grid span'))).toEqual([
      'Bank UAH',
      '−91 900,00 ₴',
      'Конвертація',
      '+91 800,00 ₴',
      'Конвертація',
      '−2 000,00 $',
      'Bank USD',
      '+2 000,00 $',
      'Комісії',
      '+100,00 ₴',
    ]);
    await submitDialog();
    expect(l.state.entries[0]!.kind).toBe('Exchange');
    expect(saved(l.state)).toEqual([
      `${l.bankUah.id} ${l.uah.id} -91900`,
      `${l.conversion.id} ${l.uah.id} 91800.00`,
      `${l.conversion.id} ${l.usd.id} -2000`,
      `${l.bankUsd.id} ${l.usd.id} 2000`,
      `${l.commission.id} ${l.uah.id} 100`,
    ]);
  });

  it('checks the advanced form live and saves only when every asset is balanced', async () => {
    const l = ledger();
    await open(l.state);
    await pickTab('Розширена');
    const save = () => all<HTMLButtonElement>('.cdk-dialog-container .modal-foot button')[1]!;
    await choose($('select[aria-label="Рахунок, рух 1"]'), 'Банки › Bank UAH');
    await fill('input[aria-label="Сума, рух 1"]', '−100,00');
    await choose($('select[aria-label="Рахунок, рух 2"]'), 'Їжа › Продукти');
    await fill('input[aria-label="Сума, рух 2"]', '90');
    expect(text(all('.cdk-dialog-container [role="status"] .pill'))).toEqual([
      'UAH −10,00 — не збалансовано',
    ]);
    expect(save().disabled).toBe(true);
    await fill('input[aria-label="Сума, рух 2"]', '100');
    expect(text(all('.cdk-dialog-container [role="status"] .pill'))).toEqual(['UAH 0']);
    expect(save().disabled).toBe(false);
    $<HTMLButtonElement>('.cdk-dialog-container button.btn-ghost.btn-sm').click();
    await settle();
    expect(all('.cdk-dialog-container .line-row')).toHaveLength(3);
    await choose($('select[aria-label="Рахунок, рух 3"]'), 'Банки › Bank UAH');
    await fill('input[aria-label="Сума, рух 3"]', '1');
    expect(save().disabled).toBe(true);
    $<HTMLButtonElement>('button[aria-label="Прибрати рух 3"]').click();
    await settle();
    expect(save().disabled).toBe(false);
    await submitDialog();
    expect(saved(l.state)).toEqual([
      `${l.bankUah.id} ${l.uah.id} -100.00`,
      `${l.groceries.id} ${l.uah.id} 100`,
    ]);
    expect(l.state.entries[0]!.kind).toBeNull();
  });

  it('reads the advanced postings as blocks and shows the balance line only once an amount is typed', async () => {
    const l = ledger();
    await open(l.state);
    await pickTab('Розширена');
    const dlg = () => $('.cdk-dialog-container');
    expect(dlg().querySelector('.line-head')).toBeNull();
    expect(dlg().querySelector('[role="status"]')?.textContent?.trim()).toBe('');
    const placeholder = (n: number) =>
      dlg().querySelector<HTMLInputElement>(`input[aria-label="Теги, рух ${n}"]`)!.placeholder;
    expect([placeholder(1), placeholder(2)]).toEqual(['Теги', 'Теги']);
    const first = $<HTMLSelectElement>('select[aria-label="Рахунок, рух 1"]');
    expect(first.options[0]!.textContent?.trim()).toBe('Оберіть рахунок…');
    expect(first.options[0]!.disabled).toBe(true);
    await fill('input[aria-label="Сума, рух 1"]', '5');
    expect(dlg().querySelector('[role="status"]')?.textContent).toContain('Баланс за активами');
  });

  it('carries a filled simple form over to the advanced tab as its postings', async () => {
    const l = ledger();
    await open(l.state);
    await choose($('#entry-account'), 'Банки › Bank UAH');
    await choose($('#entry-category'), 'Їжа › Продукти');
    await fill('#entry-amount', '12,5');
    await pickTab('Розширена');
    expect(
      all<HTMLInputElement>('.cdk-dialog-container .line-row input').map((i) => i.value),
    ).toEqual(['-12,5', '12,5']);
    expect(text(all('.cdk-dialog-container [role="status"] .pill'))).toEqual(['UAH 0']);
  });

  it('shows server errors on the field they name', async () => {
    const l = ledger();
    await open(l.state);
    await choose($('#entry-account'), 'Банки › Bank UAH');
    await choose($('#entry-category'), 'Їжа › Продукти');
    await fill('#entry-amount', '1');
    l.state.accounts = l.state.accounts.map((a) =>
      a.id === l.bankUah.id ? { ...a, isActive: false } : a,
    );
    await submitDialog();
    expect(dialog()).toBeTruthy();
    expect(text(all('.cdk-dialog-container .field-error'))).toEqual([
      'Рахунок в архіві. Відновіть його або оберіть інший.',
    ]);
    expect($('#entry-account').closest('.field')?.querySelector('.field-error')).toBeTruthy();
  });

  it('opens an entry on the tab of its kind and on the advanced form when no form fits', async () => {
    const l = ledger((f) => [
      entry(
        [
          [f.bankUah, f.uah.id, '-91900'],
          [f.conversion, f.uah.id, '91800'],
          [f.conversion, f.usd.id, '-2000'],
          [f.bankUsd, f.usd.id, '2000'],
          [f.commission, f.uah.id, '100'],
        ],
        { kind: 'Exchange', description: 'Обмін', datetime: '2026-11-26T09:05:00Z' },
      ),
      entry(
        [
          [f.bankUah, f.uah.id, '-100'],
          [f.groceries, f.uah.id, '90'],
          [f.commission, f.uah.id, '10'],
        ],
        { kind: 'Spending', description: 'Три рухи', datetime: '2026-11-25T09:05:00Z' },
      ),
    ]);
    await startApp(l.state, `/entries/${l.state.entries[0]!.id}`);
    $<HTMLButtonElement>('.scroll-area .btn-soft').click();
    await settle();
    expect($('.cdk-dialog-container [role="tab"][aria-selected="true"]').textContent?.trim()).toBe(
      'Обмін',
    );
    expect($<HTMLInputElement>('#entry-from-amount').value).toBe('91800');
    expect($<HTMLInputElement>('#entry-fee-amount').value).toBe('100');
    expect(dialog().querySelector('h2')?.textContent).toBe('Редагувати операцію');
  });

  it('opens an entry whose postings fit no form on the advanced tab, with its postings', async () => {
    const l = ledger((f) => [
      entry(
        [
          [f.bankUah, f.uah.id, '-100'],
          [f.groceries, f.uah.id, '90'],
          [f.commission, f.uah.id, '10'],
        ],
        { kind: 'Spending', description: 'Три рухи', datetime: '2026-11-25T09:05:00Z' },
      ),
    ]);
    await startApp(l.state, `/entries/${l.state.entries[0]!.id}`);
    $<HTMLButtonElement>('.scroll-area .btn-soft').click();
    await settle();
    expect($('.cdk-dialog-container [role="tab"][aria-selected="true"]').textContent?.trim()).toBe(
      'Розширена',
    );
    expect(
      all<HTMLInputElement>('.cdk-dialog-container .line-row input').map((i) => i.value),
    ).toEqual(['-100', '90', '10']);
    await fill('#entry-description', 'Три рухи, змінено');
    await submitDialog();
    expect(l.state.entries[0]!.version).toBe(2);
    expect(l.state.entries[0]!.kind).toBe('Spending');
    expect(l.state.history).toHaveLength(1);
    expect(toasts()).toEqual([['Зміни збережено', 'Три рухи, змінено']]);
  });

  it('waits for the accounts before choosing the tab of an edited entry', async () => {
    const l = ledger((f) => [
      entry(
        [
          [f.monoBlack, f.uah.id, '-10'],
          [f.groceries, f.uah.id, '10'],
        ],
        { kind: 'Spending', description: 'Кава' },
      ),
    ]);
    await startApp(l.state, `/entries/${l.state.entries[0]!.id}`);
    // The dialog is opened while the accounts are being loaded again after a wallet change.
    const lookups = TestBed.inject(EntryLookups);
    vi.spyOn(lookups, 'reload').mockResolvedValue();
    lookups.status.set('loading');
    $<HTMLButtonElement>('.scroll-area .btn-soft').click();
    await settle();
    expect(document.querySelector('.cdk-dialog-container [role="tablist"]')).toBeNull();
    lookups.status.set('ready');
    await settle();
    expect($('.cdk-dialog-container [role="tab"][aria-selected="true"]').textContent?.trim()).toBe(
      'Витрата',
    );
    expect($<HTMLInputElement>('#entry-amount').value).toBe('10');
  });

  /** Empties the wallet's assets, as while they load; the function returned brings them. */
  const lateAssets = () => {
    const assets = TestBed.inject(WalletAssetsStore);
    const list = assets.list();
    vi.spyOn(assets, 'reload').mockResolvedValue();
    assets.list.set([]);
    return async () => {
      assets.list.set(list);
      await settle();
    };
  };

  it('fills in the asset of a chosen account when the assets arrive after it', async () => {
    const l = ledger();
    await startApp(l.state, '/entries');
    const arrive = lateAssets();
    $<HTMLButtonElement>('.topbar .new-entry').click();
    await settle();
    await choose($('#entry-account'), 'Банки › Bank USD');
    await choose($('#entry-category'), 'Їжа › Продукти');
    await fill('#entry-amount', '5');
    await arrive();
    await submitDialog();
    expect(saved(l.state)).toEqual([
      `${l.bankUsd.id} ${l.usd.id} -5`,
      `${l.groceries.id} ${l.usd.id} 5`,
    ]);
  });

  it('keeps the asset of an edited entry when the assets arrive late', async () => {
    const l = ledger((f) => [
      entry(
        [
          [f.monoBlack, f.usd.id, '-5'],
          [f.groceries, f.usd.id, '5'],
        ],
        { kind: 'Spending', description: 'Кава' },
      ),
    ]);
    await startApp(l.state, `/entries/${l.state.entries[0]!.id}`);
    const arrive = lateAssets();
    $<HTMLButtonElement>('.scroll-area .btn-soft').click();
    await settle();
    await arrive();
    await fill('#entry-description', 'Кава з собою');
    await submitDialog();
    expect(saved(l.state)).toEqual([
      `${l.monoBlack.id} ${l.usd.id} -5`,
      `${l.groceries.id} ${l.usd.id} 5`,
    ]);
  });

  it('keeps the tags of postings when an entry is edited on the advanced form', async () => {
    const l = ledger((f) => {
      const e = entry(
        [
          [f.monoBlack, f.uah.id, '-10'],
          [f.groceries, f.uah.id, '10'],
        ],
        { kind: 'Spending', description: 'Кава' },
      );
      return [
        {
          ...e,
          postings: e.postings.map((p) => ({ ...p, tags: [{ key: 'trip', value: 'oslo' }] })),
        },
      ];
    });
    await startApp(l.state, `/entries/${l.state.entries[0]!.id}`);
    $<HTMLButtonElement>('.scroll-area .btn-soft').click();
    await settle();
    expect($('.cdk-dialog-container [role="tab"][aria-selected="true"]').textContent?.trim()).toBe(
      'Розширена',
    );
    await fill('#entry-description', 'Кава ще');
    await submitDialog();
    expect(l.state.entries[0]!.version).toBe(2);
    expect(l.state.entries[0]!.postings.map((p) => p.tags)).toEqual([
      [{ key: 'trip', value: 'oslo' }],
      [{ key: 'trip', value: 'oslo' }],
    ]);
  });

  it('keeps the seconds of the time when only the description is edited', async () => {
    const l = ledger((f) => [
      entry(
        [
          [f.monoBlack, f.uah.id, '-10'],
          [f.groceries, f.uah.id, '10'],
        ],
        { kind: 'Spending', description: 'Кава', datetime: '2026-11-26T10:00:37.250Z' },
      ),
    ]);
    await startApp(l.state, `/entries/${l.state.entries[0]!.id}`);
    $<HTMLButtonElement>('.scroll-area .btn-soft').click();
    await settle();
    await fill('#entry-description', 'Кава ще');
    await submitDialog();
    expect(l.state.entries[0]!.datetime).toBe('2026-11-26T10:00:37.250Z');
  });

  const withScale = (state: ReturnType<typeof ledger>['state'], ticker: string, scale: number) => {
    state.assets = state.assets.map((a) => (a.ticker === ticker ? { ...a, scale } : a));
  };

  it('refuses an amount finer than the asset and saves nothing', async () => {
    const l = ledger();
    withScale(l.state, 'UAH', 2);
    await open(l.state);
    await choose($('#entry-account'), 'Банки › Bank UAH');
    await choose($('#entry-category'), 'Їжа › Продукти');
    await fill('#entry-amount', '12,345');
    await submitDialog();
    expect(text(all('.cdk-dialog-container .field-error'))).toEqual([
      'Не більше 2 знаків після коми.',
    ]);
    expect(l.state.entries).toHaveLength(0);
    await fill('#entry-amount', '12,34');
    await submitDialog();
    expect(saved(l.state)[1]).toBe(`${l.groceries.id} ${l.uah.id} 12.34`);
  });

  it('checks the amount again when the asset changes', async () => {
    const l = ledger();
    withScale(l.state, 'UAH', 2);
    withScale(l.state, 'USD', 4);
    await open(l.state);
    await choose($('#entry-account'), 'Банки › Mono Black');
    all<HTMLButtonElement>('.cdk-dialog-container .segmented button')[1]!.click();
    await settle();
    await fill('#entry-amount', '1,2345');
    await submitDialog();
    expect(text(all('.cdk-dialog-container .field-error'))).toEqual(['Оберіть категорію.']);
    all<HTMLButtonElement>('.cdk-dialog-container .segmented button')[0]!.click();
    await settle();
    expect(text(all('.cdk-dialog-container .field-error'))).toEqual([
      'Не більше 2 знаків після коми.',
      'Оберіть категорію.',
    ]);
  });

  it('refuses a fee finer than the asset', async () => {
    const l = ledger();
    withScale(l.state, 'UAH', 2);
    await open(l.state);
    await pickTab('Переказ');
    await choose($('#entry-from'), 'Банки › Mono Black');
    await choose($('#entry-to'), 'Банки › Bank UAH');
    await fill('#entry-amount', '100');
    await choose($('#entry-fee-category'), 'Банк › Комісії');
    await fill('#entry-fee-amount', '0,255');
    await submitDialog();
    expect(text(all('.cdk-dialog-container .field-error'))).toEqual([
      'Не більше 2 знаків після коми.',
    ]);
    expect(l.state.entries).toHaveLength(0);
  });

  it('keeps an older amount finer than its asset editable', async () => {
    const l = ledger((f) => [
      entry(
        [
          [f.monoBlack, f.usd.id, '-0.123456789'],
          [f.bankUsd, f.usd.id, '0.123456789'],
        ],
        { kind: 'Other', description: 'Обмін' },
      ),
    ]);
    withScale(l.state, 'USD', 8);
    await startApp(l.state, `/entries/${l.state.entries[0]!.id}`);
    $<HTMLButtonElement>('.scroll-area .btn-soft').click();
    await settle();
    expect($('.cdk-dialog-container [role="tab"][aria-selected="true"]').textContent?.trim()).toBe(
      'Розширена',
    );
    await fill('#entry-description', 'Обмін, змінено');
    await fill('input[aria-label="Сума, рух 1"]', '-0,1234567891');
    await submitDialog();
    expect($('input[aria-label="Сума, рух 1"]').classList.contains('is-error')).toBe(true);
    expect(l.state.entries[0]!.version).toBe(1);
    await fill('input[aria-label="Сума, рух 1"]', '-0,123456789');
    expect($('input[aria-label="Сума, рух 1"]').classList.contains('is-error')).toBe(false);
    await submitDialog();
    expect(l.state.entries[0]!.version).toBe(2);
    expect(l.state.entries[0]!.postings.map((p) => p.amount)).toEqual([
      '-0.123456789',
      '0.123456789',
    ]);
  });

  it('refuses an exchange amount and fee finer than their assets', async () => {
    const l = ledger();
    withScale(l.state, 'UAH', 2);
    withScale(l.state, 'USD', 4);
    await open(l.state);
    await pickTab('Обмін');
    await choose($('#entry-from-account'), 'Банки › Bank UAH');
    await fill('#entry-from-amount', '100');
    await choose($('#entry-to-account'), 'Банки › Bank USD');
    await fill('#entry-to-amount', '1,23456');
    await choose($('#entry-fee-category'), 'Банк › Комісії');
    await fill('#entry-fee-amount', '0,255');
    await submitDialog();
    expect(text(all('.cdk-dialog-container .field-error'))).toEqual([
      'Не більше 4 знаків після коми.',
      'Не більше 2 знаків після коми.',
    ]);
    expect(l.state.entries).toHaveLength(0);
    await fill('#entry-to-amount', '1,2345');
    await fill('#entry-fee-amount', '0,25');
    await submitDialog();
    expect(l.state.entries[0]!.kind).toBe('Exchange');
  });

  it('refuses an advanced line finer than its asset', async () => {
    const l = ledger();
    withScale(l.state, 'UAH', 2);
    await open(l.state);
    await pickTab('Розширена');
    await choose($('select[aria-label="Рахунок, рух 1"]'), 'Банки › Bank UAH');
    await fill('input[aria-label="Сума, рух 1"]', '-0,001');
    await choose($('select[aria-label="Рахунок, рух 2"]'), 'Їжа › Продукти');
    await fill('input[aria-label="Сума, рух 2"]', '0,001');
    await submitDialog();
    expect($('input[aria-label="Сума, рух 1"]').classList.contains('is-error')).toBe(true);
    expect($('input[aria-label="Сума, рух 2"]').classList.contains('is-error')).toBe(true);
    expect(l.state.entries).toHaveLength(0);
    await fill('input[aria-label="Сума, рух 1"]', '-0,01');
    await fill('input[aria-label="Сума, рух 2"]', '0,01');
    await submitDialog();
    expect(l.state.entries).toHaveLength(1);
  });

  it('checks the untouched amounts against the version the conflict reload brought', async () => {
    const l = ledger((f) => [
      entry(
        [
          [f.monoBlack, f.uah.id, '-10'],
          [f.groceries, f.uah.id, '10'],
        ],
        { kind: 'Spending', description: 'Кава' },
      ),
    ]);
    withScale(l.state, 'UAH', 2);
    const e = l.state.entries[0]!;
    await startApp(l.state, `/entries/${e.id}`);
    $<HTMLButtonElement>('.scroll-area .btn-soft').click();
    await settle();
    await fill('#entry-description', 'Мій опис');
    // Someone saved an amount finer than the asset first.
    l.state.entries = [
      {
        ...e,
        version: 3,
        postings: e.postings.map((p) => ({
          ...p,
          amount: p.amount.startsWith('-') ? '-10.123' : '10.123',
        })),
      },
    ];
    await submitDialog();
    expect($('.cdk-dialog-container .form-note').textContent).toBe('Версія 3');
    expect($<HTMLInputElement>('#entry-amount').value).toBe('10,123');
    expect(text(all('.cdk-dialog-container .field-error'))).toEqual([]);
    await submitDialog();
    expect(document.querySelector('.cdk-dialog-container')).toBeNull();
    expect(l.state.entries[0]!.version).toBe(4);
    expect(l.state.entries[0]!.postings.map((p) => p.amount)).toEqual(['-10.123', '10.123']);
  });
});
