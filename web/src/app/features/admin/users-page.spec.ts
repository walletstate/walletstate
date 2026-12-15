import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import type { User, UserId } from '../../api/generated';
import { fakeState, johnAdmin, wallet } from '../../../testing/fake-api';
import type { FakeState } from '../../../testing/fake-api';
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
const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim();
const rows = () => all('.card.list .row');
const rowOf = (login: string) => rows().find((r) => text(r.querySelector('.row-sub')) === login)!;
const click = async (el: HTMLElement) => {
  el.click();
  await settle();
};
const menuItems = () => all('.menu .menu-item').map((i) => text(i));
const menuItem = (label: string) => all('.menu .menu-item').find((i) => text(i) === label)!;
const dialogButton = (label: string) =>
  all<HTMLButtonElement>('.modal-foot button').find((b) => text(b) === label)!;

const user = (id: string, username: string, displayName: string, role: User['role']): User => ({
  id: id as UserId,
  username,
  displayName,
  role,
  createdAt: '2026-11-22T10:00:00Z',
});

function adminState(users: User[]): FakeState {
  const state = fakeState({ wallets: [wallet('10', 'Домашній')] });
  state.session = {
    ...state.session!,
    user: johnAdmin,
    walletId: wallet('10', '').id,
  };
  state.users = [johnAdmin, ...users];
  return state;
}

const olena = user('2', 'olena', 'Олена К.', 'User');
const marko = user('3', 'marko', 'Марко П.', 'Admin');

async function openRow(login: string): Promise<void> {
  await click(rowOf(login).querySelector<HTMLButtonElement>('button.icon-btn')!);
}

describe('users page', () => {
  afterEach(cleanUp);

  it('lists the accounts with role, date and «Ви» on the own row', async () => {
    await startApp(adminState([olena, marko]), '/admin/users');
    expect(rows().map((r) => text(r.querySelector('.row-title')))).toEqual([
      'John Ви',
      'Олена К.',
      'Марко П.',
    ]);
    expect(text(rowOf('john').querySelector('.user-role'))).toBe('Адміністратор');
    expect(text(rowOf('olena').querySelector('.user-role'))).toBe('Користувач');
    expect(text(rowOf('olena').querySelector('.user-av'))).toBe('ОК');
    expect(text(rowOf('olena').querySelector('.user-date'))).toBe('з 22.11.2026');
  });

  it('has «Користувачі» in the admin navigation', async () => {
    await startApp(adminState([olena]), '/admin/users');
    expect(all('.sidenav .navlink').map((a) => text(a))).toContain('Користувачі');
    expect(TestBed.inject(Router).url).toBe('/admin/users');
  });

  it('grants the role at once from the row menu', async () => {
    const state = adminState([olena]);
    await startApp(state, '/admin/users');
    await openRow('olena');
    expect(menuItems()).toEqual(['Зробити адміністратором', 'Задати пароль']);
    await click(menuItem('Зробити адміністратором'));
    expect(document.querySelector('.modal')).toBeNull();
    expect(text(rowOf('olena').querySelector('.user-role'))).toBe('Адміністратор');
  });

  it('asks for confirmation before revoking the role of another administrator', async () => {
    const state = adminState([marko]);
    await startApp(state, '/admin/users');
    await openRow('marko');
    expect(menuItems()).toEqual(['Забрати права адміністратора', 'Задати пароль']);
    await click(menuItem('Забрати права адміністратора'));
    expect($('.modal-head h2').textContent).toBe('Забрати права адміністратора в Марко П.?');
    expect(state.calls).not.toContain('PUT /api/admin/users/3/role');
    await click(dialogButton('Забрати права'));
    expect(document.querySelector('.modal')).toBeNull();
    expect(text(rowOf('marko').querySelector('.user-role'))).toBe('Користувач');
  });

  it('offers no «Задати пароль» on the own row', async () => {
    await startApp(adminState([marko]), '/admin/users');
    await openRow('john');
    expect(menuItems()).toEqual(['Забрати права адміністратора']);
  });

  it('tells the last administrator why not, inside the dialog, and changes nothing', async () => {
    const state = adminState([olena]);
    await startApp(state, '/admin/users');
    await openRow('john');
    await click(menuItem('Забрати права адміністратора'));
    await click(dialogButton('Забрати права'));
    expect(text($('.modal [role="alert"]'))).toBe(
      'Ви — останній адміністратор. Спершу надайте цю роль комусь іншому.',
    );
    expect(all('.modal-foot button').map((b) => text(b))).toEqual(['Закрити']);
    expect(text(rowOf('john').querySelector('.user-role'))).toBe('Адміністратор');
    await click(dialogButton('Закрити'));
    expect(document.querySelector('.modal')).toBeNull();
    expect(TestBed.inject(Router).url).toBe('/admin/users');
  });

  it('leaves the admin area when the caller revokes their own role', async () => {
    await startApp(adminState([marko]), '/admin/users');
    await openRow('john');
    await click(menuItem('Забрати права адміністратора'));
    await click(dialogButton('Забрати права'));
    await settle();
    expect(TestBed.inject(Router).url).toBe('/home');
    expect(TestBed.inject(SessionStore).isAdmin()).toBe(false);
  });

  it('sets a password and confirms with a toast', async () => {
    const state = adminState([olena]);
    await startApp(state, '/admin/users');
    await openRow('olena');
    await click(menuItem('Задати пароль'));
    expect($('.modal-head h2').textContent).toBe('Задати пароль для olena');
    type($<HTMLInputElement>('#set-password-new'), 'a new password');
    type($<HTMLInputElement>('#set-password-repeat'), 'a new password');
    await click(dialogButton('Задати пароль'));
    expect(state.passwordsSet).toEqual(['olena:a new password']);
    expect(document.querySelector('.modal')).toBeNull();
    expect(toasts()).toEqual(['Пароль для olena задано']);
  });

  it('checks the repeated password in the dialog, without a request', async () => {
    const state = adminState([olena]);
    await startApp(state, '/admin/users');
    await openRow('olena');
    await click(menuItem('Задати пароль'));
    type($<HTMLInputElement>('#set-password-new'), 'a new password');
    type($<HTMLInputElement>('#set-password-repeat'), 'other');
    await click(dialogButton('Задати пароль'));
    expect(text($('.modal .field-error'))).toBe('Паролі не збігаються.');
    expect(state.passwordsSet).toBeUndefined();
  });
});
