import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import type { RouterTestingHarness } from '@angular/router/testing';

import { type FakeState, fakeState, wallet } from '../../testing/fake-api';
import { cleanUp, settle, startApp } from '../../testing/test-app';
import { Theme } from '../core/theme/theme';
import { Wallets } from '../core/wallet/wallets';

describe('shell', () => {
  let state: FakeState;
  let harness: RouterTestingHarness;
  let root: HTMLElement;

  beforeEach(async () => {
    document.documentElement.removeAttribute('data-theme');
    state = fakeState({ wallets: [wallet('10', 'Домашній'), wallet('20', 'ФОП', 'Member')] });
    state.session = { ...state.session!, walletId: wallet('10', '').id };
    harness = await startApp(state, '/home');
    root = document.body;
  });

  afterEach(cleanUp);

  it('lists the nine destinations in the sidebar in order, and offers «Нова операція»', () => {
    const side = Array.from(root.querySelectorAll('.sidenav .navlink'), (a) => [
      a.getAttribute('href'),
      a.textContent?.trim(),
    ]);
    expect(side).toEqual([
      ['/home', 'Головна'],
      ['/entries', 'Операції'],
      ['/accounts', 'Рахунки'],
      ['/categories', 'Категорії'],
      ['/subjects', "Об'єкти"],
      ['/assets', 'Активи'],
      ['/analytics', 'Аналітика'],
      ['/imports', 'Імпорт'],
      ['/settings', 'Налаштування'],
    ]);
    expect(root.querySelector('.topbar .new-entry')?.textContent).toContain('Нова операція');
    expect(root.querySelector('.fab')?.textContent).toContain('Нова операція');
  });

  it('puts only Головна, Операції, Рахунки and Аналітика in the phone bar', () => {
    const phone = Array.from(root.querySelectorAll('.bottombar .navlink'), (a) =>
      a.getAttribute('href'),
    );
    expect(phone).toEqual(['/home', '/entries', '/accounts', '/analytics']);
  });

  it('opens the entry dialog from «Нова операція» in the top bar and on the phone', async () => {
    root.querySelector<HTMLButtonElement>('.topbar .new-entry')!.click();
    await settle();
    expect(document.querySelector('.cdk-dialog-container h2')?.textContent).toBe('Нова операція');
    document.querySelector<HTMLButtonElement>('.cdk-dialog-container .icon-btn')!.click();
    await settle();
    expect(document.querySelector('.cdk-dialog-container')).toBeNull();
    root.querySelector<HTMLButtonElement>('.fab')!.click();
    await settle();
    expect(document.querySelector('.cdk-dialog-container h2')?.textContent).toBe('Нова операція');
  });

  it('marks the active destination and shows its title', async () => {
    await harness.navigateByUrl('/accounts');
    await settle();
    expect(root.querySelector('.sidenav .navlink.active')?.getAttribute('aria-current')).toBe(
      'page',
    );
    expect(root.querySelector('.topbar-title h1')?.textContent).toBe('Рахунки');
    expect(document.title).toBe('Рахунки — WalletState');
  });

  it('shows the user in the menu, keeps Settings there on wide screens, and the server version', async () => {
    expect(root.querySelector('.avatar')?.textContent?.trim()).toBe('J');
    root.querySelector<HTMLButtonElement>('.avatar')!.click();
    await settle();
    const menu = document.querySelector('.menu')!;
    expect(menu.querySelector('.menu-user-name')?.textContent).toBe('John');
    expect(menu.querySelector('.menu-user-login')?.textContent).toBe('john');
    expect(menu.querySelector('a[href="/settings"]')).toBeTruthy();
    expect(menu.querySelector('a[href="/categories"]')).toBeNull();
    expect(menu.textContent).toContain('1.2.3');
  });

  it('gives the desktop Settings item an icon and wraps the version in a value that keeps its case', async () => {
    root.querySelector<HTMLButtonElement>('.avatar')!.click();
    await settle();
    const settings = document.querySelector('.menu a[href="/settings"]')!;
    expect(settings.querySelector('ws-icon svg')).toBeTruthy();
    expect(settings.querySelector('span')?.textContent).toBe('Налаштування');
    expect(document.querySelector('.menu .menu-label .menu-value')?.textContent).toBe('1.2.3');
    expect(document.querySelector('.menu .menu-label:has(.menu-value)')?.textContent?.trim()).toBe(
      'Версія 1.2.3',
    );
  });

  it('follows the system theme until a choice, which persists across reloads', async () => {
    expect(TestBed.inject(Theme).choice()).toBe('system');
    root.querySelector<HTMLButtonElement>('.avatar')!.click();
    await settle();
    Array.from(document.querySelectorAll<HTMLButtonElement>('.segmented button'))
      .find((b) => b.textContent?.trim() === 'Темна')!
      .click();
    await settle();
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem('ws-theme')).toBe('dark');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    expect(TestBed.inject(Theme).choice()).toBe('dark');
  });

  it('lists the wallets and switches to another one', async () => {
    root.querySelector<HTMLButtonElement>('.sidenav .wallet-switch')!.click();
    await settle();
    const items = Array.from(document.querySelectorAll<HTMLButtonElement>('.menu .wallet-item'));
    expect(items.map((i) => i.textContent?.trim())).toEqual(['ДО Домашній', 'ФО ФОП']);
    expect(document.querySelector('.menu')?.textContent).toContain('Приєднатися за кодом');
    items[1]!.click();
    await settle();
    expect(TestBed.inject(Wallets).current()?.name).toBe('ФОП');
    expect(root.querySelector('.sidenav .wallet-switch-label')?.textContent).toContain('ФОП');
    expect(state.calls).toContain('POST /api/wallets/20/enter');
    expect(localStorage.getItem('ws-last-wallet:1')).toBe('20');
  });

  it('shows a not-found page with a way back to Головна for unknown routes', async () => {
    await harness.navigateByUrl('/no-such-page');
    await settle();
    expect(root.querySelector('.empty h3')?.textContent).toBe('Сторінку не знайдено');
    expect(root.querySelector('.empty a')?.getAttribute('href')).toBe('/home');
  });

  it('signs out from the user menu', async () => {
    root.querySelector<HTMLButtonElement>('.avatar')!.click();
    await settle();
    Array.from(document.querySelectorAll<HTMLButtonElement>('.menu .menu-item'))
      .find((b) => b.textContent?.includes('Вийти'))!
      .click();
    await settle();
    expect(TestBed.inject(Router).url).toBe('/sign-in');
    await harness.navigateByUrl('/accounts');
    await settle();
    expect(TestBed.inject(Router).url).toBe('/sign-in?return=%2Faccounts');
  });
});

describe('shell on a phone', () => {
  afterEach(cleanUp);

  it("lists Профіль, Категорії, Об'єкти, Активи, Імпорт and Налаштування in the user menu", async () => {
    const state = fakeState({ wallets: [wallet('10', 'Домашній')] });
    state.session = { ...state.session!, walletId: wallet('10', '').id };
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('max-width'),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    await startApp(state, '/home');
    document.body.querySelector<HTMLButtonElement>('.avatar')!.click();
    await settle();
    const items = Array.from(document.querySelectorAll('.menu a.menu-item'), (a) => [
      a.getAttribute('href'),
      a.textContent?.trim(),
    ]);
    expect(items).toEqual([
      ['/profile', 'Профіль'],
      ['/categories', 'Категорії'],
      ['/subjects', "Об'єкти"],
      ['/assets', 'Активи'],
      ['/imports', 'Імпорт'],
      ['/settings', 'Налаштування'],
    ]);
  });
});
