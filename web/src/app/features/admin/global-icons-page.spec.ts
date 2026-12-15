import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { type FakeState, fakeState, johnAdmin, wallet } from '../../../testing/fake-api';
import { icon } from '../../../testing/fake-icons';
import { cleanUp, settle, startApp, type } from '../../../testing/test-app';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.body.querySelector<T>(s)!;
const all = <T extends HTMLElement = HTMLElement>(s: string) =>
  Array.from(document.body.querySelectorAll<T>(s));
const text = (els: HTMLElement[]) => els.map((e) => e.textContent?.trim());
const cards = () => all('.ic-card');
const cardNames = () => text(all('.ic-card .ic-kw'));
const pill = (label: string) =>
  all<HTMLButtonElement>('.pill-filter').find((b) => b.textContent?.trim() === label)!;
const button = (label: string) =>
  all<HTMLButtonElement>('button').find((b) => b.textContent?.trim() === label)!;

const bitcoin = icon(['біткоїн', 'btc'], { scope: 'Global', purposes: ['Assets', 'Subjects'] });
const food = icon(['продукти'], { scope: 'Global', purposes: ['Categories'] });
const plain = icon([], { scope: 'Global' });
const mine = icon(['мій'], { purposes: ['Accounts'] });

function admin(overrides: Partial<FakeState> = {}): FakeState {
  const state = fakeState({
    wallets: [wallet('10', 'Домашній')],
    icons: [bitcoin, food, plain, mine],
    ...overrides,
  });
  state.session = { ...state.session!, user: johnAdmin, walletId: wallet('10', '').id };
  return state;
}

async function pickFile(file: File): Promise<void> {
  const input = $<HTMLInputElement>('input[type="file"]');
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  input.dispatchEvent(new Event('change'));
  await settle();
}

describe('global icons page', () => {
  afterEach(cleanUp);

  it('lists the global icons only, with the count against the limit', async () => {
    await startApp(admin(), '/admin/icons');
    expect($('.topbar-title h1').textContent).toBe('Іконки');
    expect(cardNames()).toEqual(['біткоїн', 'продукти', 'Іконка']);
    expect(text(all('.ic-card:first-child .ic-sub'))).toEqual(["Активи · Об'єкти", 'btc']);
    expect(text(all('.ic-card:last-child .ic-sub'))).toEqual(['без призначення', 'без інших слів']);
    expect(document.body.textContent).toContain('3 із 1000');
    expect(cards()[0]!.querySelector('img')?.getAttribute('src')).toBe(
      `/api/admin/icons/${bitcoin.id}`,
    );
  });

  it('is in the admin navigation', async () => {
    await startApp(admin(), '/admin/icons');
    const link = all<HTMLAnchorElement>('.sidenav .navlink').find((a) =>
      a.textContent?.includes('Іконки'),
    )!;
    expect(link.getAttribute('aria-current')).toBe('page');
  });

  it('filters by keyword and by purpose', async () => {
    await startApp(admin(), '/admin/icons');
    type($<HTMLInputElement>('.search-box input'), 'BTC');
    await settle();
    expect(cardNames()).toEqual(['біткоїн']);
    type($<HTMLInputElement>('.search-box input'), '');
    pill('Категорії').click();
    await settle();
    expect(cardNames()).toEqual(['продукти']);
    pill('Усі').click();
    await settle();
    expect(cards()).toHaveLength(3);
    type($<HTMLInputElement>('.search-box input'), 'нема');
    await settle();
    expect($('.empty h3').textContent).toBe('Нічого не знайдено');
  });

  it('shows more cards on request', async () => {
    const many = Array.from({ length: 70 }, (_, i) => icon([`слово ${i}`], { scope: 'Global' }));
    await startApp(admin({ icons: many }), '/admin/icons');
    expect(cards()).toHaveLength(60);
    button('Показати ще').click();
    await settle();
    expect(cards()).toHaveLength(70);
    expect(document.body.textContent).toContain('70 із 1000');
  });

  it('uploads an icon with purposes and a keyword, and selects it', async () => {
    const state = admin();
    await startApp(state, '/admin/icons');
    await pickFile(new File([new Uint8Array(12).fill(3)], 'btc.png', { type: 'image/png' }));
    const dialog = $('.cdk-dialog-container');
    expect(dialog.querySelector('h2')?.textContent).toBe('Завантажити глобальну іконку');
    all<HTMLButtonElement>('.cdk-dialog-container .pill-filter')
      .find((b) => b.textContent?.trim() === 'Активи')!
      .click();
    await settle();
    type($<HTMLInputElement>('#global-icon-upload-keywords'), 'ефір');
    $<HTMLInputElement>('#global-icon-upload-keywords').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter' }),
    );
    await settle();
    dialog.querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(state.icons!.at(-1)).toMatchObject({
      scope: 'Global',
      purposes: ['Assets'],
      keywords: ['ефір'],
    });
    expect(cardNames()).toEqual(['біткоїн', 'продукти', 'Іконка', 'ефір']);
    expect($('.ic-card.selected .ic-kw').textContent).toBe('ефір');
  });

  it('refuses a file that does not fit without a request', async () => {
    const state = admin();
    await startApp(state, '/admin/icons');
    await pickFile(new File([new Uint8Array(10)], 'a.gif', { type: 'image/gif' }));
    expect($('[role="alert"]').textContent).toContain('Файл не підходить');
    expect(state.calls).not.toContain('POST /api/admin/icons');
    expect(document.querySelector('.cdk-dialog-container')).toBeNull();
  });

  it('edits the purposes and keywords of the selected icon', async () => {
    const state = admin();
    await startApp(state, '/admin/icons');
    cards()[1]!.click();
    await settle();
    expect($('.card .card-head h3').textContent).toBe('продукти');
    const side = $('.ic-layout > .card');
    const purposes = Array.from(side.querySelectorAll<HTMLButtonElement>('.pill-filter'));
    expect(purposes.map((p) => p.getAttribute('aria-pressed'))).toEqual([
      'false',
      'true',
      'false',
      'false',
    ]);
    purposes.find((p) => p.textContent?.trim() === "Об'єкти")!.click();
    await settle();
    type($<HTMLInputElement>('#global-icon-keywords'), 'їжа');
    $<HTMLInputElement>('#global-icon-keywords').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter' }),
    );
    await settle();
    button('Зберегти').click();
    await settle();
    expect(state.icons!.find((i) => i.id === food.id)).toMatchObject({
      purposes: ['Categories', 'Subjects'],
      keywords: ['продукти', 'їжа'],
    });
    expect(text(all('.ic-card:nth-child(2) .ic-sub'))).toEqual(["Категорії · Об'єкти", 'їжа']);
  });

  it('shows an empty state without global icons', async () => {
    await startApp(admin({ icons: [mine] }), '/admin/icons');
    expect($('.empty h3').textContent).toBe('Глобальних іконок ще немає');
    expect(document.body.textContent).toContain('0 із 1000');
  });

  it('shows a failed load with a retry', async () => {
    const state = admin();
    state.failing = ['GET /api/admin/icons'];
    await startApp(state, '/admin/icons');
    expect($('.error-state h3').textContent).toBe('Не вдалося завантажити іконки');
    state.failing = [];
    button('Спробувати ще раз').click();
    await settle();
    expect(cards()).toHaveLength(3);
  });

  it('sends a member to the home page', async () => {
    const state = admin();
    state.session = { ...state.session!, user: { ...johnAdmin, role: 'User' } };
    await startApp(state, '/admin/icons');
    expect(TestBed.inject(Router).url).toBe('/home');
  });
});
