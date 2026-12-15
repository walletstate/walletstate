import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { fakeState, john, wallet } from '../../../testing/fake-api';
import { cleanUp, settle, startApp, type } from '../../../testing/test-app';
import { SessionStore } from '../../core/auth/session';
import { Toasts } from '../../ui/toast/toast';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.body.querySelector<T>(s)!;
const toasts = () =>
  TestBed.inject(Toasts)
    .messages()
    .map((m) => m.title);
const all = <T extends HTMLElement = HTMLElement>(s: string) =>
  Array.from(document.body.querySelectorAll<T>(s));
const button = (text: string) =>
  all<HTMLButtonElement>('button, a').find((b) => b.textContent?.trim() === text)!;
const errors = () => all('.field-error').map((e) => e.textContent?.trim());

function signedIn() {
  const state = fakeState({ wallets: [wallet('10', 'Домашній')] });
  state.session = { ...state.session!, walletId: wallet('10', '').id };
  return state;
}

async function submit(text: string): Promise<void> {
  button(text).click();
  await settle();
}

describe('profile page', () => {
  afterEach(cleanUp);

  it('is reached from the user menu, above Settings', async () => {
    await startApp(signedIn(), '/home');
    $<HTMLButtonElement>('.avatar').click();
    await settle();
    const items = all('.menu .menu-item').map((i) => i.textContent?.trim());
    expect(items.indexOf('Профіль')).toBeGreaterThanOrEqual(0);
    expect(items.indexOf('Профіль')).toBeLessThan(items.indexOf('Налаштування'));
    button('Профіль').click();
    await settle();
    expect(TestBed.inject(Router).url).toBe('/profile');
    expect($('h1').textContent).toContain('Профіль');
  });

  it('is open to a user with no wallet', async () => {
    const state = fakeState();
    await startApp(state, '/profile');
    expect(TestBed.inject(Router).url).toBe('/profile');
    expect((document.querySelector('#profile-name') as HTMLInputElement).value).toBe('John');
  });

  it('sends a signed-out visitor to sign-in with the page as return target', async () => {
    const state = signedIn();
    state.session = null;
    await startApp(state, '/profile');
    expect(TestBed.inject(Router).url).toBe('/sign-in?return=%2Fprofile');
  });

  it('saves the name, confirms with a toast and shows the name in the user menu at once', async () => {
    const state = signedIn();
    await startApp(state, '/profile');
    expect($<HTMLInputElement>('#profile-username').value).toBe('john');
    type($<HTMLInputElement>('#profile-name'), 'John Doe');
    await submit('Зберегти');
    expect(state.calls).toContain('PUT /api/users/me');
    expect(toasts()).toEqual(['Профіль збережено']);
    expect(TestBed.inject(SessionStore).user()?.displayName).toBe('John Doe');
    $<HTMLButtonElement>('.avatar').click();
    await settle();
    expect($('.menu-user-name').textContent).toBe('John Doe');
  });

  it('asks for a name without a request', async () => {
    const state = signedIn();
    await startApp(state, '/profile');
    type($<HTMLInputElement>('#profile-name'), '');
    await submit('Зберегти');
    expect(errors()).toEqual(['Вкажіть, як до вас звертатися.']);
    expect(state.calls).not.toContain('PUT /api/users/me');
  });

  it('shows a taken username under the username field', async () => {
    const state = signedIn();
    await startApp(state, '/profile');
    type($<HTMLInputElement>('#profile-username'), 'taken');
    await submit('Зберегти');
    expect(errors()).toEqual(["Це ім'я користувача вже зайняте."]);
    expect($<HTMLInputElement>('#profile-username').classList).toContain('is-error');
    expect(toasts()).toEqual([]);
  });

  it('checks the repeated password in the form, without a request', async () => {
    const state = signedIn();
    await startApp(state, '/profile');
    type($<HTMLInputElement>('#profile-current'), 'right password');
    type($<HTMLInputElement>('#profile-new'), 'a new password');
    type($<HTMLInputElement>('#profile-repeat'), 'another one');
    await submit('Змінити пароль');
    expect(errors()).toEqual(['Паролі не збігаються.']);
    expect(state.calls).not.toContain('POST /api/users/me/password');
  });

  it('shows a wrong current password under that field', async () => {
    const state = signedIn();
    await startApp(state, '/profile');
    type($<HTMLInputElement>('#profile-current'), 'not it');
    type($<HTMLInputElement>('#profile-new'), 'a new password');
    type($<HTMLInputElement>('#profile-repeat'), 'a new password');
    await submit('Змінити пароль');
    expect(errors()).toEqual(['Неправильний поточний пароль.']);
    expect($<HTMLInputElement>('#profile-current').classList).toContain('is-error');
  });

  it('changes the password, confirms with a toast, clears the form and stays signed in', async () => {
    const state = signedIn();
    await startApp(state, '/profile');
    type($<HTMLInputElement>('#profile-current'), 'right password');
    type($<HTMLInputElement>('#profile-new'), 'a new password');
    type($<HTMLInputElement>('#profile-repeat'), 'a new password');
    await submit('Змінити пароль');
    expect(state.passwordChanges).toEqual(['a new password']);
    expect(toasts()).toEqual(['Пароль змінено. На інших пристроях потрібно увійти знову.']);
    expect($<HTMLInputElement>('#profile-current').value).toBe('');
    expect($<HTMLInputElement>('#profile-new').value).toBe('');
    expect($<HTMLInputElement>('#profile-repeat').value).toBe('');
    expect(errors()).toEqual([]);
    expect(TestBed.inject(Router).url).toBe('/profile');
    expect(TestBed.inject(SessionStore).user()?.id).toBe(john.id);
  });
});
