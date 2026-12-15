import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import {
  type FakeState,
  account,
  accounts,
  asset,
  fakeState,
  folder,
  folders,
  systemAccounts,
  wallet,
  walletAsset,
  walletAssets,
} from '../../../testing/fake-api';
import { cleanUp, settle, startApp, type } from '../../../testing/test-app';
import { Toasts } from '../../ui/toast/toast';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.body.querySelector<T>(s)!;
const all = <T extends HTMLElement = HTMLElement>(s: string, root: ParentNode = document.body) =>
  Array.from(root.querySelectorAll<T>(s));
const text = (els: HTMLElement[]) => els.map((e) => e.textContent?.trim());
const names = () => text(all('.scroll-area .tree-item .tree-label'));
const button = (label: string) =>
  all<HTMLButtonElement>('button').find((b) => b.textContent?.trim() === label)!;
const toasts = () =>
  TestBed.inject(Toasts)
    .messages()
    .map((m) => [m.title, m.text]);
const dialog = () => $('.cdk-dialog-container');

const uah = asset('UAH', 'Гривня');
const usd = asset('USD', 'Долар США');
const eur = asset('EUR', 'Євро');

const banks = folder('Банки');
const mono = folder('Monobank', banks);
const archive = folder('Архів');

const black = account('Mono Black', 'Asset', {
  folder: mono.id,
  supportedAssets: [uah.id, usd.id],
});
const white = account('Mono White', 'Asset', { folder: mono.id, supportedAssets: [uah.id] });
const privat = account('Privat', 'Asset', { folder: banks.id, isActive: false });
const credit = account('Кредитка Mono', 'Liability', { supportedAssets: [uah.id] });

const crypto = folder('Крипта', null, { kind: 'Assets' });
const btc = asset('BTC', 'Біткоїн', 'Crypto');
const gbp = asset('GBP', 'Фунт стерлінгів');

const food = folder('Їжа', null, { kind: 'Expense' });
const groceries = account('Продукти', 'Expense', { folder: food.id });

function member(overrides: Partial<FakeState> = {}): FakeState {
  const state = fakeState({
    wallets: [wallet('10', 'Домашній')],
    assets: [uah, usd, eur, btc, gbp],
    walletAssets: walletAssets(
      walletAsset(uah),
      walletAsset(usd, { displayName: 'Долар' }),
      walletAsset(eur),
      walletAsset(btc, { folder: crypto.id }),
      walletAsset(gbp, { isActive: false }),
    ),
    folders: folders(banks, mono, archive, food, crypto),
    accounts: [...accounts(black, white, privat, credit, groceries), ...systemAccounts()],
    ...overrides,
  });
  state.session = { ...state.session!, walletId: wallet('10', '').id };
  return state;
}

async function rowMenu(name: string, item: string, what = 'рахунком'): Promise<void> {
  $<HTMLButtonElement>(`button[aria-label="Дії з ${what} ${name}"]`).click();
  await settle();
  all<HTMLButtonElement>('.menu .menu-item')
    .find((b) => b.textContent?.trim() === item)!
    .click();
  await settle();
}

async function pause(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
  await settle();
}

async function fillName(name: string): Promise<void> {
  type($<HTMLInputElement>('#account-name'), name);
  await settle();
}

async function submit(): Promise<void> {
  dialog().querySelector('form')!.dispatchEvent(new Event('submit'));
  await settle();
}

describe('accounts tabs', () => {
  afterEach(cleanUp);

  it('shows no tabs on «Рахунки»', async () => {
    await startApp(member(), '/accounts');
    expect(all('.tabs')).toHaveLength(0);
    expect(names()).toContain('Банки');
    expect(names()).not.toContain('Продукти');
  });

  it('has the tab in the URL of «Категорії» and opens «Доходи» first', async () => {
    const harness = await startApp(member(), '/categories');
    expect(TestBed.inject(Router).url).toBe('/categories/income');
    expect(text(all('.tabs .tab'))).toEqual(['Доходи', 'Витрати']);
    expect(text(all('.tabs .tab.active'))).toEqual(['Доходи']);
    button('Витрати').click();
    await settle();
    expect(TestBed.inject(Router).url).toBe('/categories/expenses');
    expect(text(all('.tabs .tab.active'))).toEqual(['Витрати']);
    expect(names()).toEqual(['Їжа', 'Продукти']);
    await harness.navigateByUrl('/home');
    await harness.navigateByUrl('/categories/expenses');
    await settle();
    expect(text(all('.tabs .tab.active'))).toEqual(['Витрати']);
  });

  it('returns from a category to its tab, and from an account to «Рахунки»', async () => {
    await startApp(member(), `/accounts/${groceries.id}`);
    expect($('.topbar a.topbar-back').getAttribute('href')).toBe('/categories/expenses');
    expect($('.topbar .icon-btn').getAttribute('href')).toBe('/categories/expenses');
    expect(text(all('.sidenav .navlink.active'))).toEqual(['Категорії']);
    expect(all('.bottombar .navlink.active')).toHaveLength(0);
    TestBed.inject(Router).navigateByUrl(`/accounts/${black.id}`);
    await settle();
    expect($('.topbar a.topbar-back').getAttribute('href')).toBe('/accounts');
    expect(text(all('.sidenav .navlink.active'))).toEqual(['Рахунки']);
    expect(text(all('.bottombar .navlink.active'))).toEqual(['Рахунки']);
  });

  it('shows an empty state per tab', async () => {
    await startApp(member({ folders: [], accounts: systemAccounts() }), '/categories/expenses');
    expect($('.empty h3').textContent).toBe('Категорій витрат ще немає');
    expect(text(all('.empty button'))).toEqual(['Нова категорія', 'Нова папка']);
    expect(document.body.textContent).not.toContain('Системні рахунки');
  });

  it('shows accounts after the subfolders with their tickers and type pill', async () => {
    await startApp(member(), '/accounts');
    expect(names()).toEqual([
      'Банки',
      'Monobank',
      'Mono Black',
      'Mono White',
      'Архів',
      'Кредитка Mono',
    ]);
    const row = (name: string) =>
      all('.scroll-area .tree-item').find(
        (r) => r.querySelector('.tree-label')?.textContent === name,
      )!;
    expect(row('Mono Black').querySelector('.tree-tickers')?.textContent).toBe('UAH · USD');
    expect(text(all('.pill', row('Кредитка Mono')))).toEqual(["Зобов'язання"]);
    expect(row('Mono White').querySelector('.pill')).toBeNull();
    expect(all('.scroll-area .tree-action')).toHaveLength(6);
  });

  it('lists the system accounts without menus on the accounts tab', async () => {
    await startApp(member(), '/accounts');
    const card = all('.card').find((c) => c.textContent?.includes('Системні рахунки'))!;
    expect(text(all('.row-title', card))).toEqual([
      'Конвертація',
      'Початкові залишки',
      'Нерозібране',
    ]);
    expect(card.querySelector('button')).toBeNull();
  });

  it('hides retired accounts until the switch is on, then dims them and remembers the choice', async () => {
    await startApp(member(), '/accounts');
    expect(names()).not.toContain('Privat');
    const toggle = $<HTMLButtonElement>('button[role="switch"][aria-label="Показати архівні"]');
    toggle.click();
    await settle();
    expect(names()).toContain('Privat');
    const row = all('.scroll-area .tree-item').find(
      (r) => r.querySelector('.tree-label')?.textContent === 'Privat',
    )!;
    expect(row.classList).toContain('is-retired');
    expect(text(all('.pill', row))).toEqual(['В архіві']);
    expect(localStorage.getItem('walletstate.accounts.showArchived')).toBe('true');
  });

  it('hints at the archive switch when a tab has only retired accounts', async () => {
    await startApp(
      member({ accounts: [...accounts(privat), ...systemAccounts()], folders: [] }),
      '/accounts',
    );
    expect(names()).toEqual([]);
    expect($('.empty-state, ws-empty').textContent).toContain('Тут усе в архіві');
    expect($('.empty-state, ws-empty').textContent).toContain('Показати архівні');
  });

  it('starts with retired accounts shown when that was chosen before', async () => {
    await startApp(member(), '/accounts', { 'walletstate.accounts.showArchived': 'true' });
    expect(names()).toContain('Privat');
  });

  it('archives an account from its menu without asking, then restores it', async () => {
    const state = member();
    await startApp(state, '/accounts');
    await rowMenu('Mono White', 'Архівувати');
    expect(names()).not.toContain('Mono White');
    expect(toasts()).toEqual([['Архівовано', '«Mono White»']]);
    expect(state.accounts.find((a) => a.id === white.id)?.isActive).toBe(false);

    $<HTMLButtonElement>('button[role="switch"]').click();
    await settle();
    await rowMenu('Mono White', 'Відновити');
    expect(toasts()[1]).toEqual(['Відновлено з архіву', '«Mono White»']);
    expect(state.accounts.find((a) => a.id === white.id)?.isActive).toBe(true);
  });

  it('offers the account menu actions', async () => {
    await startApp(member(), '/accounts');
    $<HTMLButtonElement>('button[aria-label="Дії з рахунком Mono White"]').click();
    await settle();
    expect(text(all('.menu .menu-item'))).toEqual(['Редагувати', 'Перемістити…', 'Архівувати']);
  });

  it('calls categories categories on the expense tab', async () => {
    await startApp(member(), '/categories/expenses');
    $<HTMLButtonElement>('button[aria-label="Дії з папкою Їжа"]').click();
    await settle();
    expect(text(all('.menu .menu-item'))[0]).toBe('Нова категорія тут');
    expect(button('Нова категорія')).toBeDefined();
  });
});

describe('account dialog', () => {
  afterEach(cleanUp);

  it('creates an account in a folder with ordered assets and shows it with its tickers', async () => {
    const state = member();
    await startApp(state, '/accounts');
    $<HTMLButtonElement>('button[aria-label="Дії з папкою Архів"]').click();
    await settle();
    all<HTMLButtonElement>('.menu .menu-item')
      .find((b) => b.textContent?.trim() === 'Новий рахунок тут')!
      .click();
    await settle();
    expect(dialog().querySelector('h2')?.textContent).toBe('Новий рахунок');
    expect(dialog().textContent).toContain('У папці «Архів»');
    expect($<HTMLSelectElement>('#account-folder').value).toBe(archive.id);
    expect(text(all('.segmented button', dialog()))).toEqual(['Актив', "Зобов'язання"]);

    await fillName('Нова картка');
    for (const [query, ticker] of [
      ['usd', 'USD'],
      ['uah', 'UAH'],
    ] as const) {
      type($<HTMLInputElement>('#account-assets'), query);
      await settle();
      all<HTMLButtonElement>('[role="option"]')
        .find((o) => o.textContent?.includes(ticker))!
        .click();
      await settle();
    }
    expect(text(all('.tag', dialog()).map((t) => t.querySelector('b')!))).toEqual(['1', '2']);
    await submit();

    expect(document.querySelector('.cdk-dialog-container')).toBeNull();
    expect(toasts()).toEqual([['Рахунок створено', '«Нова картка»']]);
    const created = state.accounts.find((a) => a.name === 'Нова картка')!;
    expect(created.type).toBe('Asset');
    expect(created.folder).toBe(archive.id);
    expect(created.supportedAssets).toEqual([usd.id, uah.id]);
    expect(names()).toContain('Нова картка');
    const row = all('.scroll-area .tree-item').find(
      (r) => r.querySelector('.tree-label')?.textContent === 'Нова картка',
    )!;
    expect(row.querySelector('.tree-tickers')?.textContent).toBe('USD · UAH');
  });

  it('offers only the enabled wallet assets, grouped by folder and by their wallet names', async () => {
    await startApp(member(), '/accounts');
    button('Новий рахунок').click();
    await settle();
    $<HTMLInputElement>('#account-assets').focus();
    await settle();
    const menu = $('[role="listbox"]');
    expect(text(all('.menu-label', menu))).toEqual(['Крипта', 'Верхній рівень']);
    expect(text(all('[role="option"]', menu))).toEqual([
      'BTCБіткоїн',
      'UAHГривня',
      'USDДолар',
      'EURЄвро',
    ]);
    expect(text(all('a.menu-item', menu))).toEqual(['Немає потрібного? Активи гаманця']);
    expect(all<HTMLAnchorElement>('a.menu-item', menu)[0]!.getAttribute('href')).toBe('/assets');
    type($<HTMLInputElement>('#account-assets'), 'долар');
    await settle();
    expect(text(all('button[role="option"]', menu))).toEqual(['USDДолар']);
    type($<HTMLInputElement>('#account-assets'), 'gbp');
    await settle();
    expect(text(all('button[role="option"]', menu))).toEqual([]);
    expect(menu.textContent).toContain('У гаманці немає відповідних активів');
  });

  it('does not offer an enabled wallet asset whose catalogue asset is retired', async () => {
    const retired = asset('PLN', 'Злотий', 'Fiat', { isActive: false });
    const state = member({
      assets: [uah, usd, eur, btc, gbp, retired],
      walletAssets: walletAssets(walletAsset(uah), walletAsset(retired)),
    });
    await startApp(state, '/accounts');
    button('Новий рахунок').click();
    await settle();
    $<HTMLInputElement>('#account-assets').focus();
    await settle();
    expect(text(all('button[role="option"]', $('[role="listbox"]')))).toEqual(['UAHГривня']);
  });

  it('shows the chips of an account by the wallet names of its assets', async () => {
    const state = member();
    await startApp(state, '/accounts');
    await rowMenu('Mono Black', 'Редагувати');
    await pause(100);
    expect(text(all('.tag', dialog()).map((t) => t))[1]).toContain('Долар');
  });

  it('reorders and removes the chosen assets', async () => {
    const state = member();
    await startApp(state, '/accounts');
    await rowMenu('Mono Black', 'Редагувати');
    await pause(100);
    expect(text(all('.tag', dialog()).map((t) => t.querySelector('b')!))).toEqual(['1', '2']);
    $<HTMLButtonElement>('button[aria-label="Пересунути UAH пізніше"]').click();
    await settle();
    await submit();
    expect(state.accounts.find((a) => a.id === black.id)?.supportedAssets).toEqual([
      usd.id,
      uah.id,
    ]);
  });

  it('chooses a type only when creating on the accounts tab, and creates a liability', async () => {
    const state = member();
    await startApp(state, '/accounts');
    button('Новий рахунок').click();
    await settle();
    dialog().querySelectorAll<HTMLButtonElement>('.segmented button')[1]!.click();
    await settle();
    await fillName('Позика');
    await submit();
    expect(state.accounts.find((a) => a.name === 'Позика')?.type).toBe('Liability');
  });

  it('has no type choice on the expense tab and creates an expense category', async () => {
    const state = member();
    await startApp(state, '/categories/expenses');
    button('Нова категорія').click();
    await settle();
    expect(dialog().querySelector('h2')?.textContent).toBe('Нова категорія');
    expect(dialog().querySelector('.segmented')).toBeNull();
    expect(text(all('#account-folder option', dialog()))).toEqual(['Верхній рівень', 'Їжа']);
    await fillName('Дім');
    await submit();
    expect(state.accounts.find((a) => a.name === 'Дім')?.type).toBe('Expense');
    expect(toasts()).toEqual([['Категорію створено', '«Дім»']]);
  });

  it('shows the type of an account being edited as text', async () => {
    await startApp(member(), '/accounts');
    await rowMenu('Кредитка Mono', 'Редагувати');
    expect(dialog().querySelector('h2')?.textContent).toBe('Редагувати рахунок');
    expect(dialog().querySelector('.segmented')).toBeNull();
    expect(dialog().textContent).toContain("Зобов'язання · тип не змінюється");
    expect($<HTMLInputElement>('#account-name').value).toBe('Кредитка Mono');
  });

  it('shows a taken name under the field and keeps the dialog open', async () => {
    await startApp(member(), '/accounts');
    button('Новий рахунок').click();
    await settle();
    await fillName('mono black');
    await submit();
    expect(dialog().querySelector('.field-error')?.textContent).toBe(
      'Рахунок з такою назвою вже є.',
    );
    expect(dialog().querySelector('#account-name')?.classList).toContain('is-error');
    expect(toasts()).toEqual([]);
  });

  it('says category, not account, when a category name is taken', async () => {
    await startApp(member(), '/categories/expenses');
    button('Нова категорія').click();
    await settle();
    await fillName('продукти');
    await submit();
    expect(dialog().querySelector('.field-error')?.textContent).toBe(
      'Категорія з такою назвою вже є.',
    );
  });

  it('shows an unavailable asset under the assets field', async () => {
    const state = member();
    await startApp(state, '/accounts');
    button('Новий рахунок').click();
    await settle();
    await fillName('Нова');
    type($<HTMLInputElement>('#account-assets'), 'eur');
    await settle();
    all<HTMLButtonElement>('[role="option"]')[0]!.click();
    await settle();
    state.assets = state.assets.map((a) => (a.id === eur.id ? { ...a, isActive: false } : a));
    await submit();
    const errors = text(all('.field-error', dialog()));
    expect(errors).toEqual([
      'Один із вибраних активів недоступний. Приберіть його й спробуйте ще раз.',
    ]);
    expect(dialog()).not.toBeNull();
  });

  it('closes with a toast and reloads when the folder is already gone', async () => {
    const state = member();
    await startApp(state, '/accounts');
    $<HTMLButtonElement>('button[aria-label="Дії з папкою Архів"]').click();
    await settle();
    all<HTMLButtonElement>('.menu .menu-item')
      .find((b) => b.textContent?.trim() === 'Новий рахунок тут')!
      .click();
    await settle();
    state.folders = state.folders.filter((f) => f.id !== archive.id);
    await fillName('Нова');
    await submit();
    expect(document.querySelector('.cdk-dialog-container')).toBeNull();
    expect(toasts()[0]![0]).toBe('Рахунки вже змінилися');
    expect(names()).not.toContain('Архів');
  });
});

describe('moving accounts and deleting folders', () => {
  afterEach(cleanUp);

  it('moves an account with the dialog to the top level, first', async () => {
    const state = member();
    await startApp(state, '/accounts');
    await rowMenu('Mono White', 'Перемістити…');
    expect(dialog().querySelector('h2')?.textContent).toBe('Перемістити рахунок');
    const radios = all<HTMLInputElement>('input[type="radio"]', dialog());
    expect(text(all('.tree-label', dialog()))).toEqual([
      'Верхній рівень',
      'Банки',
      'Monobank',
      'Архів',
    ]);
    radios[0]!.click();
    await settle();
    const position = $<HTMLSelectElement>('#move-position');
    expect(text(all('option', position))).toEqual(['Першим', 'Останнім']);
    position.value = 'first';
    position.dispatchEvent(new Event('input'));
    position.dispatchEvent(new Event('change'));
    await settle();
    button('Перемістити').click();
    await settle();
    expect(state.calls).toContain(`POST /api/accounts/${white.id}/move`);
    expect(names()).toEqual([
      'Банки',
      'Monobank',
      'Mono Black',
      'Архів',
      'Mono White',
      'Кредитка Mono',
    ]);
    expect(state.accounts.find((a) => a.id === white.id)).toMatchObject({ folder: null, idx: 0 });
  });

  it('puts the account back, says so and reloads both lists when the server refuses a move', async () => {
    const state = member();
    await startApp(state, '/accounts');
    const before = names();
    // someone else deleted the target folder, so the server refuses the move
    state.folders = state.folders.filter((f) => f.id !== archive.id);
    await rowMenu('Mono White', 'Перемістити…');
    all<HTMLInputElement>('input[type="radio"]', dialog())
      .find((r) => r.closest('label')?.textContent?.trim() === 'Архів')!
      .click();
    await settle();
    state.calls.length = 0;
    button('Перемістити').click();
    await settle();
    expect(state.calls).toContain(`POST /api/accounts/${white.id}/move`);
    expect(names()).toEqual(before.filter((n) => n !== 'Архів'));
    expect(names().indexOf('Mono White')).toBe(before.indexOf('Mono White'));
    expect(toasts()[0]![0]).toBe('Рахунки вже змінилися');
    expect(state.calls).toContain('GET /api/accounts');
    expect(state.calls).toContain('GET /api/folders');
  });

  it('explains that a folder with accounts cannot be deleted, counting retired ones', async () => {
    const state = member();
    await startApp(state, '/accounts');
    $<HTMLButtonElement>('button[aria-label="Дії з папкою Банки"]').click();
    await settle();
    all<HTMLButtonElement>('.menu .menu-item')
      .find((b) => b.textContent?.trim() === 'Видалити')!
      .click();
    await settle();
    expect(dialog().querySelector('h2')?.textContent).toBe('Папку «Банки» не можна видалити');
    expect(dialog().querySelector('.form-note')?.textContent).toContain('1 підпапка');
    expect(dialog().querySelector('.form-note')?.textContent).toContain('1 рахунок');
    expect(text(all('.row-title', dialog()))).toEqual(['Monobank', 'Privat']);
    expect(text(all('.row-sub', dialog()))[0]).toContain('2 рахунки');
    expect(text(all('.row-sub', dialog()))[1]).toContain('в архіві');
    expect(text(all('.modal-foot button', dialog()))).toEqual(['Зрозуміло']);
    expect(state.calls.some((c) => c.startsWith('DELETE'))).toBe(false);
  });
});
