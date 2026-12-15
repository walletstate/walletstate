import { icon } from '../../../testing/fake-icons';
import {
  $,
  all,
  button,
  dialog,
  fill,
  ledger,
  submitDialog,
  text,
  toasts,
} from '../../../testing/entries-fixture';
import { cleanUp, settle, startApp } from '../../../testing/test-app';

const own = icon(['продукти'], { purposes: ['Categories'] });
const bank = icon(['монобанк', 'картка'], { purposes: ['Accounts'] });
const bitcoin = icon(['біткоїн'], { scope: 'Global', purposes: ['Assets'] });
const unlabeled = icon([], { purposes: ['Categories', 'Subjects'] });

const radioNames = () => all('.pic-panel [role="radio"]').map((r) => r.getAttribute('aria-label'));
const groups = () => text(all('.pic-panel .pic-group'));

async function openPicker(id: string): Promise<void> {
  $<HTMLButtonElement>(`#${id}`).click();
  await settle();
}

async function pickFile(file: File): Promise<void> {
  const input = $<HTMLInputElement>('.pic-panel input[type="file"]');
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  input.dispatchEvent(new Event('change'));
  await settle();
}

const png = (name = 'cat.png', size = 10) =>
  new File([new Uint8Array(size).fill(7)], name, { type: 'image/png' });

async function menu(label: string, item: string): Promise<void> {
  $<HTMLButtonElement>(`button[aria-label="${label}"]`).click();
  await settle();
  all<HTMLButtonElement>('.menu .menu-item')
    .find((b) => b.textContent?.trim() === item)!
    .click();
  await settle();
}

function withIcons() {
  const l = ledger();
  l.state.icons = [bitcoin, own, bank, unlabeled].map((i) => ({ ...i }));
  return l;
}

describe('icon picker in the category dialog', () => {
  afterEach(cleanUp);

  it('puts the icons made for categories first and the rest under «Інші»', async () => {
    const l = withIcons();
    await startApp(l.state, '/categories/expenses');
    button('Нова категорія').click();
    await settle();
    await openPicker('account-icon');
    expect(groups()).toEqual(['Для категорій', 'Інші']);
    expect(radioNames()).toEqual(['Без іконки', 'продукти', 'Іконка', 'біткоїн', 'монобанк']);
  });

  it('selects an icon, saves it with the category and shows it in the tree', async () => {
    const l = withIcons();
    await startApp(l.state, '/categories/expenses');
    button('Нова категорія').click();
    await settle();
    await fill('#account-name', 'Кіт');
    await openPicker('account-icon');
    all<HTMLButtonElement>('.pic-panel [role="radio"]')
      .find((r) => r.getAttribute('aria-label') === 'продукти')!
      .click();
    await settle();
    expect(document.querySelector('.pic-panel')).toBeNull();
    expect(dialog().querySelector('.pic-field-name')?.textContent).toBe('продукти');
    await submitDialog();
    expect(l.state.accounts.find((a) => a.name === 'Кіт')?.icon).toBe(own.id);
    const row = all('.scroll-area .tree-item').find((r) => r.textContent?.includes('Кіт'))!;
    expect(row.querySelector('img.ent-icon')?.getAttribute('src')).toBe(`/api/icons/${own.id}`);
  });

  it('keeps the old glyph for a category without an icon', async () => {
    const l = withIcons();
    await startApp(l.state, '/categories/expenses');
    const row = all('.scroll-area .tree-item').find((r) => r.textContent?.includes('Продукти'))!;
    expect(row.querySelector('img')).toBeNull();
    expect(row.querySelector('svg')).not.toBeNull();
  });

  it('filters both groups by a part of a keyword and keeps «Без іконки» and the upload tile', async () => {
    const l = withIcons();
    await startApp(l.state, '/categories/expenses');
    button('Нова категорія').click();
    await settle();
    await openPicker('account-icon');
    await fill('.pic-panel .search-box input', 'МОНО');
    expect(radioNames()).toEqual(['Без іконки', 'монобанк']);
    expect($('.pic-panel .upload')).toBeDefined();
    await fill('.pic-panel .search-box input', 'xyz');
    expect(radioNames()).toEqual(['Без іконки']);
    expect($('.pic-panel .pic-note').textContent).toContain('«xyz»');
  });

  it('uploads a picture from the picker with the form purpose, and selects it', async () => {
    const l = withIcons();
    await startApp(l.state, '/categories/expenses');
    button('Нова категорія').click();
    await settle();
    await openPicker('account-icon');
    await pickFile(png());
    expect($('.pic-panel h2').textContent).toBe('Нова іконка');
    expect($('.pic-panel').textContent).toContain('Призначення: «Категорії»');
    const words = $<HTMLInputElement>('[id$="-keywords"]:not([id$="-edit-keywords"])');
    await fill('[id$="-keywords"]:not([id$="-edit-keywords"])', 'кіт, лапа');
    words.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await settle();
    all<HTMLButtonElement>('.pic-panel button')
      .find((b) => b.textContent?.trim() === 'Завантажити')!
      .click();
    await settle();
    const created = l.state.icons!.at(-1)!;
    expect(created).toMatchObject({
      scope: 'Wallet',
      purposes: ['Categories'],
      keywords: ['кіт', 'лапа'],
    });
    expect(dialog().querySelector('.pic-field-name')?.textContent).toBe('кіт');
    await openPicker('account-icon');
    expect(radioNames()[3]).toBe('кіт');
    expect($('.pic-panel [aria-checked="true"]').getAttribute('aria-label')).toBe('кіт');
  });

  it('refuses a file that does not fit and keeps the selection', async () => {
    const l = withIcons();
    await startApp(l.state, '/categories/expenses');
    button('Нова категорія').click();
    await settle();
    await openPicker('account-icon');
    await pickFile(new File([new Uint8Array(300 * 1024)], 'big.jpg', { type: 'image/jpeg' }));
    expect($('.pic-panel [role="alert"]').textContent).toContain(
      'Файл не підходить: PNG, JPEG, WebP, AVIF або SVG до 100 КБ.',
    );
    expect($('.pic-panel [aria-checked="true"]').getAttribute('aria-label')).toBe('Без іконки');
    expect(l.state.calls.filter((c) => c === 'POST /api/icons')).toEqual([]);
  });

  it('shows the limit text when the wallet is full', async () => {
    const l = withIcons();
    l.state.iconLimit = 2;
    await startApp(l.state, '/categories/expenses');
    button('Нова категорія').click();
    await settle();
    await openPicker('account-icon');
    await pickFile(png());
    all<HTMLButtonElement>('.pic-panel button')
      .find((b) => b.textContent?.trim() === 'Завантажити')!
      .click();
    await settle();
    expect($('.pic-panel [role="alert"]').textContent).toContain('У гаманці вже 500 іконок.');
  });

  it('edits a wallet icon: new keywords are found by a part of them', async () => {
    const l = withIcons();
    await startApp(l.state, '/categories/expenses');
    button('Нова категорія').click();
    await settle();
    await openPicker('account-icon');
    expect(all('.pic-panel button').some((b) => b.textContent?.trim() === 'Редагувати')).toBe(
      false,
    );
    all<HTMLButtonElement>('.pic-panel [role="radio"]')
      .find((r) => r.getAttribute('aria-label') === 'продукти')!
      .click();
    await settle();
    await openPicker('account-icon');
    all<HTMLButtonElement>('.pic-panel button')
      .find((b) => b.textContent?.trim() === 'Редагувати')!
      .click();
    await settle();
    expect($('.pic-panel h2').textContent).toBe('Редагувати іконку');
    await fill('[id$="-edit-keywords"]', 'кешбек');
    all<HTMLButtonElement>('.pic-panel button')
      .find((b) => b.textContent?.trim() === 'Зберегти')!
      .click();
    await settle();
    expect(l.state.icons!.find((i) => i.id === own.id)?.keywords).toEqual(['продукти', 'кешбек']);
    await fill('.pic-panel .search-box input', 'кеш');
    expect(radioNames()).toEqual(['Без іконки', 'продукти']);
  });

  it('offers no editing for a global icon', async () => {
    const l = withIcons();
    await startApp(l.state, '/categories/expenses');
    button('Нова категорія').click();
    await settle();
    await openPicker('account-icon');
    all<HTMLButtonElement>('.pic-panel [role="radio"]')
      .find((r) => r.getAttribute('aria-label') === 'біткоїн')!
      .click();
    await settle();
    await openPicker('account-icon');
    expect($('.pic-panel').textContent).toContain('Вибрано: «біткоїн» · глобальна');
    expect(all('.pic-panel button').some((b) => b.textContent?.trim() === 'Редагувати')).toBe(
      false,
    );
  });

  it('moves between icons with the arrow keys', async () => {
    const l = withIcons();
    await startApp(l.state, '/categories/expenses');
    button('Нова категорія').click();
    await settle();
    await openPicker('account-icon');
    const first = $('.pic-panel [role="radio"]');
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await settle();
    expect($('.pic-panel [aria-checked="true"]').getAttribute('aria-label')).toBe('продукти');
  });

  it('shows IconNotFound under «Іконка»', async () => {
    const l = withIcons();
    await startApp(l.state, '/categories/expenses');
    button('Нова категорія').click();
    await settle();
    await fill('#account-name', 'Кіт');
    await openPicker('account-icon');
    all<HTMLButtonElement>('.pic-panel [role="radio"]')
      .find((r) => r.getAttribute('aria-label') === 'продукти')!
      .click();
    await settle();
    l.state.icons = [];
    await submitDialog();
    expect(text(all('.cdk-dialog-container .field-error'))).toEqual([
      'Такої іконки немає. Оберіть іншу.',
    ]);
    expect(dialog()).toBeDefined();
  });
});

describe('icon picker in the account dialog', () => {
  afterEach(cleanUp);

  it('opens with the group «Для рахунків»', async () => {
    const l = withIcons();
    await startApp(l.state, '/accounts');
    button('Новий рахунок').click();
    await settle();
    await openPicker('account-icon');
    expect(groups()).toEqual(['Для рахунків', 'Інші']);
    expect(radioNames()[1]).toBe('монобанк');
  });
});

describe('icons of subjects and assets', () => {
  afterEach(cleanUp);

  it('saves the icon of a subject and shows it in the tree and on its page', async () => {
    const l = withIcons();
    await startApp(l.state, '/subjects');
    await menu("Дії з об'єктом Депозит", 'Редагувати');
    await openPicker('subject-icon');
    expect(groups()).toEqual(["Для об'єктів", 'Інші']);
    all<HTMLButtonElement>('.pic-panel [role="radio"]')
      .find((r) => r.getAttribute('aria-label') === 'Іконка')!
      .click();
    await settle();
    await submitDialog();
    expect(toasts()[0]?.[0]).toBe('Зміни збережено');
    expect(l.state.subjects.find((s) => s.id === l.deposit.id)?.icon).toBe(unlabeled.id);
    const row = all('.scroll-area .tree-item').find((r) => r.textContent?.includes('Депозит'))!;
    expect(row.querySelector('img.ent-icon')).not.toBeNull();
    const flat = all('.scroll-area .tree-item').find((r) => r.textContent?.includes('Квартира'))!;
    expect(flat.querySelector('img')).toBeNull();
  });

  it('shows IconNotFound under «Іконка» in the subject dialog', async () => {
    const l = withIcons();
    await startApp(l.state, '/subjects');
    await menu("Дії з об'єктом Депозит", 'Редагувати');
    await openPicker('subject-icon');
    all<HTMLButtonElement>('.pic-panel [role="radio"]')
      .find((r) => r.getAttribute('aria-label') === 'Іконка')!
      .click();
    await settle();
    l.state.icons = [];
    await submitDialog();
    expect(text(all('.cdk-dialog-container .field-error'))).toEqual([
      'Такої іконки немає. Оберіть іншу.',
    ]);
  });

  it('saves the icon of a wallet asset and keeps the ticker chip of one without', async () => {
    const l = withIcons();
    await startApp(l.state, '/assets');
    await menu('Дії з активом Гривня', 'Налаштувати');
    await openPicker('wallet-asset-icon');
    expect(groups()).toEqual(['Для активів', 'Інші']);
    expect(radioNames()[1]).toBe('біткоїн');
    all<HTMLButtonElement>('.pic-panel [role="radio"]')
      .find((r) => r.getAttribute('aria-label') === 'біткоїн')!
      .click();
    await settle();
    await submitDialog();
    expect(l.state.walletAssets.find((w) => w.asset.id === l.uah.id)?.icon).toBe(bitcoin.id);
    const rows = all('.scroll-area .tree-item');
    const uah = rows.find((r) => r.textContent?.includes('Гривня'))!;
    expect(uah.querySelector('img.ent-icon.is-round')).not.toBeNull();
    expect(uah.querySelector('.chip')).toBeNull();
    const usd = rows.find((r) => r.textContent?.includes('Долар'))!;
    expect(usd.querySelector('.chip')?.textContent).toBe('USD');
  });
});

describe('icons in page headers', () => {
  afterEach(cleanUp);

  it('shows the icon on the account page, the subject page and the asset page', async () => {
    const l = withIcons();
    l.state.accounts = l.state.accounts.map((a) =>
      a.id === l.monoBlack.id ? { ...a, icon: bank.id } : a,
    );
    l.state.subjects = l.state.subjects.map((s) =>
      s.id === l.flat.id ? { ...s, icon: unlabeled.id } : s,
    );
    l.state.walletAssets = l.state.walletAssets.map((w) =>
      w.asset.id === l.uah.id ? { ...w, icon: bitcoin.id } : w,
    );
    const harness = await startApp(l.state, `/accounts/${l.monoBlack.id}`);
    expect($('.scroll-area img.ent-icon').getAttribute('src')).toBe(`/api/icons/${bank.id}`);
    await harness.navigateByUrl(`/subjects/${l.flat.id}`);
    await settle();
    expect($('.scroll-area img.ent-icon').getAttribute('src')).toBe(`/api/icons/${unlabeled.id}`);
    await harness.navigateByUrl(`/assets/${l.uah.id}`);
    await settle();
    expect($('.scroll-area img.ent-icon.is-round').getAttribute('src')).toBe(
      `/api/icons/${bitcoin.id}`,
    );
    await harness.navigateByUrl(`/accounts/${l.bankUah.id}`);
    await settle();
    expect(document.querySelector('.scroll-area img.ent-icon')).toBeNull();
  });

  it('falls back to the old marker when the picture cannot be loaded', async () => {
    const l = withIcons();
    l.state.walletAssets = l.state.walletAssets.map((w) =>
      w.asset.id === l.uah.id ? { ...w, icon: bitcoin.id } : w,
    );
    await startApp(l.state, '/assets');
    const row = all('.scroll-area .tree-item').find((r) => r.textContent?.includes('Гривня'))!;
    row.querySelector('img')!.dispatchEvent(new Event('error'));
    await settle();
    expect(row.querySelector('img')).toBeNull();
    expect(row.querySelector('.chip')?.textContent).toBe('UAH');
  });
});
