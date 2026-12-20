import { TestBed } from '@angular/core/testing';

import type { EntryView } from '../app/api/generated';
import { Toasts } from '../app/ui/toast/toast';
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
} from './fake-api';
import { entry } from './fake-entries';
import { subject, subjects } from './fake-subjects';
import { settle, type } from './test-app';

function parts() {
  const uah = asset('UAH', 'Гривня', 'Fiat', { symbol: '₴' });
  const usd = asset('USD', 'Долар США', 'Fiat', { symbol: '$' });
  const banks = folder('Банки');
  const food = folder('Їжа', null, { kind: 'Expense' });
  const bankFees = folder('Банк', null, { kind: 'Expense' });
  const monoBlack = account('Mono Black', 'Asset', {
    folder: banks.id,
    supportedAssets: [uah.id, usd.id],
  });
  const bankUah = account('Bank UAH', 'Asset', { folder: banks.id, supportedAssets: [uah.id] });
  const bankUsd = account('Bank USD', 'Asset', { folder: banks.id, supportedAssets: [usd.id] });
  const retired = account('Privat', 'Asset', { supportedAssets: [uah.id], isActive: false });
  const groceries = account('Продукти', 'Expense', { folder: food.id });
  const commission = account('Комісії', 'Expense', { folder: bankFees.id });
  const salary = account('Зарплата', 'Income');
  const system = systemAccounts();
  const homes = folder('Нерухомість', null, { kind: 'Subjects' });
  const flat = subject('Квартира', { folder: homes.id });
  const deposit = subject('Депозит', {
    link: { type: 'Account', account: monoBlack.id },
  });
  const car = subject('Авто', { isActive: false });
  return {
    uah,
    usd,
    banks,
    food,
    bankFees,
    monoBlack,
    bankUah,
    bankUsd,
    retired,
    groceries,
    commission,
    salary,
    system,
    homes,
    flat,
    deposit,
    car,
    conversion: must(system.find((a) => a.role === 'Conversion')),
  };
}

export type Ledger = ReturnType<typeof parts>;

/** A wallet with two currencies, a few accounts and categories, and the system accounts. */
export function ledger(entries: (f: Ledger) => EntryView[] = () => []) {
  const f = parts();
  const state = fakeState({
    wallets: [wallet('10', 'Домашній')],
    assets: [f.uah, f.usd],
    walletAssets: walletAssets(walletAsset(f.uah), walletAsset(f.usd)),
    folders: folders(f.banks, f.food, f.bankFees, f.homes),
    subjects: subjects(f.flat, f.deposit, f.car),
    accounts: [
      ...accounts(
        f.monoBlack,
        f.bankUah,
        f.bankUsd,
        f.retired,
        f.groceries,
        f.commission,
        f.salary,
      ),
      ...f.system,
    ],
    entries: entries(f),
  });
  state.session = { ...must(state.session), walletId: wallet('10', '').id };
  return { state, ...f };
}

export function must<T>(value: T | null | undefined, what = 'value'): T {
  if (value === null || value === undefined) throw new Error(`missing ${what}`);
  return value;
}

export const $ = <T extends HTMLElement = HTMLElement>(s: string) =>
  must(document.body.querySelector<T>(s), s);
export const all = <T extends HTMLElement = HTMLElement>(s: string) =>
  Array.from(document.body.querySelectorAll<T>(s));
/** The trimmed texts of elements; non-breaking spaces (in amounts) read as plain ones. */
export const text = (els: HTMLElement[]) =>
  els.map((e) => e.textContent?.trim().replace(/\s/g, ' '));
export const button = (label: string) =>
  must(
    all<HTMLButtonElement>('button').find((b) => b.textContent?.trim() === label),
    `button ${label}`,
  );
export const dialog = () => $('.cdk-dialog-container');
export const toasts = () =>
  TestBed.inject(Toasts)
    .messages()
    .map((m) => [m.title, m.text]);

/** Picks the option of a select whose text starts with `label`, the way a user does. */
export async function choose(select: HTMLSelectElement, label: string): Promise<void> {
  const option = Array.from(select.options).find((o) => o.textContent?.trim().startsWith(label));
  if (!option) throw new Error(`no option «${label}» in ${select.id || select.ariaLabel}`);
  select.value = option.value;
  select.dispatchEvent(new Event('input'));
  select.dispatchEvent(new Event('change'));
  select.dispatchEvent(new Event('blur'));
  await settle();
}

export async function fill(selector: string, value: string): Promise<void> {
  type($<HTMLInputElement>(selector), value);
  await settle();
}

/** Picks a day in a date field the way the picker does: a value and a `change`, with no keystroke before it. */
export async function pickDay(selector: string, value: string): Promise<void> {
  const input = $<HTMLInputElement>(selector);
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await settle();
}

/**
 * Types a day the way a keyboard does: a keydown and a `change` for each value the field passes through
 * (`0002-…`, `0020-…`), and `end` after them. Returns before `end`, so a test can look at what was held.
 */
export async function typeDay(
  selector: string,
  values: readonly string[],
  end: 'Enter' | 'blur' | 'none' = 'Enter',
): Promise<void> {
  const input = $<HTMLInputElement>(selector);
  input.focus();
  for (const value of values) {
    input.dispatchEvent(new KeyboardEvent('keydown', { key: '2', bubbles: true }));
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  if (end === 'Enter')
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  if (end === 'blur') input.dispatchEvent(new Event('blur'));
  await settle();
}

export async function pickTab(label: string): Promise<void> {
  must(
    all<HTMLButtonElement>('.cdk-dialog-container [role="tab"]').find(
      (t) => t.textContent?.trim() === label,
    ),
    `tab ${label}`,
  ).click();
  await settle();
}

export async function submitDialog(): Promise<void> {
  must(dialog().querySelector('form')).dispatchEvent(new Event('submit'));
  await settle();
}

export { entry };
export type { FakeState };
