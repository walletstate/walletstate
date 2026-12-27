import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, vi } from 'vitest';

import { entry } from '../../../testing/entries-fixture';
import { EntriesStore } from '../../core/entries/entries-store';
import {
  $,
  all,
  books,
  cleanUp,
  incomeExpenses,
  openWith,
  savedFilter,
  settle,
  startApp,
  text,
  topCategories,
} from '../../../testing/home-fixture';

const button = (label: string) =>
  all<HTMLButtonElement>('button').find((b) => b.textContent?.trim() === label)!;

async function click(el: HTMLElement): Promise<void> {
  el.click();
  await settle();
}

async function menu(trigger: string, item: string): Promise<void> {
  await click($<HTMLButtonElement>(`button[aria-label="${trigger}"]`));
  await click(
    all<HTMLButtonElement>('.menu .menu-item').find((b) => b.textContent?.trim() === item)!,
  );
}

const edit = () => menu('Дії з дашбордом «Огляд»', 'Редагувати');
const pickType = (name: string) =>
  click(all<HTMLButtonElement>('.dash-type').find((t) => t.textContent?.includes(name))!);
const period = (name: string) =>
  click(all<HTMLButtonElement>('.period-opt').find((p) => p.textContent?.trim() === name)!);
const section = (name: string) =>
  all<HTMLButtonElement>('.filter-section-head').find((s) => s.textContent?.includes(name))!;
const row = (name: string) =>
  all<HTMLLabelElement>('.cdk-dialog-container .check-row').find((l) =>
    l.textContent?.trim().startsWith(name),
  )!;
const pressed = () =>
  text(all('.period-opt')).filter(
    (_, i) => all('.period-opt')[i]!.getAttribute('aria-pressed') === 'true',
  );

describe('the editor of cards with a filter', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-13T10:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    cleanUp();
  });

  it('starts a new card with this month, the previous period and the size of its type', async () => {
    const b = books();
    await openWith(b, []);
    await edit();
    await click(button('Додати картку'));
    await pickType('Витрати й доходи');
    expect(pressed()).toEqual(['Цей місяць']);
    expect($<HTMLSelectElement>('#card-compare').value).toBe('Previous');
    expect($<HTMLSelectElement>('#card-width').value).toBe('4');
    expect($<HTMLSelectElement>('#card-height').value).toBe('3');
    await pickType('Топ категорій');
    expect($<HTMLSelectElement>('#card-limit').value).toBe('5');
    expect($<HTMLSelectElement>('#card-height').value).toBe('4');
    expect(all('.segmented button.on').map((e) => e.textContent?.trim())).toEqual([
      'Список',
      'Витрати',
    ]);
    expect($<HTMLSelectElement>('#card-top-group').value).toBe('Categories');
    const open = all('.filter-section-head')
      .filter((s) => s.getAttribute('aria-expanded') === 'true')
      .map((s) => s.textContent?.trim());
    expect(open).toEqual(['Період']);
  });

  it('Adding a card with a filter: the preview follows the choice and the card is saved and shown again', async () => {
    const b = books();
    b.state.entries.push();
    await openWith(b, []);
    await edit();
    await click(button('Додати картку'));
    await pickType('Топ категорій');
    await period('Минулий місяць');
    await click(section('Рахунки'));
    await click(row('Mono Black').querySelector('input')!);
    expect(text(all('.dash-preview .dash-period'))).toEqual([
      'Минулий місяць · 1–30 листопада 2026',
    ]);
    expect(text(all('.dash-preview .dash-filter'))).toEqual(['Рахунок: Mono Black']);
    expect(all('.dash-preview .dash-links')).toHaveLength(0);
    await click(button('Готово'));
    await click(button('Зберегти'));
    expect(b.state.dashboards![0]!.cards[0]).toMatchObject({
      width: 4,
      height: 4,
      content: {
        type: 'TopCategories',
        side: 'Expenses',
        groupBy: 'Categories',
        limit: 5,
        filter: {
          period: 'last-month',
          account: [b.monoBlack.id],
          kind: [],
          category: [],
          asset: [],
          subject: [],
          folder: [],
          tag: [],
        },
      },
    });
    TestBed.resetTestingModule();
    cleanUp();
    await startApp(b.state, '/home');
    expect(text(all('ws-dash-card .dash-period'))).toEqual([
      'Минулий місяць · 1–30 листопада 2026',
    ]);
    expect(text(all('ws-dash-card .dash-filter'))).toEqual(['Рахунок: Mono Black']);
  });

  it('«Кругова діаграма»: the preview is a ring without links, the rows go to 8, and a new card is wider until a size is chosen', async () => {
    const b = books();
    b.state.entries.push(
      entry(
        [
          [b.monoBlack, b.uah.id, '-700'],
          [b.groceries, b.uah.id, '700'],
        ],
        { kind: 'Spending', datetime: '2026-12-05T10:00:00Z' },
      ),
    );
    await openWith(b, []);
    await edit();
    await click(button('Додати картку'));
    await pickType('Топ категорій');
    const width = () => $<HTMLSelectElement>('#card-width');
    const limit = () => $<HTMLSelectElement>('#card-limit');
    const options = () => Array.from(limit().options, (o) => o.value);
    expect(options()).toHaveLength(8);
    limit().value = '10';
    limit().dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    await click(button('Кругова діаграма'));
    expect(options()).toEqual(['3', '4', '5', '6', '7', '8']);
    expect(limit().value).toBe('8');
    expect(width().value).toBe('6');
    expect(all('.dash-preview .ring-slice')).toHaveLength(1);
    expect(all('.dash-preview .ring-slice.is-link, .dash-preview a')).toHaveLength(0);
    await click(button('Список'));
    expect(limit().value).toBe('8');
    expect(width().value).toBe('4');
    width().value = '8';
    width().dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    await click(button('Кругова діаграма'));
    expect(width().value).toBe('8');
    await click(button('Готово'));
    await click(button('Зберегти'));
    expect(b.state.dashboards![0]!.cards[0]).toMatchObject({
      width: 8,
      height: 4,
      content: { type: 'TopCategories', view: 'Pie', limit: 8 },
    });
  });

  it('From one ring to two: folders with their categories only as a ring, and «Список» takes the folders', async () => {
    const b = books();
    b.state.entries.push(
      entry(
        [
          [b.monoBlack, b.uah.id, '-700'],
          [b.groceries, b.uah.id, '700'],
        ],
        { kind: 'Spending', datetime: '2026-11-05T10:00:00Z' },
      ),
    );
    await openWith(b, []);
    await edit();
    await click(button('Додати картку'));
    await pickType('Топ категорій');
    await period('Минулий місяць');
    const group = () => $<HTMLSelectElement>('#card-top-group');
    const options = () => Array.from(group().options, (o) => o.textContent?.trim());
    const choose = async (value: string) => {
      group().value = value;
      group().dispatchEvent(new Event('change', { bubbles: true }));
      await settle();
    };
    const size = () =>
      ['#card-width', '#card-height'].map((s) => $<HTMLSelectElement>(s).value).join(' × ');
    expect(options()).toEqual(['За категоріями', 'За папками']);
    await click(button('Кругова діаграма'));
    expect(options()).toEqual(['За категоріями', 'За папками', 'За папками й категоріями']);
    await choose('FoldersAndCategories');
    expect(size()).toBe('6 × 5');
    expect(all('.dash-preview .ring.is-double')).toHaveLength(1);
    expect(all('.dash-preview .ring-slice.is-link, .dash-preview a')).toHaveLength(0);
    await click(button('Список'));
    expect(options()).toEqual(['За категоріями', 'За папками']);
    expect(group().value).toBe('Folders');
    expect(size()).toBe('4 × 4');
    expect(all('.dash-preview .ring')).toHaveLength(0);
    expect(text(all('.dash-preview .dash-top-name'))).toEqual(['Їжа']);
    await click(button('Кругова діаграма'));
    await choose('FoldersAndCategories');
    await click(button('Готово'));
    await click(button('Зберегти'));
    expect(b.state.dashboards![0]!.cards[0]).toMatchObject({
      width: 6,
      height: 5,
      content: {
        type: 'TopCategories',
        view: 'Pie',
        groupBy: 'FoldersAndCategories',
        limit: 5,
        filter: { period: 'last-month' },
      },
    });
  });

  it('«Скинути» returns the filter to this month', async () => {
    const b = books();
    await openWith(b, [
      incomeExpenses(
        { filter: savedFilter({ period: 'last-year', account: [b.monoBlack.id] }) },
        { title: 'Рік' },
      ),
    ]);
    await edit();
    await menu('Дії з карткою «Рік»', 'Налаштувати');
    expect(pressed()).toEqual(['Минулий рік']);
    await click(button('Скинути'));
    expect(pressed()).toEqual(['Цей місяць']);
    expect(row('Mono Black').querySelector('input')?.checked ?? false).toBe(false);
  });

  it('Changing the type: the filter stays between types with one, and accounts reach «Баланси»', async () => {
    const b = books();
    await openWith(b, [
      incomeExpenses(
        { filter: savedFilter({ period: 'last-month', account: [b.monoBlack.id] }) },
        { title: 'Мій' },
      ),
    ]);
    await edit();
    await menu('Дії з карткою «Мій»', 'Налаштувати');
    await pickType('Топ категорій');
    expect(pressed()).toEqual(['Минулий місяць']);
    expect(row('Mono Black').querySelector('input')!.checked).toBe(true);
    expect($<HTMLInputElement>('#card-title').value).toBe('Мій');
    await pickType('Баланси');
    expect(row('Mono Black').querySelector('input')!.checked).toBe(true);
    expect(text(all('.dash-preview .dash-line-name'))).toEqual(['Mono Black']);
    await click(button('Готово'));
    await click(button('Зберегти'));
    expect(b.state.dashboards![0]!.cards[0]).toMatchObject({
      title: 'Мій',
      content: { type: 'Balances', accounts: [b.monoBlack.id], folders: [] },
    });
  });

  it('keeps the size a person chose when the type changes', async () => {
    const b = books();
    await openWith(b, []);
    await edit();
    await click(button('Додати картку'));
    const width = $<HTMLSelectElement>('#card-width');
    width.value = '8';
    width.dispatchEvent(new Event('input'));
    await settle();
    await pickType('Топ категорій');
    expect($<HTMLSelectElement>('#card-width').value).toBe('8');
  });

  it('Totals asked for only by the preview are not asked for again after a write', async () => {
    const b = books();
    await openWith(b, [topCategories({}, { title: 'Топ' })]);
    await edit();
    await click(button('Додати картку'));
    await pickType('Топ категорій');
    await period('Минулий рік');
    const asked = () => b.state.analytics!.filter((q) => q.includes('last-year')).length;
    expect(asked()).toBe(1);
    await click(
      all<HTMLButtonElement>('.cdk-dialog-container button').find(
        (b) => b.textContent?.trim() === 'Скасувати',
      )!,
    );
    TestBed.inject(EntriesStore).written.update((n) => n + 1);
    await settle();
    expect(asked()).toBe(1);
    // The saved card asks without a currency, the new one in the reporting currency: two questions, one refreshed.
    expect(b.state.analytics!.filter((q) => q.includes('this-month')).length).toBe(3);
  });

  describe('a card whose filter has to be repaired', () => {
    const configure = async (
      b: ReturnType<typeof books>,
      filter: Parameters<typeof savedFilter>[0],
    ) => {
      await openWith(b, [incomeExpenses({ filter: savedFilter(filter) }, { title: 'Стара' })]);
      await edit();
      await menu('Дії з карткою «Стара»', 'Налаштувати');
    };
    const dialog = () => $('.cdk-dialog-container');

    it('Repairing a filter: a folder that is gone is named and removed, and the sums of the other stay', async () => {
      const b = books();
      await configure(b, { period: 'this-month', folder: [b.banks.id, '987654'] });
      expect(dialog().textContent).toContain('Уже немає в гаманці');
      const chips = all<HTMLElement>('.dash-editor-form .field .filter-chip');
      expect(chips.map((c) => c.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
        'Папка: невідома',
      ]);
      expect(text(all('.dash-preview .dash-message'))).toContain(
        'Частини вибраного у фільтрі більше немає, тому картка не показує сум.',
      );
      await click(chips[0]!.querySelector('button')!);
      expect(dialog().textContent).not.toContain('Уже немає в гаманці');
      expect(text(all('.dash-preview .dash-message'))).toEqual([
        'За цей період немає доходів і витрат.',
      ]);
      expect(b.state.analytics!.at(-1)).toContain(`folder=${b.banks.id}`);
      expect(b.state.analytics!.at(-1)).not.toContain('987654');
    });

    it('Several missing values: each can be removed one by one', async () => {
      const b = books();
      await configure(b, {
        period: 'this-month',
        account: [b.monoBlack.id, '424242'],
        category: ['515151'],
      });
      const names = () =>
        all<HTMLElement>('.dash-editor-form .field .filter-chip').map((c) =>
          c.textContent?.replace(/\s+/g, ' ').trim(),
        );
      expect(names()).toEqual(['Рахунок: невідомий', 'Категорія: невідомий']);
      await click(
        all<HTMLElement>('.dash-editor-form .field .filter-chip')[0]!.querySelector('button')!,
      );
      expect(names()).toEqual(['Категорія: невідомий']);
    });

    it('A folder that is gone stays through «Баланси», which says nothing exists instead of showing everything', async () => {
      const b = books();
      await configure(b, { period: 'this-month', folder: ['987654'] });
      await pickType('Баланси');
      expect(text(all('.dash-preview .dash-message'))).not.toEqual([]);
      expect(all('.dash-preview .dash-line-name')).toHaveLength(0);
      await pickType('Витрати й доходи');
      expect(all<HTMLElement>('.dash-editor-form .field .filter-chip')).toHaveLength(1);
    });

    it('A saved filter that cannot be read is replaced by this month, and the editor says so before saving', async () => {
      const b = books();
      await configure(b, { period: 'this-month', from: '2026-11-01' });
      expect(dialog().textContent).toContain(
        'Збережений фільтр не вдалося прочитати, тому його замінено на «Цей місяць».',
      );
      expect(pressed()).toEqual(['Цей місяць']);
      await click(button('Готово'));
      await click(button('Зберегти'));
      expect(b.state.dashboards![0]!.cards[0]).toMatchObject({
        content: { type: 'IncomeExpenses', filter: { period: 'this-month' } },
      });
      expect(b.state.dashboards![0]!.cards[0]!.content).not.toHaveProperty('filter.from');
    });
  });

  describe('ranges of the filter', () => {
    const open = async () => {
      const b = books();
      await openWith(b, [
        incomeExpenses(
          { filter: savedFilter({ period: null, from: '2026-12-10' }) },
          { title: 'Свій' },
        ),
      ]);
      await edit();
      await menu('Дії з карткою «Свій»', 'Налаштувати');
      return b;
    };
    const setDate = async (id: string, value: string) => {
      const input = $<HTMLInputElement>(`input[id^="${id}"]`);
      input.value = value;
      input.dispatchEvent(new Event('change'));
      await settle();
    };
    const typeAmount = async (id: string, value: string) => {
      const input = $<HTMLInputElement>(`input[id^="${id}"]`);
      input.value = value;
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('change'));
      await settle();
    };

    it('Range that is not valid: the start after the end keeps the editor open and the card unchanged', async () => {
      const b = await open();
      await setDate('period-to', '2026-12-01');
      expect(all('.cdk-dialog-container .field-error').map((e) => e.textContent?.trim())).toContain(
        'Початок пізніше за кінець',
      );
      await click(button('Готово'));
      expect(all('.cdk-dialog-container')).toHaveLength(1);
      expect(text(all('.cdk-dialog-container .field-error'))).toContain(
        'Спершу виправте дати або суми фільтра.',
      );
      await setDate('period-to', '2026-12-12');
      await click(button('Готово'));
      expect(all('.cdk-dialog-container')).toHaveLength(0);
      await click(button('Зберегти'));
      expect(b.state.dashboards![0]!.cards[0]).toMatchObject({
        content: { filter: { from: '2026-12-10', to: '2026-12-12' } },
      });
    });

    it('Range that is not valid: «від» above «до» of the amount does not save', async () => {
      await open();
      await click(section('Сума'));
      await typeAmount('amount-min', '500');
      await typeAmount('amount-max', '100');
      await click(button('Готово'));
      expect(all('.cdk-dialog-container')).toHaveLength(1);
      await typeAmount('amount-max', '900');
      await click(button('Готово'));
      expect(all('.cdk-dialog-container')).toHaveLength(0);
    });

    it('Range that is not valid: an amount that is no number does not save', async () => {
      await open();
      await click(section('Сума'));
      await typeAmount('amount-min', 'abc');
      await click(button('Готово'));
      expect(all('.cdk-dialog-container')).toHaveLength(1);
    });

    it('Свій період without dates is saved as this month', async () => {
      const b = books();
      await openWith(b, []);
      await edit();
      await click(button('Додати картку'));
      await pickType('Витрати й доходи');
      await click(
        all<HTMLButtonElement>('.period-opt').find((p) => p.textContent?.trim() === 'Свій період')!,
      );
      await click(button('Готово'));
      await click(button('Зберегти'));
      expect(b.state.dashboards![0]!.cards[0]).toMatchObject({
        content: { filter: { period: 'this-month' } },
      });
    });
  });

  describe('the size of a new card', () => {
    it('follows the type until a height is chosen, and then stays', async () => {
      const b = books();
      await openWith(b, []);
      await edit();
      await click(button('Додати картку'));
      await pickType('Баланси');
      const height = $<HTMLSelectElement>('#card-height');
      height.value = '3';
      height.dispatchEvent(new Event('input'));
      await settle();
      await pickType('Чиста вартість');
      await pickType('Топ категорій');
      expect($<HTMLSelectElement>('#card-height').value).toBe('3');
      expect($<HTMLSelectElement>('#card-width').value).toBe('4');
    });

    it('stays where the chosen value equals the default of another type', async () => {
      const b = books();
      await openWith(b, []);
      await edit();
      await click(button('Додати картку'));
      await pickType('Топ категорій');
      const height = $<HTMLSelectElement>('#card-height');
      height.value = '3';
      height.dispatchEvent(new Event('input'));
      await settle();
      await pickType('Витрати й доходи');
      await pickType('Топ категорій');
      expect($<HTMLSelectElement>('#card-height').value).toBe('3');
    });
  });

  describe('totals nobody shows any more', () => {
    it('A card whose filter was changed no longer asks for its old totals after a write', async () => {
      const b = books();
      await openWith(b, [incomeExpenses({}, { title: 'Місяць' })]);
      await edit();
      await menu('Дії з карткою «Місяць»', 'Налаштувати');
      await period('Минулий рік');
      await click(button('Готово'));
      const asked = (p: string) => b.state.analytics!.filter((q) => q.includes(p)).length;
      expect([asked('this-month'), asked('last-year')]).toEqual([1, 1]);
      TestBed.inject(EntriesStore).written.update((n) => n + 1);
      await settle();
      expect([asked('this-month'), asked('last-year')]).toEqual([1, 2]);
    });

    it('Cancelling the edit shows the figures again as they are after a write', async () => {
      const b = books();
      await openWith(b, [incomeExpenses({}, { title: 'Місяць' })]);
      await edit();
      await menu('Дії з карткою «Місяць»', 'Налаштувати');
      await period('Минулий рік');
      await click(button('Готово'));
      b.state.entries.push(
        entry(
          [
            [b.monoBlack, b.uah.id, '-250'],
            [b.groceries, b.uah.id, '250'],
          ],
          { kind: 'Spending', datetime: '2026-12-05T10:00:00Z' },
        ),
      );
      TestBed.inject(EntriesStore).written.update((n) => n + 1);
      await settle();
      await click(button('Скасувати'));
      expect(text(all('ws-dash-card .amount'))).toContain('250,00 ₴');
    });
  });
});

describe('the editor of the activity cards', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-19T10:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    cleanUp();
  });

  it('offers the three new types', async () => {
    await openWith(books(), []);
    await edit();
    await click(button('Додати картку'));
    const types = all('.dash-type b').map((e) => e.textContent?.trim());
    expect(types).toEqual(expect.arrayContaining(['Операції', 'Нерозібране', 'Найближчі виплати']));
  });

  it('Through a type without settings: the filter of «Операції» is kept for «Витрати й доходи» with this month', async () => {
    const b = books();
    await openWith(b, []);
    await edit();
    await click(button('Додати картку'));
    await pickType('Операції');
    await click(section('Рахунки'));
    await click(row('Mono Black').querySelector('input')!);
    await pickType('Нерозібране');
    expect(all('.dash-preview .dash-figure, .dash-preview .dash-message').length).toBeGreaterThan(
      0,
    );
    await pickType('Витрати й доходи');
    expect(pressed()).toEqual(['Цей місяць']);
    expect(row('Mono Black').querySelector('input')!.checked).toBe(true);
    expect(text(all('.dash-preview .dash-filter'))).toEqual(['Рахунок: Mono Black']);
  });

  it('«Операції» starts with an empty filter, no period and five rows, and «Скинути» empties the filter', async () => {
    const b = books();
    await openWith(b, []);
    await edit();
    await click(button('Додати картку'));
    await pickType('Операції');
    expect($<HTMLSelectElement>('#card-rows').value).toBe('5');
    expect(pressed()).toEqual([]);
    await click(section('Рахунки'));
    await click(row('Mono Black').querySelector('input')!);
    await period('Минулий рік');
    expect(pressed()).toEqual(['Минулий рік']);
    await click(button('Скинути'));
    expect(pressed()).toEqual([]);
    expect(row('Mono Black').querySelector('input')?.checked ?? false).toBe(false);
    await click(button('Готово'));
    await click(button('Зберегти'));
    const card = b.state.dashboards![0]!.cards[0]!;
    expect(card).toMatchObject({ width: 4, height: 5, content: { type: 'Entries', limit: 5 } });
    expect('period' in (card.content as { filter: object }).filter).toBe(false);
  });

  it('the period a card of sums adds is dropped by «Операції», a chosen one stays', async () => {
    await openWith(books(), []);
    await edit();
    await click(button('Додати картку'));
    await pickType('Операції');
    await pickType('Витрати й доходи');
    expect(pressed()).toEqual(['Цей місяць']);
    await pickType('Операції');
    expect(pressed()).toEqual([]);
    await pickType('Витрати й доходи');
    await period('Минулий рік');
    await pickType('Операції');
    expect(pressed()).toEqual(['Минулий рік']);
  });

  it('the chosen accounts go through a type without them, both ways', async () => {
    const b = books();
    await openWith(b, []);
    await edit();
    await click(button('Додати картку'));
    await click(row('Mono Black').querySelector('input')!);
    await pickType('Нерозібране');
    await pickType('Операції');
    expect(text(all('.dash-preview .dash-filter'))).toEqual(['Рахунок: Mono Black']);
    await pickType('Найближчі виплати');
    await pickType('Баланси');
    expect(row('Mono Black').querySelector('input')!.checked).toBe(true);
  });

  it('«Нерозібране» is stored without settings and is 3 by 2', async () => {
    const b = books();
    await openWith(b, []);
    await edit();
    await click(button('Додати картку'));
    await pickType('Нерозібране');
    expect($<HTMLSelectElement>('#card-width').value).toBe('3');
    expect($<HTMLSelectElement>('#card-height').value).toBe('2');
    await click(button('Готово'));
    await click(button('Зберегти'));
    expect(b.state.dashboards![0]!.cards[0]).toMatchObject({
      width: 3,
      height: 2,
      content: { type: 'Unsorted' },
    });
  });

  it('«Найближчі виплати» starts with 90 days and five rows and is saved with its choice', async () => {
    const b = books();
    await openWith(b, []);
    await edit();
    await click(button('Додати картку'));
    await pickType('Найближчі виплати');
    expect($<HTMLSelectElement>('#card-rows').value).toBe('5');
    expect(all('.segmented button.on').map((e) => e.textContent?.trim())).toContain('90');
    await click(
      all<HTMLButtonElement>('.segmented button').find((x) => x.textContent?.trim() === '180')!,
    );
    await click(button('Готово'));
    await click(button('Зберегти'));
    expect(b.state.dashboards![0]!.cards[0]).toMatchObject({
      content: { type: 'UpcomingPayments', subjects: [], folders: [], days: 180, limit: 5 },
    });
  });
});
