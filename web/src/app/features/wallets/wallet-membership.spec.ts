import { Clipboard } from '@angular/cdk/clipboard';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import {
  type FakeState,
  asset,
  fakeState,
  wallet,
  walletAsset,
  walletAssets,
} from '../../../testing/fake-api';
import { cleanUp, settle, startApp, type } from '../../../testing/test-app';
import { Wallets } from '../../core/wallet/wallets';
import { Toasts } from '../../ui/toast/toast';

const $ = <T extends HTMLElement = HTMLElement>(s: string, root: ParentNode = document.body) =>
  root.querySelector<T>(s)!;
const all = <T extends HTMLElement = HTMLElement>(s: string, root: ParentNode = document.body) =>
  Array.from(root.querySelectorAll<T>(s));
const url = () => TestBed.inject(Router).url;
const toasts = () =>
  TestBed.inject(Toasts)
    .messages()
    .map((m) => [m.kind, m.title, m.text]);
const button = (label: string, root: ParentNode = document.body) =>
  all<HTMLButtonElement>('button', root).find((b) => b.textContent?.trim() === label)!;
const link = (label: string) =>
  all<HTMLAnchorElement>('a').find((a) => a.textContent?.trim() === label)!;
const codeInput = () => $<HTMLInputElement>('#join-code');
const codeError = () => $('#join-code-note').textContent?.trim();

/** A user in wallet 10 (as `role`) who can also be invited to wallet 50. */
function inWallet(role: 'Owner' | 'Member', overrides: Partial<FakeState> = {}): FakeState {
  const state = fakeState({
    wallets: [wallet('10', 'Домашній', role)],
    invites: [{ code: 'K7MPQ2RTX9AB', wallet: wallet('50', 'Спільний') }],
    ...overrides,
  });
  if (state.session) state.session = { ...state.session, walletId: wallet('10', '').id };
  return state;
}

const submitJoin = async () => {
  $<HTMLFormElement>('form').dispatchEvent(new Event('submit'));
  await settle();
};

describe('inviting', () => {
  afterEach(cleanUp);

  it('shows the sharing card to a member and opens the invitation with the code in groups', async () => {
    const state = inWallet('Member');
    await startApp(state, '/settings');
    expect($('.share-row').textContent).toContain('Вона бачитиме й змінюватиме в ньому все');
    button('Запросити').click();
    await settle();
    const dialog = $('.cdk-dialog-container');
    expect($('.invite-code', dialog).textContent?.trim()).toBe('K7MP-Q2RT-X9AB');
    expect($('.invite-until', dialog).textContent).toMatch(
      /^\s*Діє до .+, \d\d:\d\d і спрацює один раз\.\s*$/,
    );
    expect(state.calls).toContain('POST /api/wallets/current/invites');
  });

  it('copies the link and the code, and says so', async () => {
    await startApp(inWallet('Owner'), '/settings');
    button('Запросити').click();
    await settle();
    const copy = vi.spyOn(TestBed.inject(Clipboard), 'copy').mockReturnValue(true);
    button('Скопіювати посилання').click();
    button('Скопіювати код').click();
    expect(copy).toHaveBeenNthCalledWith(1, `${location.origin}/join#K7MP-Q2RT-X9AB`);
    expect(copy).toHaveBeenNthCalledWith(2, 'K7MP-Q2RT-X9AB');
    expect(toasts().map((t) => t[1])).toEqual(['Посилання скопійовано', 'Код скопійовано']);
  });

  it('says when the browser refuses to copy', async () => {
    await startApp(inWallet('Owner'), '/settings');
    button('Запросити').click();
    await settle();
    vi.spyOn(TestBed.inject(Clipboard), 'copy').mockReturnValue(false);
    button('Скопіювати посилання').click();
    expect(toasts()).toEqual([
      ['err', 'Не вдалося скопіювати', 'Виділіть код у вікні й скопіюйте вручну'],
    ]);
  });

  it('shows a failed invitation as a toast and lets the user try again', async () => {
    const state = inWallet('Owner', { failing: ['POST /api/wallets/current/invites'] });
    await startApp(state, '/settings');
    button('Запросити').click();
    await settle();
    expect(document.querySelector('.cdk-dialog-container')).toBeNull();
    expect(toasts()[0]?.[0]).toBe('err');
    expect(button('Запросити').disabled).toBe(false);
  });

  it('disables the button while the invitation is being created', async () => {
    const state = inWallet('Owner');
    await startApp(state, '/settings');
    const invite = button('Запросити');
    invite.click();
    invite.click();
    await settle();
    expect(state.calls.filter((c) => c === 'POST /api/wallets/current/invites')).toHaveLength(1);
  });
});

describe('wallet name for members', () => {
  afterEach(cleanUp);

  it('is editable for the Owner', async () => {
    await startApp(inWallet('Owner'), '/settings');
    expect($<HTMLInputElement>('#settings-name').readOnly).toBe(false);
  });

  it('is read-only for a member, with the hint', async () => {
    await startApp(inWallet('Member'), '/settings');
    expect($<HTMLInputElement>('#settings-name').readOnly).toBe(true);
    expect($('.page form .field-hint').textContent).toBe('Назву змінює лише власник гаманця.');
  });

  it('after NotWalletOwner takes the current name and keeps the other edits', async () => {
    const state = inWallet('Member');
    await startApp(state, '/settings');
    // The Owner renamed the wallet after this member's page was loaded.
    state.wallets[0] = { ...state.wallets[0]!, name: 'Сімейний' };
    $<HTMLButtonElement>('#settings-zone').click();
    await settle();
    all<HTMLButtonElement>('.zone-opt')
      .find((o) => o.textContent?.trim().startsWith('Europe/Lisbon'))!
      .click();
    await settle();
    $<HTMLFormElement>('.page form').dispatchEvent(new Event('submit'));
    await settle();
    button('Змінити пояс').click();
    await settle();

    expect($<HTMLInputElement>('#settings-name').value).toBe('Сімейний');
    expect($('#settings-zone').textContent).toContain('Europe/Lisbon');
    expect($('.page form .form-error').textContent).toContain('Назву гаманця змінює лише власник.');
    expect($('.sidenav .wallet-switch-label').textContent).toContain('Сімейний');
    expect(state.zone).toBe('Europe/Kyiv');

    // The next save works: the name is now the wallet's own.
    $<HTMLFormElement>('.page form').dispatchEvent(new Event('submit'));
    await settle();
    button('Змінити пояс').click();
    await settle();
    expect(state.zone).toBe('Europe/Lisbon');
  });
});

describe('settings after a refused rename', () => {
  afterEach(cleanUp);

  const uah = asset('UAH', 'Українська гривня', 'Fiat', { symbol: '₴', scale: 2 });
  const usd = asset('USD', 'Долар США', 'Fiat');
  const asMember = (): FakeState =>
    inWallet('Member', {
      assets: [uah, usd],
      walletAssets: walletAssets(walletAsset(uah), walletAsset(usd)),
    });
  const pickLisbon = async () => {
    $<HTMLButtonElement>('#settings-zone').click();
    await settle();
    all<HTMLButtonElement>('.zone-opt')
      .find((o) => o.textContent?.trim().startsWith('Europe/Lisbon'))!
      .click();
    await settle();
  };
  const save = async () => {
    $<HTMLFormElement>('.page form').dispatchEvent(new Event('submit'));
    await settle();
    button('Змінити пояс').click();
    await settle();
  };

  it('takes what the Owner changed meanwhile and keeps only the real edit', async () => {
    const state = asMember();
    await startApp(state, '/settings');
    state.wallets[0] = { ...state.wallets[0]!, name: 'Сімейний' };
    state.displayAsset = usd.id;
    await pickLisbon();
    await save();
    expect($<HTMLInputElement>('#settings-name').value).toBe('Сімейний');
    expect($('#settings-zone').textContent).toContain('Europe/Lisbon');
    expect($<HTMLSelectElement>('#settings-reporting').value).toBe(usd.id);
  });

  it('does not blank the name when reading the wallet again fails', async () => {
    const state = asMember();
    await startApp(state, '/settings');
    state.wallets[0] = { ...state.wallets[0]!, name: 'Сімейний' };
    state.failing = ['GET /api/wallets', 'GET /api/wallets/current'];
    await pickLisbon();
    await save();
    expect($<HTMLInputElement>('#settings-name').value).toBe('Домашній');
    expect($('.sidenav .wallet-switch-label').textContent).toContain('Домашній');
    expect($('.page form .form-error').textContent).toContain('Назву гаманця змінює лише власник.');
  });

  it('forgets the refusal when the wallet changes', async () => {
    const state = inWallet('Member', {
      wallets: [wallet('10', 'Домашній', 'Member'), wallet('20', 'Другий')],
    });
    await startApp(state, '/settings');
    state.wallets[0] = { ...state.wallets[0]!, name: 'Сімейний' };
    await pickLisbon();
    await save();
    expect(document.querySelector('.page form .form-error')).not.toBeNull();
    await TestBed.inject(Wallets).enter(wallet('20', '').id);
    await settle();
    expect(document.querySelector('.page form .form-error')).toBeNull();
  });

  it('describes the read-only name by its hint', async () => {
    await startApp(asMember(), '/settings');
    const input = $<HTMLInputElement>('#settings-name');
    expect(input.getAttribute('aria-describedby')).toBe('settings-name-hint');
    expect($('#settings-name-hint').textContent).toBe('Назву змінює лише власник гаманця.');
  });
});

describe('joining by code', () => {
  afterEach(cleanUp);

  it('fills the code from the link and does not join by itself', async () => {
    const state = inWallet('Owner');
    await startApp(state, '/join#K7MP-Q2RT-X9AB');
    expect(codeInput().value).toBe('K7MP-Q2RT-X9AB');
    expect(document.title).toBe('Приєднатися до гаманця — WalletState');
    expect(state.calls).not.toContain('POST /api/wallets/join');
  });

  it('follows the fragment when it changes while the page is open', async () => {
    await startApp(inWallet('Owner'), '/join#K7MP-Q2RT-X9AB');
    await TestBed.inject(Router).navigateByUrl('/join#ABCD-EFGH-JKMN');
    await settle();
    expect(codeInput().value).toBe('ABCD-EFGH-JKMN');
  });

  it('joins with a typed lower-case code, enters the wallet and names it in a toast', async () => {
    const state = inWallet('Owner');
    await startApp(state, '/join');
    type(codeInput(), 'k7mpq2rtx9ab');
    await submitJoin();
    expect(url()).toBe('/home');
    const wallets = TestBed.inject(Wallets);
    expect(wallets.current()?.name).toBe('Спільний');
    expect(wallets.list()?.map((w) => w.name)).toEqual(['Домашній', 'Спільний']);
    expect(wallets.current()?.role).toBe('Member');
    expect(toasts()).toEqual([['ok', 'Ви приєдналися до гаманця «Спільний»', undefined]]);
    expect(localStorage.getItem('ws-last-wallet:1')).toBe('50');
  });

  it('asks for a code without a request', async () => {
    const state = inWallet('Owner');
    await startApp(state, '/join');
    await submitJoin();
    expect(codeError()).toBe('Вкажіть код запрошення.');
    expect(state.calls).not.toContain('POST /api/wallets/join');
  });

  it.each([
    ['too short', 'abc'],
    ['too long', 'K7MP-Q2RT-X9AB-K'],
    ['with a forbidden symbol', 'K7MP-Q2RT-X9AO'],
  ])('shows a code that is %s as what a code looks like', async (_name, code) => {
    await startApp(inWallet('Owner'), '/join');
    type(codeInput(), code);
    await submitJoin();
    expect(codeError()).toBe('Код складається з 12 літер і цифр, наприклад K7MP-Q2RT-X9AB.');
    expect(codeInput().getAttribute('aria-invalid')).toBe('true');
    expect(url()).toBe('/join');
  });

  it('keeps one button when the screen offers to open the wallet', async () => {
    const state = inWallet('Owner', {
      invites: [{ code: 'K7MPQ2RTX9AB', wallet: wallet('10', 'Домашній') }],
    });
    await startApp(state, '/join#K7MP-Q2RT-X9AB');
    const primary = $('.auth-actions .btn-primary');
    expect(codeInput().readOnly).toBe(false);
    await submitJoin();
    expect($('.auth-actions .btn-primary')).toBe(primary);
    expect(primary.textContent?.trim()).toBe('Відкрити гаманець');
    expect(primary.getAttribute('type')).toBe('button');
  });

  it('ends on Головна in the joined wallet when reading the list again fails', async () => {
    const state = inWallet('Owner');
    await startApp(state, '/join#K7MP-Q2RT-X9AB');
    state.failing = ['GET /api/wallets'];
    await submitJoin();
    expect(url()).toBe('/home');
    const wallets = TestBed.inject(Wallets);
    expect(wallets.current()).toEqual(wallet('50', 'Спільний', 'Member'));
    expect(state.calls).not.toContain('POST /api/wallets');
  });

  it('keeps the code on sign-out', async () => {
    await startApp(inWallet('Owner'), '/join#K7MP-Q2RT-X9AB');
    link('Вийти').click();
    await settle();
    expect(url()).toBe('/sign-in?return=%2Fjoin%23K7MP-Q2RT-X9AB');
  });

  it('signs out of the first-wallet screen without a return target', async () => {
    await startApp(fakeState(), '/welcome');
    link('Вийти').click();
    await settle();
    expect(url()).toBe('/sign-in');
  });

  it('says a code is unknown or used', async () => {
    await startApp(inWallet('Owner'), '/join');
    type(codeInput(), 'AAAA-BBBB-CCCC');
    await submitJoin();
    expect(codeError()).toBe('Такого коду немає або ним уже скористалися.');
    expect(url()).toBe('/join');
  });

  it('says a code has expired and stays on the screen', async () => {
    const state = inWallet('Owner');
    state.invites![0]!.expired = true;
    await startApp(state, '/join#K7MP-Q2RT-X9AB');
    await submitJoin();
    expect(codeError()).toBe('Термін дії коду минув. Попросіть нове запрошення.');
    expect($('#join-code-note').getAttribute('role')).toBe('alert');
    expect(url()).toBe('/join#K7MP-Q2RT-X9AB');
  });

  it('shows any other failure above the actions, and the same code can be sent again', async () => {
    const state = inWallet('Owner', { failing: ['POST /api/wallets/join'] });
    await startApp(state, '/join#K7MP-Q2RT-X9AB');
    await submitJoin();
    expect($('.form-error').textContent?.trim()).toBeTruthy();
    expect(document.querySelector('#join-code-note')).toBeNull();
    state.failing = [];
    await submitJoin();
    expect(url()).toBe('/home');
  });

  it('offers to open the wallet to a member, and editing the code returns to the normal state', async () => {
    const state = inWallet('Owner', {
      invites: [{ code: 'K7MPQ2RTX9AB', wallet: wallet('10', 'Домашній') }],
    });
    await startApp(state, '/join#K7MP-Q2RT-X9AB');
    await submitJoin();
    expect($('#join-code-note').textContent?.trim()).toBe('Ви вже учасник цього гаманця.');
    expect(button('Відкрити гаманець')).toBeTruthy();
    expect(button('Приєднатися', $('form'))).toBeUndefined();

    type(codeInput(), 'K7MP-Q2RT-X9AC');
    await settle();
    expect(document.querySelector('#join-code-note')).toBeNull();
    expect(button('Приєднатися')).toBeTruthy();
  });

  it('opens the wallet of the own link', async () => {
    const state = inWallet('Owner', {
      wallets: [wallet('10', 'Домашній'), wallet('20', 'Другий')],
      invites: [{ code: 'K7MPQ2RTX9AB', wallet: wallet('20', 'Другий') }],
    });
    await startApp(state, '/join#K7MP-Q2RT-X9AB');
    await submitJoin();
    button('Відкрити гаманець').click();
    await settle();
    expect(state.calls).toContain('POST /api/wallets/20/enter');
    expect(url()).toBe('/home');
    expect(TestBed.inject(Wallets).current()?.name).toBe('Другий');
    expect(state.invites).toHaveLength(1);
  });

  it('cancels to Головна, and a user without wallets on to the first-wallet screen', async () => {
    await startApp(inWallet('Owner'), '/join');
    button('Скасувати').click();
    await settle();
    expect(url()).toBe('/home');
    cleanUp();
    TestBed.resetTestingModule();

    await startApp(fakeState(), '/join');
    button('Скасувати').click();
    await settle();
    expect(url()).toBe('/welcome');
  });

  it('is offered in the switcher and on the first-wallet screen', async () => {
    await startApp(inWallet('Owner'), '/home');
    $<HTMLButtonElement>('.sidenav .wallet-switch').click();
    await settle();
    all<HTMLButtonElement>('.menu .menu-item')
      .find((b) => b.textContent?.includes('Приєднатися за кодом'))!
      .click();
    await settle();
    expect(url()).toBe('/join');
    cleanUp();
    TestBed.resetTestingModule();

    await startApp(fakeState(), '/welcome');
    link('Приєднатися за кодом').click();
    await settle();
    expect(url()).toBe('/join');
  });

  it('joins as the first wallet of a user without wallets', async () => {
    const state = fakeState({
      invites: [{ code: 'K7MPQ2RTX9AB', wallet: wallet('50', 'Спільний') }],
    });
    await startApp(state, '/welcome');
    link('Приєднатися за кодом').click();
    await settle();
    type(codeInput(), 'K7MP-Q2RT-X9AB');
    await submitJoin();
    expect(url()).toBe('/home');
    expect(state.calls).not.toContain('POST /api/wallets');
  });
});

describe('return after sign-in and registration', () => {
  afterEach(cleanUp);

  it('keeps the join link through sign-in', async () => {
    const state = inWallet('Owner', { session: null });
    await startApp(state, '/join#K7MP-Q2RT-X9AB');
    expect(url()).toBe('/sign-in?return=%2Fjoin%23K7MP-Q2RT-X9AB');
    type($<HTMLInputElement>('#username'), 'john');
    type($<HTMLInputElement>('#password'), 'right password');
    $<HTMLFormElement>('form').dispatchEvent(new Event('submit'));
    await settle();
    expect(url()).toBe('/join#K7MP-Q2RT-X9AB');
    expect(codeInput().value).toBe('K7MP-Q2RT-X9AB');
  });

  it('carries the return target between sign-in and registration', async () => {
    await startApp(fakeState({ session: null }), '/join#K7MP-Q2RT-X9AB');
    const toRegister = $<HTMLAnchorElement>('.auth-foot a');
    expect(toRegister.getAttribute('href')).toBe('/register?return=%2Fjoin%23K7MP-Q2RT-X9AB');
    toRegister.click();
    await settle();
    expect(url()).toBe('/register?return=%2Fjoin%23K7MP-Q2RT-X9AB');
    expect($<HTMLAnchorElement>('.auth-foot a').getAttribute('href')).toBe(
      '/sign-in?return=%2Fjoin%23K7MP-Q2RT-X9AB',
    );
  });

  it('plain sign-in and registration links have no return parameter', async () => {
    await startApp(fakeState({ session: null }), '/sign-in');
    expect($<HTMLAnchorElement>('.auth-foot a').getAttribute('href')).toBe('/register');
  });

  it('takes a newly registered visitor back to the join screen, not the first-wallet screen', async () => {
    await startApp(fakeState({ session: null }), '/register?return=%2Fjoin%23K7MP-Q2RT-X9AB');
    type($<HTMLInputElement>('#username'), 'newbie');
    type($<HTMLInputElement>('#display-name'), 'Нова Людина');
    type($<HTMLInputElement>('#password'), '12345678');
    type($<HTMLInputElement>('#repeat-password'), '12345678');
    $<HTMLFormElement>('form').dispatchEvent(new Event('submit'));
    await settle();
    expect(url()).toBe('/join#K7MP-Q2RT-X9AB');
    expect(codeInput().value).toBe('K7MP-Q2RT-X9AB');
  });

  it('ignores a return target outside the app after registration', async () => {
    await startApp(fakeState({ session: null }), '/register?return=%2F%2Fevil.example');
    type($<HTMLInputElement>('#username'), 'newbie');
    type($<HTMLInputElement>('#display-name'), 'Нова Людина');
    type($<HTMLInputElement>('#password'), '12345678');
    type($<HTMLInputElement>('#repeat-password'), '12345678');
    $<HTMLFormElement>('form').dispatchEvent(new Event('submit'));
    await settle();
    expect(url()).toBe('/welcome');
  });
});
