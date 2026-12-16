import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { type FakeState, asset, fakeState, johnAdmin, wallet } from '../../../testing/fake-api';
import { cleanUp, settle, startApp, type } from '../../../testing/test-app';
import { SessionStore } from '../../core/auth/session';
import { Toasts } from '../../ui/toast/toast';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.body.querySelector<T>(s)!;
const all = <T extends HTMLElement = HTMLElement>(s: string) =>
  Array.from(document.body.querySelectorAll<T>(s));
const url = () => TestBed.inject(Router).url;
const button = (text: string) =>
  all<HTMLButtonElement>('button, a').find((b) => b.textContent?.trim() === text)!;
const rows = () => all('.card.list .row').map((r) => r.querySelector('.row-title')?.textContent);

function signedIn(admin: boolean, overrides: Partial<FakeState> = {}): FakeState {
  const state = fakeState({ wallets: [wallet('10', 'Домашній')], ...overrides });
  state.session = {
    ...state.session!,
    user: admin ? johnAdmin : state.session!.user,
    walletId: wallet('10', '').id,
  };
  return state;
}

const uah = asset('UAH', 'Українська гривня', 'Fiat', { identifiers: { iso4217: 'UAH' } });
const matic = asset('MATIC', 'Polygon', 'Crypto', { isActive: false });

async function openUserMenu(): Promise<string[]> {
  $<HTMLButtonElement>('.avatar').click();
  await settle();
  return all('.menu .menu-item').map((i) => i.textContent?.trim() ?? '');
}

describe('administration access', () => {
  afterEach(cleanUp);

  it('offers «Адміністрування» in the user menu to an admin only', async () => {
    await startApp(signedIn(true), '/home');
    expect(await openUserMenu()).toContain('Адміністрування');
    expect($('.menu-user-login').textContent).toBe('john · адміністратор');
    cleanUp();
    TestBed.resetTestingModule();

    await startApp(signedIn(false), '/home');
    expect(await openUserMenu()).not.toContain('Адміністрування');
    expect($('.menu-user-login').textContent).toBe('john');
  });

  it('knows the role from the session', async () => {
    await startApp(signedIn(true), '/home');
    expect(TestBed.inject(SessionStore).isAdmin()).toBe(true);
  });

  it('sends a member who opens /admin/assets to the home page', async () => {
    await startApp(signedIn(false), '/admin/assets');
    expect(url()).toBe('/home');
  });

  it('sends a signed-out visitor to sign-in, not to the home page', async () => {
    const state = signedIn(true);
    state.session = null;
    await startApp(state, '/admin/assets');
    expect(url()).toBe('/sign-in?return=%2Fadmin%2Fassets');
  });

  it('works for an admin with no wallet, in its own layout without the wallet switcher', async () => {
    const state = fakeState({ session: null });
    state.session = { user: johnAdmin, walletId: null, expiresAt: '2026-11-23T18:00:00Z' };
    await startApp(state, '/admin/assets');
    expect(url()).toBe('/admin/assets');
    expect($('.sidenav').getAttribute('aria-label')).toBe('Адміністрування');
    expect(all('.sidenav .navlink').map((a) => a.textContent?.trim())).toEqual([
      'До гаманця',
      'Глобальні активи',
      'Ринкові ціни',
      'Іконки',
      'Користувачі',
      'Ціни з джерел',
    ]);
    expect(document.querySelector('.wallet-switch')).toBeNull();
    expect($('.nav-section-label').textContent).toBe('Адміністрування');
    expect($('.topbar-title h1').textContent).toBe('Глобальні активи');
  });
});

describe('global assets page', () => {
  afterEach(cleanUp);

  async function submitDialog(): Promise<void> {
    $<HTMLFormElement>('.cdk-dialog-container form').dispatchEvent(new Event('submit'));
    await settle();
  }

  it('lists every global asset with archived ones marked, and not own assets', async () => {
    const own = asset('FLAT', 'Квартира', 'RealEstate', { scope: 'Wallet' });
    await startApp(signedIn(true, { assets: [uah, matic, own] }), '/admin/assets');
    expect(rows()).toEqual(['Українська гривня', 'Polygon']);
    expect(all('.row')[1]!.textContent).toContain('Архівний');
    expect(all('.row')[0]!.textContent).toContain('iso4217=UAH');
  });

  it('archives and restores a global asset', async () => {
    const state = signedIn(true, { assets: [uah, matic] });
    await startApp(state, '/admin/assets');
    $<HTMLButtonElement>('button[aria-label="Архівувати UAH"]').click();
    await settle();
    expect(state.assets[0]!.isActive).toBe(false);
    expect(all('.row')[0]!.textContent).toContain('Архівний');
    $<HTMLButtonElement>('button[aria-label="Відновити UAH"]').click();
    await settle();
    expect(state.assets[0]!.isActive).toBe(true);
    expect(
      TestBed.inject(Toasts)
        .messages()
        .map((m) => m.title),
    ).toEqual(['Актив «Українська гривня» архівовано', 'Актив «Українська гривня» відновлено']);
  });

  it('creates a global asset and shows it', async () => {
    const state = signedIn(true, { assets: [] });
    await startApp(state, '/admin/assets');
    expect($('.empty h3').textContent).toBe('Глобальних активів ще немає');
    button('Додати глобальний актив').click();
    await settle();
    expect($('.cdk-dialog-container h2').textContent).toBe('Новий глобальний актив');
    expect($<HTMLSelectElement>('#asset-type').disabled).toBe(false);
    type($<HTMLInputElement>('#asset-ticker'), 'UAH');
    type($<HTMLInputElement>('#asset-name'), 'Гривня');
    type($<HTMLInputElement>('#asset-symbol'), '₴');
    type($<HTMLInputElement>('#asset-scale'), '2');
    $<HTMLButtonElement>('.pair-rows button.btn').click();
    await settle();
    type($<HTMLInputElement>('#identifier-key-0'), 'iso4217');
    type($<HTMLInputElement>('#identifier-value-0'), 'UAH');
    await submitDialog();
    expect(state.calls).toContain('POST /api/admin/assets');
    expect(state.assets[0]).toMatchObject({
      scope: 'Global',
      scale: 2,
      identifiers: { iso4217: 'UAH' },
    });
    expect(rows()).toEqual(['Гривня']);
  });

  it('shows a taken identifier on its own row and keeps the dialog open', async () => {
    const state = signedIn(true, { assets: [uah] });
    await startApp(state, '/admin/assets');
    button('Додати глобальний актив').click();
    await settle();
    type($<HTMLInputElement>('#asset-ticker'), 'UAH2');
    type($<HTMLInputElement>('#asset-name'), 'Ще гривня');
    $<HTMLButtonElement>('.pair-rows button.btn').click();
    await settle();
    type($<HTMLInputElement>('#identifier-key-0'), 'iso4217');
    type($<HTMLInputElement>('#identifier-value-0'), 'UAH');
    await submitDialog();
    expect($('.cdk-dialog-container')).toBeTruthy();
    expect(all('.cdk-dialog-container .field-error').map((e) => e.textContent)).toEqual([
      'Цей ідентифікатор уже має інший глобальний актив.',
    ]);
    expect($('#identifier-key-0').classList).toContain('is-error');
    expect($('#identifier-value-0').classList).toContain('is-error');
  });

  it('edits a global asset in the same dialog', async () => {
    const state = signedIn(true, { assets: [uah] });
    await startApp(state, '/admin/assets');
    $<HTMLButtonElement>('button[aria-label="Редагувати UAH"]').click();
    await settle();
    expect($('.cdk-dialog-container h2').textContent).toBe('Редагування активу');
    expect($<HTMLInputElement>('#identifier-key-0').value).toBe('iso4217');
    type($<HTMLInputElement>('#asset-name'), 'Гривня');
    await submitDialog();
    expect(state.calls).toContain(`PUT /api/admin/assets/${uah.id}`);
    expect(state.assets[0]!.type).toBe('Fiat');
    expect(rows()).toEqual(['Гривня']);
  });

  it('shows the type of an existing global asset read-only, with a note', async () => {
    await startApp(signedIn(true, { assets: [uah] }), '/admin/assets');
    $<HTMLButtonElement>('button[aria-label="Редагувати UAH"]').click();
    await settle();
    expect($<HTMLSelectElement>('#asset-type').disabled).toBe(true);
    expect($('.cdk-dialog-container .field-hint').textContent).toBe(
      'Тип глобального активу не змінюється після створення.',
    );
  });

  it('shows nothing found with a way to reset the filters', async () => {
    await startApp(signedIn(true, { assets: [uah] }), '/admin/assets?q=zzz');
    expect($('.empty h3').textContent).toBe('Нічого не знайдено');
    button('Скинути фільтри').click();
    await settle();
    expect(rows()).toEqual(['Українська гривня']);
  });
});
