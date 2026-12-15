import {
  type FakeState,
  asset,
  fakeState,
  johnAdmin,
  wallet,
  walletAsset,
  walletAssets,
} from '../../../testing/fake-api';
import { icon } from '../../../testing/fake-icons';
import { cleanUp, settle, startApp } from '../../../testing/test-app';

const $ = <T extends HTMLElement = HTMLElement>(s: string, root: ParentNode = document.body) =>
  root.querySelector<T>(s)!;
const all = <T extends HTMLElement = HTMLElement>(s: string, root: ParentNode = document.body) =>
  Array.from(root.querySelectorAll<T>(s));
const button = (label: string) =>
  all<HTMLButtonElement>('button, a').find((b) => b.textContent?.trim() === label)!;
const treeRow = (name: string) =>
  all('.scroll-area .tree-item').find((r) => r.querySelector('.tree-label')?.textContent === name)!;

const hryvnia = icon(['UAH', 'Hryvnia'], { scope: 'Global', purposes: ['Assets'] });
const dollar = icon(['USD', 'US Dollar'], { scope: 'Global', purposes: ['Assets'] });
const own = icon(['моя'], { purposes: ['Assets'] });

const uah = asset('UAH', 'Гривня', 'Fiat', { icon: hryvnia.id });
const usd = asset('USD', 'Долар США', 'Fiat');

function member(overrides: Partial<FakeState> = {}): FakeState {
  const state = fakeState({
    wallets: [wallet('10', 'Домашній')],
    assets: [{ ...uah }, { ...usd }],
    walletAssets: walletAssets(walletAsset(uah), walletAsset(usd)),
    icons: [hryvnia, dollar, own],
    ...overrides,
  });
  state.session = { ...state.session!, walletId: wallet('10', '').id };
  return state;
}

function admin(overrides: Partial<FakeState> = {}): FakeState {
  const state = member(overrides);
  state.session = { ...state.session!, user: johnAdmin };
  return state;
}

const src = (el: Element) => el.querySelector('img.ent-icon')?.getAttribute('src');
const radios = () => all('.pic-panel [role="radio"]').map((r) => r.getAttribute('aria-label'));

async function submitDialog(): Promise<void> {
  $('.cdk-dialog-container form').dispatchEvent(new Event('submit'));
  await settle();
}

async function openPicker(): Promise<void> {
  $<HTMLButtonElement>('.pic-field .pic-cell').click();
  await settle();
}

async function pick(label: string): Promise<void> {
  await openPicker();
  all<HTMLButtonElement>('.pic-panel [role="radio"]')
    .find((r) => r.getAttribute('aria-label') === label)!
    .click();
  await settle();
}

describe('asset icons: the fallback chain', () => {
  afterEach(cleanUp);

  it('shows the asset icon in the tree and a ticker chip for an asset without one', async () => {
    await startApp(member(), '/assets');
    expect(src(treeRow('Гривня'))).toBe(`/api/icons/${hryvnia.id}`);
    expect(treeRow('Гривня').querySelector('img.ent-icon.is-round')).not.toBeNull();
    expect(treeRow('Гривня').querySelector('.chip')).toBeNull();
    expect(treeRow('Долар США').querySelector('img')).toBeNull();
    expect(treeRow('Долар США').querySelector('.chip')?.textContent).toBe('USD');
  });

  it('prefers the wallet asset icon, and falls back to the asset icon without it', async () => {
    const state = member({
      walletAssets: walletAssets(walletAsset(uah, { icon: own.id }), walletAsset(usd)),
    });
    await startApp(state, '/assets');
    expect(src(treeRow('Гривня'))).toBe(`/api/icons/${own.id}`);
    $<HTMLButtonElement>('button[aria-label="Дії з активом Гривня"]').click();
    await settle();
    all<HTMLButtonElement>('.menu .menu-item')
      .find((b) => b.textContent?.trim() === 'Налаштувати')!
      .click();
    await settle();
    await pick('Без іконки');
    await submitDialog();
    expect(state.walletAssets[0]!.icon).toBeNull();
    expect(src(treeRow('Гривня'))).toBe(`/api/icons/${hryvnia.id}`);
  });

  it('shows the asset icon on the asset page', async () => {
    await startApp(member(), `/assets/${uah.id}`);
    expect(all('.scroll-area img.ent-icon.is-round').map((i) => i.getAttribute('src'))).toContain(
      `/api/icons/${hryvnia.id}`,
    );
  });

  it('shows asset icons or chips in the catalogue dialog', async () => {
    await startApp(member(), '/assets');
    button('Додати з каталогу').click();
    await settle();
    const rows = all('.cdk-dialog-container .card.list .row');
    expect(src(rows[0]!)).toBe(`/api/icons/${hryvnia.id}`);
    expect(rows[1]!.querySelector('img')).toBeNull();
    expect(rows[1]!.querySelector('.chip')?.textContent).toBe('USD');
  });
});

describe('«Іконка» in the custom asset dialog', () => {
  afterEach(cleanUp);

  async function open(state: FakeState): Promise<void> {
    await startApp(state, '/assets');
    button('Створити свій актив').click();
    await settle();
    for (const [id, value] of [
      ['asset-ticker', 'FLAT'],
      ['asset-name', 'Квартира'],
    ] as const) {
      const input = $<HTMLInputElement>(`#${id}`);
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
  }

  it('offers wallet and global icons and sends the chosen one', async () => {
    const state = member();
    await open(state);
    await openPicker();
    expect(radios()).toEqual(['Без іконки', 'UAH', 'USD', 'моя']);
    await openPicker();
    await pick('USD');
    await submitDialog();
    expect(state.assets.at(-1)?.icon).toBe(dollar.id);
    expect(src(treeRow('Квартира'))).toBe(`/api/icons/${dollar.id}`);
  });

  it('never asks for the admin icons and finds a currency icon by its code in lower case', async () => {
    const state = member();
    await open(state);
    await openPicker();
    const search = $<HTMLInputElement>('.pic-panel input.input');
    search.value = 'uah';
    search.dispatchEvent(new Event('input'));
    await settle();
    expect(all('.pic-panel .pic-group').map((g) => g.textContent?.trim())).toEqual(['Для активів']);
    expect(all('.pic-panel .pic-grid')[0]!.querySelectorAll('[role="radio"]').length).toBe(2);
    expect(radios()).toEqual(['Без іконки', 'UAH']);
    expect(state.calls.some((c) => c.includes('/api/admin/icons'))).toBe(false);
  });

  it('sends no icon when «Без іконки» is chosen', async () => {
    const state = member();
    await open(state);
    await pick('Без іконки');
    await submitDialog();
    expect(state.assets.at(-1)?.icon).toBeNull();
  });

  it('shows IconNotFound under «Іконка»', async () => {
    const state = member();
    await open(state);
    await pick('моя');
    state.icons = [];
    await submitDialog();
    expect(all('.cdk-dialog-container .field-error').map((e) => e.textContent?.trim())).toEqual([
      'Такої іконки немає. Оберіть іншу.',
    ]);
  });
});

describe('asset icons on the admin page', () => {
  afterEach(cleanUp);

  it('shows currency icons and chips in the rows, through the admin route', async () => {
    await startApp(admin(), '/admin/assets');
    const rows = all('.card.list .row');
    expect(src(rows[0]!)).toBe(`/api/admin/icons/${hryvnia.id}`);
    expect(rows[1]!.querySelector('.chip')?.textContent).toBe('USD');
  });

  it('picks only global icons for a global asset and saves the new one', async () => {
    const state = admin();
    await startApp(state, '/admin/assets');
    $<HTMLButtonElement>('button[aria-label="Редагувати UAH"]').click();
    await settle();
    await openPicker();
    expect(radios()).toEqual(['Без іконки', 'UAH', 'USD']);
    await openPicker();
    await pick('USD');
    await submitDialog();
    expect(state.calls).toContain(`PUT /api/admin/assets/${uah.id}`);
    expect(state.assets[0]?.icon).toBe(dollar.id);
    expect(src(all('.card.list .row')[0]!)).toBe(`/api/admin/icons/${dollar.id}`);
  });

  it('clears the icon with «Без іконки»', async () => {
    const state = admin();
    await startApp(state, '/admin/assets');
    $<HTMLButtonElement>('button[aria-label="Редагувати UAH"]').click();
    await settle();
    await pick('Без іконки');
    await submitDialog();
    expect(state.assets[0]?.icon).toBeNull();
    expect(all('.card.list .row')[0]!.querySelector('.chip')?.textContent).toBe('UAH');
  });
});
