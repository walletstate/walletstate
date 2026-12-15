import {
  $,
  all,
  button,
  choose,
  dialog,
  fill,
  ledger,
  submitDialog,
  text,
  toasts,
} from '../../../../testing/entries-fixture';
import { subject, subjects } from '../../../../testing/fake-subjects';
import { cleanUp, settle, startApp } from '../../../../testing/test-app';

const names = () => text(all('.scroll-area .tree-item .tree-label'));
const within = <T extends HTMLElement = HTMLElement>(selector: string, root: ParentNode) =>
  Array.from(root.querySelectorAll<T>(selector));
const links = () => text(all('.scroll-area .tree-item .tree-tickers'));

async function menu(label: string, item: string): Promise<void> {
  $<HTMLButtonElement>(`button[aria-label="${label}"]`).click();
  await settle();
  all<HTMLButtonElement>('.menu .menu-item')
    .find((b) => b.textContent?.trim() === item)!
    .click();
  await settle();
}

describe('subjects screen', () => {
  afterEach(cleanUp);

  it('is a destination of its own at /subjects, with the two tabs', async () => {
    const l = ledger();
    const harness = await startApp(l.state, '/subjects');
    expect(text(all('.tabs .tab'))).toEqual(["Об'єкти", 'Інструменти']);
    expect(names()).toContain('Квартира');
    expect($('.topbar-title h1').textContent).toBe("Об'єкти");
    await harness.navigateByUrl('/home');
    await harness.navigateByUrl('/subjects');
    await settle();
    expect(names()).toContain('Квартира');
  });

  it('shows subjects after the subfolders with their link, retired ones hidden until asked for', async () => {
    const l = ledger();
    await startApp(l.state, '/subjects');
    expect(names()).toEqual(['Нерухомість', 'Квартира', 'Депозит']);
    expect(links()).toEqual(["без зв'язку", 'Mono Black']);
    expect($<HTMLAnchorElement>('.tree-item a.tree-label').getAttribute('href')).toBe(
      `/subjects/${l.flat.id}`,
    );
    $<HTMLElement>('.row-check button[role="switch"]').click();
    await settle();
    expect(names()).toEqual(['Нерухомість', 'Квартира', 'Депозит', 'Авто']);
    const car = all('.scroll-area .tree-item').find((r) => r.textContent?.includes('Авто'))!;
    expect(text(within('.pill', car))).toEqual(['В архіві']);
  });

  it('shows a link to an asset by its ticker', async () => {
    const l = ledger();
    l.state.subjects = subjects(
      subject('ОВДП 238992', { link: { type: 'Asset', asset: l.usd.id } }),
    );
    await startApp(l.state, '/subjects');
    expect(names()).toEqual(['Нерухомість', 'ОВДП 238992']);
    expect(links()).toEqual(['USD']);
  });

  it('shows an empty state that offers a subject and a folder', async () => {
    const l = ledger();
    l.state.subjects = [];
    l.state.folders = l.state.folders.filter((f) => f.kind !== 'Subjects');
    await startApp(l.state, '/subjects');
    expect($('.empty h3').textContent).toBe("Об'єктів ще немає");
    expect(text(all('.empty button'))).toEqual(["Новий об'єкт", 'Нова папка']);
  });

  it('shows a failed load with a way to try again', async () => {
    const l = ledger();
    l.state.failing = ['GET /api/subjects'];
    await startApp(l.state, '/subjects');
    expect($('.error-state h3').textContent).toBe('Не вдалося завантажити список');
    l.state.failing = [];
    button('Спробувати ще раз').click();
    await settle();
    expect(names()).toContain('Квартира');
  });

  it('offers the subject menu actions, archives and restores', async () => {
    const l = ledger();
    await startApp(l.state, '/subjects');
    $<HTMLButtonElement>('button[aria-label="Дії з об\'єктом Депозит"]').click();
    await settle();
    expect(text(all('.menu .menu-item'))).toEqual([
      'Редагувати',
      'Умови депозиту…',
      'Перемістити…',
      'Архівувати',
    ]);
    all<HTMLButtonElement>('.menu .menu-item')[3]!.click();
    await settle();
    expect(names()).toEqual(['Нерухомість', 'Квартира']);
    expect(toasts()[0]).toEqual(['Архівовано', '«Депозит»']);
    expect(l.state.subjects.find((s) => s.id === l.deposit.id)?.isActive).toBe(false);
    $<HTMLElement>('.row-check button[role="switch"]').click();
    await settle();
    await menu("Дії з об'єктом Депозит", 'Відновити');
    expect(l.state.subjects.find((s) => s.id === l.deposit.id)?.isActive).toBe(true);
  });

  it('moves a subject with the dialog into a folder', async () => {
    const l = ledger();
    await startApp(l.state, '/subjects');
    await menu("Дії з об'єктом Депозит", 'Перемістити…');
    expect(dialog().querySelector('h2')?.textContent).toBe("Перемістити об'єкт");
    within<HTMLInputElement>('input[type="radio"]', dialog())
      .find((r) => r.closest('label')?.textContent?.trim() === 'Нерухомість')!
      .click();
    await settle();
    await choose($('#move-position'), 'Останнім');
    button('Перемістити').click();
    await settle();
    expect(l.state.calls).toContain(`POST /api/subjects/${l.deposit.id}/move`);
    expect(names()).toEqual(['Нерухомість', 'Квартира', 'Депозит']);
    expect(l.state.subjects.find((s) => s.id === l.deposit.id)).toMatchObject({
      folder: l.homes.id,
      idx: 1,
    });
  });

  it('explains that a folder with subjects cannot be deleted', async () => {
    const l = ledger();
    await startApp(l.state, '/subjects');
    await menu('Дії з папкою Нерухомість', 'Видалити');
    expect(dialog().querySelector('h2')?.textContent).toBe('Папку «Нерухомість» не можна видалити');
    expect(dialog().textContent).toContain("1 об'єкт");
    expect(text(within('.row-title', dialog()))).toEqual(['Квартира']);
  });
});

describe('subject dialog', () => {
  afterEach(cleanUp);

  it('creates a subject in a folder', async () => {
    const l = ledger();
    await startApp(l.state, '/subjects');
    await menu('Дії з папкою Нерухомість', "Новий об'єкт тут");
    expect(dialog().textContent).toContain('У папці «Нерухомість»');
    await fill('#subject-name', ' Дача ');
    await submitDialog();
    expect(toasts()[0]).toEqual(["Об'єкт створено", '«Дача»']);
    expect(names()).toEqual(['Нерухомість', 'Квартира', 'Дача', 'Депозит']);
    expect(l.state.subjects.at(-1)).toMatchObject({ name: 'Дача', folder: l.homes.id, link: null });
  });

  it('links a subject to an asset and to an account', async () => {
    const l = ledger();
    await startApp(l.state, '/subjects');
    button("Новий об'єкт").click();
    await settle();
    expect(text(within('.segmented button', dialog()))).toEqual(['Нічим', 'Активом', 'Рахунком']);
    expect(dialog().querySelector('#subject-asset')).toBeNull();
    await fill('#subject-name', 'ОВДП');
    button('Активом').click();
    await settle();
    await choose($('#subject-asset'), 'USD');
    await submitDialog();
    expect(l.state.subjects.at(-1)).toMatchObject({ link: { type: 'Asset', asset: l.usd.id } });
    expect(links()).toContain('USD');

    button("Новий об'єкт").click();
    await settle();
    await fill('#subject-name', 'Картка');
    button('Рахунком').click();
    await settle();
    const options = text(Array.from($<HTMLSelectElement>('#subject-account').options));
    expect(options).toContain('Банки › Mono Black');
    expect(options.join()).not.toContain('Privat');
    expect(options.join()).not.toContain('Продукти');
    await choose($('#subject-account'), 'Банки › Bank UAH');
    await submitDialog();
    expect(l.state.subjects.at(-1)).toMatchObject({
      link: { type: 'Account', account: l.bankUah.id },
    });
  });

  it('asks for the link that was chosen and for a name', async () => {
    const l = ledger();
    await startApp(l.state, '/subjects');
    button("Новий об'єкт").click();
    await settle();
    button('Активом').click();
    await settle();
    await submitDialog();
    expect(text(within('.field-error', dialog()))).toEqual(['Введіть назву.', 'Оберіть актив.']);
    expect(l.state.subjects).toHaveLength(3);
  });

  it('shows a taken name under «Назва», case-insensitively', async () => {
    const l = ledger();
    await startApp(l.state, '/subjects');
    button("Новий об'єкт").click();
    await settle();
    await fill('#subject-name', 'квартира');
    await submitDialog();
    expect(text(within('.field-error', dialog()))).toEqual(["Об'єкт з такою назвою вже є."]);
    expect(l.state.subjects).toHaveLength(3);
  });

  it("shows a link that is gone under «Пов'язано з»", async () => {
    const l = ledger();
    await startApp(l.state, '/subjects');
    button("Новий об'єкт").click();
    await settle();
    await fill('#subject-name', 'ОВДП');
    button('Активом').click();
    await settle();
    await choose($('#subject-asset'), 'USD');
    // someone disabled the asset in the meantime
    l.state.walletAssets = l.state.walletAssets.map((w) =>
      w.asset.id === l.usd.id ? { ...w, isActive: false } : w,
    );
    await submitDialog();
    expect(text(within('.field-error', dialog()))).toEqual([
      "Цей зв'язок недоступний. Оберіть інший актив чи рахунок або залиште порожнім.",
    ]);
  });

  it('edits a subject, keeping the link it already has', async () => {
    const l = ledger();
    await startApp(l.state, '/subjects');
    await menu("Дії з об'єктом Депозит", 'Редагувати');
    expect($<HTMLInputElement>('#subject-name').value).toBe('Депозит');
    expect($<HTMLSelectElement>('#subject-account').value).toBe(l.monoBlack.id);
    await fill('#subject-name', 'Депозит Mono');
    await submitDialog();
    expect(toasts()[0]).toEqual(['Зміни збережено', '«Депозит Mono»']);
    expect(l.state.subjects.find((s) => s.id === l.deposit.id)).toMatchObject({
      name: 'Депозит Mono',
      link: { type: 'Account', account: l.monoBlack.id },
    });
    expect(names()).toContain('Депозит Mono');
  });

  it('closes and reloads when the subject has vanished', async () => {
    const l = ledger();
    await startApp(l.state, '/subjects');
    await menu("Дії з об'єктом Депозит", 'Редагувати');
    l.state.subjects = l.state.subjects.filter((s) => s.id !== l.deposit.id);
    await submitDialog();
    expect(document.querySelector('.cdk-dialog-container')).toBeNull();
    expect(toasts()[0]![0]).toBe("Об'єкти вже змінилися");
    expect(names()).not.toContain('Депозит');
  });
});
