import { Clipboard } from '@angular/cdk/clipboard';
import { TestBed } from '@angular/core/testing';

import { fakeState, wallet } from '../../../testing/fake-api';
import { accessToken } from '../../../testing/fake-access-tokens';
import { cleanUp, settle, startApp, type } from '../../../testing/test-app';
import { Toasts } from '../../ui/toast/toast';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.body.querySelector<T>(s)!;
const all = <T extends HTMLElement = HTMLElement>(s: string) =>
  Array.from(document.body.querySelectorAll<T>(s));
const buttons = (text: string) =>
  all<HTMLButtonElement>('button').filter((b) => b.textContent?.trim() === text);
const button = (text: string) => buttons(text)[0]!;
const rows = () => all('.token-row');
const toasts = () =>
  TestBed.inject(Toasts)
    .messages()
    .map((m) => m.title);
const dialog = () => document.body.querySelector('.cdk-overlay-container .modal');

function signedIn(tokens = [accessToken('t0', 'Claude Desktop')]) {
  const state = fakeState({
    wallets: [wallet('10', 'Домашній'), wallet('11', 'Особисті витрати')],
    accessTokens: tokens,
  });
  state.session = { ...state.session!, walletId: wallet('10', '').id };
  return state;
}

const submitButton = () =>
  all<HTMLButtonElement>('.cdk-overlay-container .modal-foot button').find(
    (b) => b.textContent?.trim() === 'Створити токен',
  )!;

async function click(el: HTMLElement): Promise<void> {
  el.click();
  await settle();
}

async function openCreate(): Promise<void> {
  await click(buttons('Створити токен')[0]!);
}

describe('access tokens on the profile', () => {
  afterEach(cleanUp);

  it('lists tokens with access, wallet, hint, dates and an expired mark', async () => {
    const day = new Date().toISOString();
    const state = signedIn([
      accessToken('t1', 'Claude Code', {
        scope: 'ReadWrite',
        lastUsedAt: day,
        expiresAt: '2099-03-14T10:00:00Z',
      }),
      accessToken('t2', 'Claude Desktop'),
      accessToken('t3', 'Звіти за місяць', {
        walletName: 'Особисті витрати',
        hint: 'Lw9d',
        createdAt: '2026-09-01T09:00:00Z',
        lastUsedAt: '2026-11-28T09:00:00Z',
        expiresAt: '2026-11-30T09:00:00Z',
        expired: true,
      }),
    ]);
    await startApp(state, '/profile');
    expect(rows().length).toBe(3);
    const [first, second, expired] = rows().map((r) => r.textContent!.replace(/\s+/g, ' '));
    expect(first).toContain('Claude Code');
    expect(first).toContain('Читання і зміни');
    expect(first).toContain('Домашній · wsat_…ipfE');
    expect(first).toMatch(/Використано сьогодні о \d\d:\d\d/);
    expect(first).toContain('Діє до 14.03.2099');
    expect(second).toContain('Лише читання');
    expect(second).toContain('Не використовувався · Без терміну');
    expect(expired).toContain('Протермінований');
    expect(expired).toContain('Використано 28.11.2026 · Діяв до 30.11.2026');
    expect(rows()[2]!.classList).toContain('is-expired');
    expect(buttons('Відкликати').length).toBe(3);
  });

  it('explains what a token is for when there are none', async () => {
    await startApp(signedIn([]), '/profile');
    expect(rows().length).toBe(0);
    expect($('.empty h3').textContent).toBe('Підключіть AI-асистента');
    expect($('.empty').textContent).toContain('Його можна відкликати будь-коли.');
    expect(buttons('Створити токен').length).toBe(1);
  });

  it('shows a failed load with a retry', async () => {
    const state = signedIn();
    state.failing = ['GET /api/access-tokens'];
    await startApp(state, '/profile');
    expect($('.error-state h3').textContent).toBe('Не вдалося завантажити токени');
    state.failing = [];
    await click(button('Спробувати ще раз'));
    expect(rows().length).toBe(1);
  });

  it('opens the create dialog with the wallet, read-only access and 90 days preselected', async () => {
    const state = signedIn();
    await startApp(state, '/profile');
    await openCreate();
    expect($('.modal-head h2').textContent).toBe('Новий токен доступу');
    expect($<HTMLSelectElement>('#token-wallet').value).toBe('10');
    expect(all('#token-wallet option').map((o) => o.textContent)).toEqual([
      'Домашній',
      'Особисті витрати',
    ]);
    const on = all('.segmented button.on').map((b) => b.textContent?.trim());
    expect(on).toEqual(['Лише читання', '90 днів']);
    expect(dialog()!.textContent).toContain('але нічого не змінює.');
    expect(dialog()!.textContent).toMatch(/Діятиме до \d\d\.\d\d\.\d{4}\./);
    const foot = all('.modal-foot button').map((b) => b.textContent?.trim());
    expect(foot).toEqual(['Скасувати', 'Створити токен']);
  });

  it('asks for a name without a request', async () => {
    const state = signedIn();
    await startApp(state, '/profile');
    await openCreate();
    await click(submitButton());
    expect(all('.field-error').map((e) => e.textContent?.trim())).toEqual([
      'Вкажіть назву токена.',
    ]);
    expect(state.calls).not.toContain('POST /api/access-tokens');
  });

  it('creates a token and shows the secret once, with the snippets filled in', async () => {
    const state = signedIn([]);
    await startApp(state, '/profile');
    const copied: string[] = [];
    vi.spyOn(TestBed.inject(Clipboard), 'copy').mockImplementation((text) => {
      copied.push(text);
      return true;
    });
    await openCreate();
    type($<HTMLInputElement>('#token-name'), '  Claude Code ');
    await click(buttons('Читання і зміни')[0]!);
    await click(buttons('Рік')[0]!);
    await click(submitButton());

    expect(state.calls).toContain('POST /api/access-tokens');
    expect(state.accessTokens![0]).toMatchObject({
      name: 'Claude Code',
      scope: 'ReadWrite',
      walletName: 'Домашній',
    });
    const url = `${location.origin}/api/mcp`;
    const secret = state.accessSecrets![0]!;
    expect($('.modal-head h2').textContent).toBe('Токен «Claude Code» створено');
    expect($('.callout-warn').textContent).toContain('після закриття вікна його не буде видно');
    expect($('.callout-warn').textContent).toContain('«Домашній»');
    expect($<HTMLInputElement>('#token-secret').value).toBe(secret);
    expect($<HTMLInputElement>('#token-url').value).toBe(url);
    expect($('.code-snippet').textContent).toBe(
      `claude mcp add --transport http walletstate ${url} --header "Authorization: Bearer ${secret}"`,
    );
    expect(all('.modal-foot button').map((b) => b.textContent?.trim())).toEqual(['Готово']);

    await click(button('Копіювати команду'));
    await click(button('Копіювати'));
    expect(copied).toEqual([$('.code-snippet').textContent, secret]);
    expect(toasts()).toEqual(['Команду скопійовано', 'Токен скопійовано']);

    await click(button('Інші клієнти'));
    expect(JSON.parse($('.code-snippet').textContent!)).toEqual({
      mcpServers: {
        walletstate: { type: 'http', url, headers: { Authorization: `Bearer ${secret}` } },
      },
    });
    expect($('.code-snippet').classList).toContain('code-snippet-pre');
    expect($('.code-snippet').textContent).toContain('\n  "mcpServers"');

    await click(button('Готово'));
    expect(dialog()).toBeNull();
    expect(document.body.textContent).not.toContain(secret);
    expect(rows().length).toBe(1);
    expect(rows()[0]!.textContent).toContain('Claude Code');
    expect(rows()[0]!.textContent).toContain('Читання і зміни');
  });

  it('sends the chosen expiry: 90 days by default, none when asked', async () => {
    const state = signedIn([]);
    await startApp(state, '/profile');
    await openCreate();
    type($<HTMLInputElement>('#token-name'), 'A');
    await click(submitButton());
    expect(state.accessTokens![0]!.expiresAt).toBeTruthy();
    await click(button('Готово'));
    await openCreate();
    type($<HTMLInputElement>('#token-name'), 'B');
    await click(buttons('Без терміну')[0]!);
    expect(dialog()!.textContent).toContain('Токен діє, доки ви його не відкличете.');
    await click(submitButton());
    expect(state.accessTokens![0]).toMatchObject({ name: 'B', expiresAt: null });
  });

  it('says the limit is reached inside the dialog, keeps the fields and offers only «Закрити»', async () => {
    const state = signedIn();
    state.accessTokenLimit = 1;
    await startApp(state, '/profile');
    await openCreate();
    type($<HTMLInputElement>('#token-name'), 'Ноутбук');
    await click(submitButton());
    expect($('.callout-neg').textContent).toContain('У вас уже 20 токенів — це максимум.');
    expect($('.callout-neg').getAttribute('role')).toBe('alert');
    expect($<HTMLInputElement>('#token-name').value).toBe('Ноутбук');
    expect(all('.modal-foot button').map((b) => b.textContent?.trim())).toEqual(['Закрити']);
    expect(rows().length).toBe(1);
    await click(button('Закрити'));
    expect(dialog()).toBeNull();
  });

  it('asks before revoking, then removes the token and confirms with a toast', async () => {
    const state = signedIn([accessToken('t1', 'Claude Code'), accessToken('t2', 'Other')]);
    await startApp(state, '/profile');
    await click(buttons('Відкликати')[0]!);
    expect($('.modal-head h2').textContent).toBe('Відкликати токен «Claude Code»?');
    expect($('.modal-body').textContent).toContain('Скасувати це не можна');
    expect($('.modal-foot .btn-danger').textContent?.trim()).toBe('Відкликати');
    await click(button('Скасувати'));
    expect(rows().length).toBe(2);
    expect(state.calls).not.toContain('DELETE /api/access-tokens/t1');

    await click(buttons('Відкликати')[0]!);
    await click($('.modal-foot .btn-danger'));
    expect(state.calls).toContain('DELETE /api/access-tokens/t1');
    expect(rows().length).toBe(1);
    expect(rows()[0]!.textContent).toContain('Other');
    expect(toasts()).toEqual(['Токен відкликано']);
  });

  it('names each «Відкликати» button after its token', async () => {
    await startApp(
      signedIn([accessToken('t1', 'Claude Code'), accessToken('t2', 'Other')]),
      '/profile',
    );
    const labels = rows().map((r) => r.querySelector('button')!.getAttribute('aria-label'));
    expect(labels).toEqual(['Відкликати токен «Claude Code»', 'Відкликати токен «Other»']);
  });

  it('treats a token that is already gone as revoked: success toast, no error toast', async () => {
    const state = signedIn([accessToken('t1', 'Claude Code')]);
    await startApp(state, '/profile');
    state.accessTokens = [];
    await click(buttons('Відкликати')[0]!);
    await click($('.modal-foot .btn-danger'));
    expect(state.calls).toContain('DELETE /api/access-tokens/t1');
    expect(rows().length).toBe(0);
    expect(toasts()).toEqual(['Токен відкликано']);
  });

  it('asks for a wallet when none is chosen', async () => {
    const state = signedIn([]);
    state.wallets = [];
    await startApp(state, '/profile');
    await openCreate();
    type($<HTMLInputElement>('#token-name'), 'A');
    $('.cdk-overlay-container form').dispatchEvent(new Event('submit', { cancelable: true }));
    await settle();
    expect(dialog()!.textContent).toContain('Оберіть гаманець.');
    expect(state.calls).not.toContain('POST /api/access-tokens');
  });

  it('with no wallets says so and disables «Створити токен»', async () => {
    const state = signedIn([]);
    state.wallets = [];
    await startApp(state, '/profile');
    await openCreate();
    expect($('.form-error').textContent).toContain('У вас немає гаманців');
    expect(submitButton().disabled).toBe(true);
  });

  it('shows an expiry server error above the actions, not on the name field', async () => {
    const state = signedIn([]);
    state.accessTokenInvalidField = 'expiresInDays';
    await startApp(state, '/profile');
    await openCreate();
    type($<HTMLInputElement>('#token-name'), 'A');
    await click(submitButton());
    expect(dialog()!.querySelector('.form-error[role="alert"]')).not.toBeNull();
    expect($('#token-name').getAttribute('aria-invalid')).not.toBe('true');
  });
});
