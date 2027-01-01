import { TestBed } from '@angular/core/testing';

import {
  type FakeState,
  fakeState,
  folder,
  folders,
  systemAccounts,
  wallet,
} from '../../../testing/fake-api';
import { cleanUp, settle, startApp, type } from '../../../testing/test-app';
import { Toasts } from '../../ui/toast/toast';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.body.querySelector<T>(s)!;
const all = <T extends HTMLElement = HTMLElement>(s: string) =>
  Array.from(document.body.querySelectorAll<T>(s));
const text = (els: HTMLElement[]) => els.map((e) => e.textContent?.trim());
const names = () => text(all('.scroll-area .tree-item .tree-label'));
const button = (label: string) =>
  all<HTMLButtonElement>('button').find((b) => b.textContent?.trim() === label)!;
const toasts = () =>
  TestBed.inject(Toasts)
    .messages()
    .map((m) => [m.title, m.text]);
const dialog = () => $('.cdk-dialog-container');
const dialogButtons = () => text(all('.cdk-dialog-container .modal-foot button'));

function member(list: ReturnType<typeof folders> = []): FakeState {
  const state = fakeState({
    wallets: [wallet('10', 'Домашній')],
    folders: list,
    accounts: systemAccounts(),
  });
  state.session = { ...state.session!, walletId: wallet('10', '').id };
  return state;
}

const banks = folder('Банки');
const monobank = folder('Monobank', banks);
const cards = folder('Картки', monobank);
const deposits = folder('Депозити');
const sample = () => folders(banks, monobank, cards, deposits);

async function menuOf(name: string, item: string): Promise<void> {
  $<HTMLButtonElement>(`button[aria-label="Дії з папкою ${name}"]`).click();
  await settle();
  all<HTMLButtonElement>('.menu .menu-item')
    .find((b) => b.textContent?.trim() === item)!
    .click();
  await settle();
}

async function fillAndSubmit(name: string): Promise<void> {
  type($<HTMLInputElement>('#folder-name'), name);
  dialog().querySelector('form')!.dispatchEvent(new Event('submit'));
  await settle();
}

describe('accounts folder tree', () => {
  afterEach(cleanUp);

  it('shows the empty state with a way to create the first folder', async () => {
    await startApp(member(), '/accounts');
    expect($('.empty h3').textContent).toBe('Рахунків ще немає');
    expect(text(all('.empty button'))).toEqual(['Новий рахунок', 'Нова папка']);
    button('Нова папка').click();
    await settle();
    expect(dialog().querySelector('h2')?.textContent).toBe('Нова папка');
  });

  it('shows the folders as a tree with an actions button on every row', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    await startApp(member(sample()), '/accounts');
    expect(names()).toEqual(['Банки', 'Monobank', 'Картки', 'Депозити']);
    expect(all('.scroll-area .tree-item').map((r) => r.style.getPropertyValue('--depth'))).toEqual([
      '0',
      '1',
      '2',
      '0',
    ]);
    expect(all('.scroll-area .tree-action')).toHaveLength(4);
    expect($('.page-note').textContent).toContain('Перемістити…');
  });

  it('creates a folder and a subfolder, with a toast each time', async () => {
    const state = member();
    await startApp(state, '/accounts');
    button('Нова папка').click();
    await settle();
    await fillAndSubmit('Банки');
    expect(document.querySelector('.cdk-dialog-container')).toBeNull();
    expect(toasts()).toEqual([['Папку створено', '«Банки»']]);
    expect(names()).toEqual(['Банки']);

    await menuOf('Банки', 'Нова підпапка');
    expect(dialog().querySelector('h2')?.textContent).toBe('Нова підпапка');
    expect(dialog().textContent).toContain('У папці «Банки»');
    await fillAndSubmit('Monobank');
    expect(names()).toEqual(['Банки', 'Monobank']);
    expect(toasts()[1]).toEqual(['Папку створено', '«Monobank» у «Банки»']);
    expect(state.folders.map((f) => f.name)).toEqual(['Банки', 'Monobank']);
  });

  it('shows a taken name under the field and keeps the dialog open', async () => {
    await startApp(member(sample()), '/accounts');
    button('Нова папка').click();
    await settle();
    await fillAndSubmit('банки');
    expect(dialog().querySelector('.field-error')?.textContent).toBe(
      'Папка з такою назвою тут уже є.',
    );
    expect(dialog().querySelector('#folder-name')?.classList).toContain('is-error');
    expect(toasts()).toEqual([]);
  });

  it('rejects a blank name without a request', async () => {
    const state = member(sample());
    await startApp(state, '/accounts');
    button('Нова папка').click();
    await settle();
    const calls = state.calls.length;
    await fillAndSubmit('   ');
    expect(dialog().querySelector('.field-error')?.textContent).toBe('Вкажіть назву.');
    expect(state.calls).toHaveLength(calls);
  });

  it('renames a folder in place', async () => {
    await startApp(member(sample()), '/accounts');
    await menuOf('Банки', 'Перейменувати');
    expect(dialog().querySelector('h2')?.textContent).toBe('Перейменувати папку');
    expect($<HTMLInputElement>('#folder-name').value).toBe('Банки');
    await fillAndSubmit('Банки й картки');
    expect(names()).toEqual(['Банки й картки', 'Monobank', 'Картки', 'Депозити']);
  });

  it('offers no target inside the folder itself or its subfolders in the move dialog', async () => {
    await startApp(member(sample()), '/accounts');
    await menuOf('Банки', 'Перемістити…');
    const targets = text(all('.cdk-dialog-container [role="radiogroup"] .tree-label'));
    expect(targets).toEqual(['Верхній рівень', 'Депозити']);
  });

  it('offers no target that would make the tree deeper than five levels', async () => {
    const a = folder('A');
    const b = folder('B', a);
    const c = folder('C', b);
    const d = folder('D', c);
    const e = folder('E', d);
    const loose = folder('Окрема');
    await startApp(member(folders(a, b, c, d, e, loose)), '/accounts');
    await menuOf('Окрема', 'Перемістити…');
    expect(text(all('.cdk-dialog-container [role="radiogroup"] .tree-label'))).toEqual([
      'Верхній рівень',
      'A',
      'B',
      'C',
      'D',
    ]);
  });

  it('moves a folder to the top level, first, with the dialog', async () => {
    const state = member(sample());
    await startApp(state, '/accounts');
    await menuOf('Monobank', 'Перемістити…');
    expect(dialog().textContent).toContain('«Monobank» разом із 1 підпапкою');
    const top = all<HTMLInputElement>('.cdk-dialog-container input[type="radio"]')[0]!;
    top.click();
    await settle();
    const position = $<HTMLSelectElement>('#move-position');
    expect(text(Array.from(position.options))).toEqual(['Першою', 'Після «Банки»', 'Останньою']);
    position.value = 'first';
    position.dispatchEvent(new Event('input'));
    position.dispatchEvent(new Event('change'));
    await settle();
    button('Перемістити').click();
    await settle();
    expect(names()).toEqual(['Monobank', 'Картки', 'Банки', 'Депозити']);
    expect(state.calls).toContain(`POST /api/folders/${monobank.id}/move`);
  });

  it('explains why a folder with subfolders cannot be deleted', async () => {
    const state = member(sample());
    await startApp(state, '/accounts');
    await menuOf('Банки', 'Видалити');
    expect(dialog().querySelector('h2')?.textContent).toBe('Папку «Банки» не можна видалити');
    expect(dialog().textContent).toContain('Monobank');
    expect(dialogButtons()).toEqual(['Зрозуміло']);
    expect(state.calls.some((c) => c.startsWith('DELETE'))).toBe(false);
  });

  it('deletes an empty folder after confirmation, with a toast', async () => {
    await startApp(member(sample()), '/accounts');
    await menuOf('Депозити', 'Видалити');
    expect(dialog().querySelector('h2')?.textContent).toBe('Видалити папку «Депозити»?');
    expect(dialogButtons()).toEqual(['Скасувати', 'Видалити']);
    expect(button('Видалити').classList).toContain('btn-danger');
    button('Видалити').click();
    await settle();
    expect(names()).toEqual(['Банки', 'Monobank', 'Картки']);
    expect(toasts()).toEqual([['Папку видалено', '«Депозити»']]);
  });

  it('reloads a stale tree and says so when a folder is already gone', async () => {
    const state = member(sample());
    await startApp(state, '/accounts');
    state.folders = state.folders.filter((f) => f.id !== deposits.id);
    await menuOf('Депозити', 'Видалити');
    button('Видалити').click();
    await settle();
    expect(toasts()[0]![0]).toBe('Папки вже змінились');
    expect(names()).toEqual(['Банки', 'Monobank', 'Картки']);
  });

  it('puts the folder back and says so when the server refuses a move as too deep', async () => {
    const chain = ['A', 'B', 'C', 'D'].reduce<ReturnType<typeof folder>[]>(
      (list, name) => [...list, folder(name, list[list.length - 1] ?? null)],
      [],
    );
    const x = folder('X');
    const state = member(folders(...chain, x));
    await startApp(state, '/accounts');
    // someone else gave X a subfolder, so it no longer fits under D
    state.folders.push(folder('Y', x));
    await menuOf('X', 'Перемістити…');
    const radios = all<HTMLInputElement>('.cdk-dialog-container input[type="radio"]');
    radios[radios.length - 1]!.click();
    await settle();
    button('Перемістити').click();
    await settle();
    expect(toasts()).toEqual([
      ['Не вдалося перемістити', 'Папки можна вкладати не глибше 5 рівнів.'],
    ]);
    expect(names()).toEqual(['A', 'B', 'C', 'D', 'X', 'Y']);
    const depth = (name: string) =>
      all('.scroll-area .tree-item')
        .find((r) => r.querySelector('.tree-label')?.textContent === name)!
        .style.getPropertyValue('--depth');
    expect(depth('X')).toBe('0');
  });

  it('has one tab stop among the actions buttons and keeps them out of the row names', async () => {
    await startApp(member(sample()), '/accounts');
    expect(all('.scroll-area .tree-action').map((b) => b.tabIndex)).toEqual([0, -1, -1, -1]);
    const row = $('.scroll-area .tree-item');
    expect(document.getElementById(row.getAttribute('aria-labelledby')!)?.textContent).toBe(
      'Банки',
    );
  });

  it('opens the row menu with Shift+F10', async () => {
    await startApp(member(sample()), '/accounts');
    const row = $('.scroll-area .tree-item');
    row.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, cancelable: true }),
    );
    await settle();
    expect(text(all('.menu .menu-item'))).toEqual([
      'Новий рахунок тут',
      'Нова підпапка',
      'Перейменувати',
      'Перемістити…',
      'Видалити',
    ]);
  });

  it('opens the row menu with the context-menu key too', async () => {
    await startApp(member(sample()), '/accounts');
    $('.scroll-area .tree-item').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true, cancelable: true }),
    );
    await settle();
    expect(document.querySelector('.menu')).not.toBeNull();
  });

  it('offers no new subfolder on a folder at level five', async () => {
    const chain = ['A', 'B', 'C', 'D', 'E'].reduce<ReturnType<typeof folder>[]>(
      (list, name) => [...list, folder(name, list[list.length - 1] ?? null)],
      [],
    );
    await startApp(member(folders(...chain)), '/accounts');
    $<HTMLButtonElement>('button[aria-label="Дії з папкою E"]').click();
    await settle();
    expect(text(all('.menu .menu-item'))).not.toContain('Нова підпапка');
  });

  it('closes the dialog and shows a toast when the parent folder is already gone', async () => {
    const state = member(sample());
    await startApp(state, '/accounts');
    state.folders = state.folders.filter((f) => f.id !== deposits.id);
    await menuOf('Депозити', 'Нова підпапка');
    await fillAndSubmit('Нова');
    expect(document.querySelector('.cdk-dialog-container')).toBeNull();
    expect(toasts()[0]).toEqual([
      'Папки вже змінились',
      'Хтось інший змінив папки цього гаманця. Ми оновили дерево — спробуйте ще раз.',
    ]);
    expect(names()).toEqual(['Банки', 'Monobank', 'Картки']);
  });

  it('returns the focus to the row after a dialog opened from its menu closes', async () => {
    await startApp(member(sample()), '/accounts');
    await menuOf('Monobank', 'Перейменувати');
    await fillAndSubmit('Monobank 2');
    await settle();
    expect(document.activeElement?.getAttribute('data-id')).toBe(monobank.id);

    await menuOf('Картки', 'Перемістити…');
    button('Скасувати').click();
    await settle();
    expect(document.activeElement?.getAttribute('data-id')).toBe(cards.id);
  });
});
