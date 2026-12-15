import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { fakeState, wallet } from '../../../testing/fake-api';
import { cleanUp, settle, startApp, type } from '../../../testing/test-app';
import { SignInRedirect } from '../../core/auth/sign-in-redirect';
import { Wallets } from '../../core/wallet/wallets';
import { Toasts } from '../../ui/toast/toast';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.body.querySelector<T>(s)!;
const url = () => TestBed.inject(Router).url;

describe('first wallet and switching', () => {
  afterEach(cleanUp);

  it('sends a user without wallets to the first-wallet screen and creates one', async () => {
    await startApp(fakeState(), '/home');
    expect(url()).toBe('/welcome');
    type($<HTMLInputElement>('#wallet-name'), 'Домашній');
    $<HTMLFormElement>('form').dispatchEvent(new Event('submit'));
    await settle();
    expect(url()).toBe('/home');
    expect($('.sidenav .wallet-switch-label').textContent).toContain('Домашній');
  });

  it('enters the last used wallet when the session has none', async () => {
    const state = fakeState({ wallets: [wallet('10', 'Домашній'), wallet('20', 'ФОП')] });
    await startApp(state, '/home', { 'ws-last-wallet:1': '20' });
    expect(TestBed.inject(Wallets).current()?.name).toBe('ФОП');
    expect(state.calls).toContain('POST /api/wallets/20/enter');
  });

  it('rejects a blank wallet name in the dialog without a request', async () => {
    const state = fakeState({ wallets: [wallet('10', 'Домашній')] });
    state.session = { ...state.session!, walletId: wallet('10', '').id };
    await startApp(state, '/home');
    $<HTMLButtonElement>('.sidenav .wallet-switch').click();
    await settle();
    Array.from(document.querySelectorAll<HTMLButtonElement>('.menu .menu-item'))
      .find((b) => b.textContent?.includes('Створити гаманець'))!
      .click();
    await settle();
    const calls = state.calls.length;
    document
      .querySelector<HTMLFormElement>('.cdk-dialog-container form')!
      .dispatchEvent(new Event('submit'));
    await settle();
    expect(document.querySelector('.cdk-dialog-container .field-error')?.textContent).toBe(
      'Вкажіть назву гаманця.',
    );
    expect(state.calls.slice(calls)).not.toContain('POST /api/wallets');
  });

  it('creates a wallet from the switcher, enters it and confirms with a toast', async () => {
    const state = fakeState({ wallets: [wallet('10', 'Домашній')] });
    state.session = { ...state.session!, walletId: wallet('10', '').id };
    await startApp(state, '/accounts');
    $<HTMLButtonElement>('.sidenav .wallet-switch').click();
    await settle();
    Array.from(document.querySelectorAll<HTMLButtonElement>('.menu .menu-item'))
      .find((b) => b.textContent?.includes('Створити гаманець'))!
      .click();
    await settle();
    type(document.querySelector<HTMLInputElement>('#new-wallet-name')!, 'ФОП');
    document
      .querySelector<HTMLFormElement>('.cdk-dialog-container form')!
      .dispatchEvent(new Event('submit'));
    await settle();
    expect(document.querySelector('.cdk-dialog-container')).toBeNull();
    expect(TestBed.inject(Wallets).current()?.name).toBe('ФОП');
    expect(
      TestBed.inject(Toasts)
        .messages()
        .map((m) => m.title),
    ).toContain('Гаманець «ФОП» створено');
    expect(url()).toBe('/home');
  });

  it('after an expired session, the next user gets their own wallets', async () => {
    const state = fakeState({ wallets: [wallet('10', 'Домашній'), wallet('20', 'ФОП')] });
    state.session = { ...state.session!, walletId: wallet('10', '').id };
    await startApp(state, '/accounts');
    state.session = null;
    TestBed.inject(SignInRedirect).redirect(); // what any request answered with 401 does
    await settle();
    expect(url()).toBe('/sign-in?return=%2Faccounts');

    state.wallets = [wallet('30', 'Олени')];
    type($<HTMLInputElement>('#username'), 'olena');
    type($<HTMLInputElement>('#password'), 'right password');
    $<HTMLFormElement>('form').dispatchEvent(new Event('submit'));
    await settle();
    expect(url()).toBe('/accounts');
    expect(TestBed.inject(Wallets).current()?.name).toBe('Олени');
    expect(state.calls).not.toContain('POST /api/wallets/10/enter');
  });
});
