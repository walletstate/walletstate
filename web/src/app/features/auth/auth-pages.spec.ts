import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { fakeState, wallet } from '../../../testing/fake-api';
import { cleanUp, settle, startApp, type } from '../../../testing/test-app';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.body.querySelector<T>(s)!;
const url = () => TestBed.inject(Router).url;

describe('sign-in and registration', () => {
  afterEach(cleanUp);

  it('sends a signed-out visitor to sign-in and back to the requested page', async () => {
    const state = fakeState({ session: null, wallets: [wallet('10', 'Домашній')] });
    await startApp(state, '/accounts');
    expect(url()).toBe('/sign-in?return=%2Faccounts');
    type($<HTMLInputElement>('#username'), 'john');
    type($<HTMLInputElement>('#password'), 'right password');
    $<HTMLFormElement>('form').dispatchEvent(new Event('submit'));
    await settle();
    expect(url()).toBe('/accounts');
    expect($('.sidenav .wallet-switch-label').textContent).toContain('Домашній');
  });

  it('shows the wrong-password message above the button and keeps the username', async () => {
    await startApp(fakeState({ session: null }), '/sign-in');
    type($<HTMLInputElement>('#username'), 'john');
    type($<HTMLInputElement>('#password'), 'wrong');
    $<HTMLFormElement>('form').dispatchEvent(new Event('submit'));
    await settle();
    expect($('.form-error').textContent).toContain("Неправильне ім'я користувача або пароль.");
    expect($<HTMLInputElement>('#username').value).toBe('john');
    expect(url()).toBe('/sign-in');
  });

  it('shows the remember-me lifetime from the server', async () => {
    await startApp(fakeState({ session: null }), '/sign-in');
    expect($('.row-check').textContent).toContain('30 днів');
  });

  it('shows registration errors under their fields', async () => {
    await startApp(fakeState({ session: null }), '/register');
    type($<HTMLInputElement>('#username'), 'taken');
    type($<HTMLInputElement>('#display-name'), 'John');
    type($<HTMLInputElement>('#password'), '1234567');
    type($<HTMLInputElement>('#repeat-password'), '1234567');
    $<HTMLFormElement>('form').dispatchEvent(new Event('submit'));
    await settle();
    const errorOf = (id: string) =>
      $(`#${id}`).closest('ws-field')?.querySelector('.field-error')?.textContent;
    expect(errorOf('password')).toBe('Пароль має містити щонайменше 8 символів.');
    type($<HTMLInputElement>('#password'), '12345678');
    type($<HTMLInputElement>('#repeat-password'), '12345678');
    $<HTMLFormElement>('form').dispatchEvent(new Event('submit'));
    await settle();
    expect(errorOf('username')).toBe("Це ім'я вже зайняте — оберіть інше.");
  });

  it('asks to repeat the password exactly and does not send it', async () => {
    const state = fakeState({ session: null });
    await startApp(state, '/register');
    type($<HTMLInputElement>('#username'), 'newbie');
    type($<HTMLInputElement>('#display-name'), 'Новенький');
    type($<HTMLInputElement>('#password'), '12345678');
    type($<HTMLInputElement>('#repeat-password'), '12345679');
    $<HTMLFormElement>('form').dispatchEvent(new Event('submit'));
    await settle();
    const errorOf = (id: string) =>
      $(`#${id}`).closest('ws-field')?.querySelector('.field-error')?.textContent;
    expect(errorOf('repeat-password')).toBe('Паролі не збігаються.');
    expect(state.calls).not.toContain('POST /api/auth/register');
  });

  it('puts the server rule a field breaks under that field', async () => {
    await startApp(fakeState({ session: null }), '/register');
    type($<HTMLInputElement>('#username'), 'ab');
    type($<HTMLInputElement>('#display-name'), 'John');
    type($<HTMLInputElement>('#password'), '12345678');
    type($<HTMLInputElement>('#repeat-password'), '12345678');
    $<HTMLFormElement>('form').dispatchEvent(new Event('submit'));
    await settle();
    const errorOf = (id: string) =>
      $(`#${id}`).closest('ws-field')?.querySelector('.field-error')?.textContent;
    expect(errorOf('username')).toBe('Мінімум символів: 3.');
  });

  it('says registration is closed and links to sign-in', async () => {
    await startApp(fakeState({ session: null, registrationEnabled: false }), '/register');
    expect($('.empty h3').textContent).toBe('Реєстрацію закрито');
    expect($('.empty a').getAttribute('href')).toBe('/sign-in');
    expect(document.body.querySelector('#username')).toBeNull();
  });

  it('takes a new user to the first-wallet screen after registration', async () => {
    await startApp(fakeState({ session: null }), '/register');
    type($<HTMLInputElement>('#username'), 'newbie');
    type($<HTMLInputElement>('#display-name'), 'Нова Людина');
    type($<HTMLInputElement>('#password'), '12345678');
    type($<HTMLInputElement>('#repeat-password'), '12345678');
    $<HTMLFormElement>('form').dispatchEvent(new Event('submit'));
    await settle();
    expect(url()).toBe('/welcome');
    expect($('h1').textContent).toBe('Створіть перший гаманець');
  });
});
