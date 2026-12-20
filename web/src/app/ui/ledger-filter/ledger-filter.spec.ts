import { provideHttpClient } from '@angular/common/http';
import { ApplicationRef, Component, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { TagsApi } from '../../api/generated';
import type { CheckGroup } from '../../core/ledger-filter/check-nodes';
import { type LedgerFilter, emptyLedgerFilter } from '../../core/ledger-filter/ledger-filter';
import type { LedgerDimension } from '../../core/ledger-filter/ledger-filter';
import { AllDimensions, LedgerFilterPanel } from './ledger-filter';

const accountNames = [
  'Mono Black (A)',
  'Mono White (A)',
  'Mono USD (A)',
  'Mono накопичення (A)',
  'Privat Універсальна (B)',
  'Готівка (A)',
  'Готівка USD (B)',
  'Revolut',
];

const trees = {
  accounts: [
    {
      label: null,
      nodes: [
        {
          id: '1',
          label: 'MonoBank',
          folder: true,
          children: [
            { id: '11', label: 'Mono Black (A)' },
            { id: '12', label: 'Mono White (A)' },
            { id: '13', label: 'Mono USD (A)' },
          ],
        },
        ...accountNames.slice(3).map((label, i) => ({ id: String(20 + i), label })),
        { id: '30', label: 'Старий рахунок', retired: true },
      ],
    },
  ] satisfies CheckGroup[],
  categories: [
    {
      label: 'Витрати',
      nodes: [
        { id: '41', label: 'Продукти' },
        { id: '42', label: 'Електроніка' },
      ],
    },
    { label: 'Доходи', nodes: [{ id: '51', label: 'Зарплата' }] },
  ] satisfies CheckGroup[],
};

@Component({
  imports: [LedgerFilterPanel],
  template: `<ws-ledger-filter
    [filter]="filter()"
    [dimensions]="dimensions()"
    [trees]="trees"
    (filterChange)="changed($event)"
  />`,
})
class Host {
  readonly filter = signal<LedgerFilter>(emptyLedgerFilter);
  readonly dimensions = signal<readonly LedgerDimension[]>(AllDimensions);
  readonly trees = trees;
  readonly emitted: LedgerFilter[] = [];
  changed(filter: LedgerFilter): void {
    this.emitted.push(filter);
    this.filter.set(filter);
  }
}

describe('ws-ledger-filter', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;
  const root = () => fixture.nativeElement as HTMLElement;
  const last = () => host.emitted.at(-1)!;
  const settle = async () => {
    await TestBed.inject(ApplicationRef).whenStable();
    fixture.detectChanges();
  };
  const heads = () => Array.from(root().querySelectorAll<HTMLElement>('.filter-section-head'));
  const head = (title: string) =>
    heads().find((h) => h.querySelector('span')!.textContent!.trim() === title)!;
  /** The text as shown: the pieces of an element side by side get a space. */
  const text = (el: Element): string =>
    (el.children.length ? Array.from(el.children).map(text).join(' ') : (el.textContent ?? ''))
      .replace(/\s+/g, ' ')
      .trim();
  const rows = () => Array.from(root().querySelectorAll<HTMLElement>('.check-row'));
  const row = (label: string) => rows().find((r) => text(r).startsWith(label))!;
  const box = (label: string) => row(label).querySelector<HTMLInputElement>('input')!;
  const pick = async (el: HTMLInputElement) => {
    el.click();
    await settle();
  };
  const open = async (title: string) => {
    head(title).click();
    await settle();
  };
  const type = (input: HTMLInputElement, value: string, event = 'input') => {
    input.value = value;
    input.dispatchEvent(new Event(event, { bubbles: true }));
  };
  const button = (label: string) =>
    Array.from(root().querySelectorAll('button')).find((b) => text(b).startsWith(label))!;

  const show = async (filter: Partial<LedgerFilter> = {}) => {
    host.filter.set({ ...emptyLedgerFilter, ...filter });
    await settle();
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        {
          provide: TagsApi,
          useValue: {
            listTags: () =>
              of([
                {
                  key: 'trip',
                  values: [
                    { value: 'lviv', count: 12 },
                    { value: 'odesa', count: 7 },
                  ],
                },
              ]),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    document.body.append(root());
    await settle();
  });

  afterEach(() => {
    vi.useRealTimers();
    root().remove();
  });

  it('shows the sections in order, search and period open, the rest closed', () => {
    expect(root().querySelector('input[type="search"]')).toBeTruthy();
    expect(heads().map((h) => h.querySelector('span')!.textContent!.trim())).toEqual([
      'Період',
      'Тип',
      'Рахунки',
      'Категорії',
      'Активи',
      "Об'єкти",
      'Теги',
      'Сума',
    ]);
    expect(heads().map((h) => h.getAttribute('aria-expanded'))).toEqual([
      'true',
      'false',
      'false',
      'false',
      'false',
      'false',
      'false',
      'false',
    ]);
    expect(root().querySelector('.filter-panel-head h2')!.textContent).toBe('Фільтри');
  });

  it('offers only the sections the screen asks for', async () => {
    host.dimensions.set(['period', 'accounts']);
    await settle();
    expect(root().querySelector('input[type="search"]')).toBeNull();
    expect(heads().map((h) => h.querySelector('span')!.textContent!.trim())).toEqual([
      'Період',
      'Рахунки',
    ]);
  });

  it('opens the sections that have a value and shows how many', async () => {
    await show({ categories: ['42'], folders: ['1'], tags: [{ key: 'trip', value: null }] });
    expect(head('Категорії').getAttribute('aria-expanded')).toBe('true');
    expect(text(head('Категорії'))).toBe('Категорії 1');
    // A folder counts in the section whose tree holds it.
    expect(text(head('Рахунки'))).toBe('Рахунки 1');
    expect(text(head('Теги'))).toBe('Теги 1');
    expect(head('Тип').getAttribute('aria-expanded')).toBe('false');
    expect(text(head('Тип'))).toBe('Тип');
  });

  it('folds and unfolds a section', async () => {
    await open('Рахунки');
    expect(head('Рахунки').getAttribute('aria-expanded')).toBe('true');
    expect(row('MonoBank')).toBeTruthy();
    await open('Рахунки');
    expect(rows().some((r) => text(r).startsWith('MonoBank'))).toBe(false);
  });

  it('shows retired items marked and last, and groups the categories', async () => {
    await open('Рахунки');
    const accounts = rows().map(text);
    expect(accounts.at(-1)).toBe('Старий рахунок архів');
    await open('Категорії');
    expect(Array.from(root().querySelectorAll('.check-group')).map(text)).toEqual([
      'Витрати',
      'Доходи',
    ]);
  });

  it('checking a folder selects it and shows its items checked and not selectable', async () => {
    await open('Рахунки');
    await pick(box('MonoBank'));
    expect(last()).toEqual({ ...emptyLedgerFilter, folders: ['1'] });
    for (const name of ['Mono Black (A)', 'Mono White (A)', 'Mono USD (A)']) {
      expect(row(name).classList).toContain('is-inherited');
      expect(row(name).querySelector('.checkbox')!.classList).toContain('on');
      expect(box(name).disabled).toBe(true);
    }
    expect(text(head('Рахунки'))).toBe('Рахунки 1');
  });

  it('unchecking the folder frees its items', async () => {
    await show({ folders: ['1'] });
    await pick(box('MonoBank'));
    expect(last().folders).toEqual([]);
    expect(box('Mono Black (A)').disabled).toBe(false);
  });

  it('checking an item selects it in its dimension and keeps ids the tree does not know', async () => {
    await show({ accounts: ['999'] });
    await pick(box('Mono White (A)'));
    expect(last().accounts).toEqual(['999', '12']);
    await open('Категорії');
    await pick(box('Електроніка'));
    expect(last().categories).toEqual(['42']);
  });

  it('checking a folder drops the marks of what it covers', async () => {
    await show({ accounts: ['11', '20'] });
    await pick(box('MonoBank'));
    expect(last().accounts).toEqual(['20']);
    expect(last().folders).toEqual(['1']);
  });

  it('has a search field from nine items, which narrows the tree', async () => {
    await open('Категорії');
    expect(root().querySelector('[aria-label="Пошук категорії"]')).toBeNull();
    await open('Категорії');
    await open('Рахунки');
    const search = root().querySelector<HTMLInputElement>('[aria-label="Пошук рахунку"]')!;
    type(search, 'usd');
    await settle();
    expect(rows().map(text)).toEqual(['MonoBank', 'Mono USD (A)', 'Готівка USD (B)']);
    type(search, 'monobank');
    await settle();
    // A folder that matches shows everything in it.
    expect(rows().map(text)).toEqual([
      'MonoBank',
      'Mono Black (A)',
      'Mono White (A)',
      'Mono USD (A)',
    ]);
    type(search, 'zzz');
    await settle();
    expect(root().querySelector('.check-empty')!.textContent).toBe('Нічого не знайдено');
  });

  it('picks a preset period', async () => {
    const option = (name: string) =>
      Array.from(root().querySelectorAll<HTMLElement>('.period-opt')).find(
        (o) => text(o) === name,
      )!;
    expect(root().querySelectorAll('.period-opt').length).toBe(9);
    expect(Array.from(root().querySelectorAll<HTMLElement>('.period-opt')).map(text)).toEqual([
      'Сьогодні',
      'Цей тиждень',
      'Цей місяць',
      'Минулий місяць',
      '30 днів',
      '12 місяців',
      'Цей рік',
      'Минулий рік',
      'Свій період',
    ]);
    option('12 місяців').click();
    await settle();
    expect(last()).toEqual({ ...emptyLedgerFilter, period: 'last-12-months' });
    option('Цей місяць').click();
    await settle();
    expect(last()).toEqual({ ...emptyLedgerFilter, period: 'this-month' });
    expect(option('Цей місяць').getAttribute('aria-pressed')).toBe('true');
    expect(text(head('Період'))).toBe('Період 1');
  });

  it('takes a custom period with two dates', async () => {
    button('Свій період').click();
    await settle();
    expect(root().querySelector('.period-dates')).toBeTruthy();
    const from = root().querySelector<HTMLInputElement>('[id^="period-from"]')!;
    const to = root().querySelector<HTMLInputElement>('[id^="period-to"]')!;
    type(from, '2026-11-01', 'change');
    await settle();
    expect(last()).toMatchObject({ period: null, from: '2026-11-01', to: null });
    type(to, '2026-11-30', 'change');
    await settle();
    expect(last()).toMatchObject({ period: null, from: '2026-11-01', to: '2026-11-30' });
    expect(button('Свій період').getAttribute('aria-pressed')).toBe('true');
  });

  it('does not report a custom period that ends before it starts', async () => {
    await show({ from: '2026-11-10' });
    const count = host.emitted.length;
    type(root().querySelector<HTMLInputElement>('[id^="period-to"]')!, '2026-11-01', 'change');
    await settle();
    expect(host.emitted.length).toBe(count);
    expect(root().querySelector('.field-error')!.textContent).toBe('Початок пізніше за кінець');
  });

  it('applies the search 300 ms after typing stops', async () => {
    vi.useFakeTimers();
    const search = root().querySelector<HTMLInputElement>('input[type="search"]')!;
    type(search, 'кав');
    vi.advanceTimersByTime(200);
    type(search, 'кава');
    vi.advanceTimersByTime(299);
    expect(host.emitted).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(last()).toEqual({ ...emptyLedgerFilter, q: 'кава' });
  });

  it('applies a cleared search as no search', async () => {
    await show({ q: 'кава' });
    vi.useFakeTimers();
    const search = root().querySelector<HTMLInputElement>('input[type="search"]')!;
    expect(search.value).toBe('кава');
    type(search, '  ');
    vi.advanceTimersByTime(300);
    expect(last().q).toBeNull();
  });

  it('checks the kinds', async () => {
    await open('Тип');
    expect(rows().map(text)).toEqual([
      'Витрата',
      'Дохід',
      'Переказ',
      'Обмін',
      'Початковий баланс',
      'Інше',
    ]);
    await pick(box('Переказ'));
    await pick(box('Витрата'));
    expect(last().kinds).toEqual(['Transfer', 'Spending']);
  });

  it('reads the amount range, and holds back one that cannot be', async () => {
    await show({ amountMin: '1000' });
    vi.useFakeTimers();
    const min = root().querySelector<HTMLInputElement>('[id^="amount-min"]')!;
    const max = root().querySelector<HTMLInputElement>('[id^="amount-max"]')!;
    expect(min.value).toBe('1000');
    type(max, '5 000,5');
    vi.advanceTimersByTime(300);
    expect(last()).toMatchObject({ amountMin: '1000', amountMax: '5000.5' });
    fixture.detectChanges();
    const count = host.emitted.length;
    type(max, '500');
    vi.advanceTimersByTime(300);
    fixture.detectChanges();
    expect(host.emitted.length).toBe(count);
    expect(root().querySelector('.field-error')).toBeTruthy();
    type(max, '');
    vi.advanceTimersByTime(300);
    expect(last()).toMatchObject({ amountMin: '1000', amountMax: null });
  });

  it('adds a tag by key and value, and removes it', async () => {
    await open('Теги');
    button('Додати тег').click();
    await settle();
    const key = root().querySelector<HTMLInputElement>('#tag-filter-key')!;
    type(key, 'trip');
    await settle();
    Array.from(root().querySelectorAll<HTMLElement>('[role="option"]'))
      .find((o) => text(o) === 'lviv')!
      .click();
    await settle();
    expect(last().tags).toEqual([{ key: 'trip', value: 'lviv' }]);
    expect(root().querySelector('#tag-filter-key')).toBeNull();
    const chip = root().querySelector<HTMLElement>('.filter-chosen .filter-chip')!;
    expect(text(chip)).toBe('trip=lviv');
    chip.querySelector('button')!.click();
    await settle();
    expect(last().tags).toEqual([]);
  });

  it('stops adding at 50 ids of a section and says so; checked ones can still be unchecked', async () => {
    const ids = Array.from({ length: 50 }, (_, i) => String(1000 + i));
    await show({ accounts: ids });
    const unchecked = rows()
      .filter((r) => !r.classList.contains('is-folder'))
      .map((r) => r.querySelector<HTMLInputElement>('input')!)
      .filter((b) => !b.checked);
    expect(unchecked.length).toBeGreaterThan(0);
    expect(unchecked.every((b) => b.disabled)).toBe(true);
    expect(root().textContent).toContain('Можна вибрати до 50');
    // The categories section is its own dimension: it still takes values.
    await open('Категорії');
    expect(box('Продукти').disabled).toBe(false);
  });

  it('stops adding tags at 20 and says so', async () => {
    const tags = Array.from({ length: 20 }, (_, i) => ({ key: `k${i}`, value: 'v' }));
    await show({ tags });
    expect(button('Додати тег').disabled).toBe(true);
    expect(root().textContent).toContain('До 20 тегів');
    await show({ tags: tags.slice(1) });
    expect(button('Додати тег').disabled).toBe(false);
  });

  it('gives each panel its own ids for the date and amount fields', async () => {
    const second = TestBed.createComponent(Host);
    document.body.append(second.nativeElement);
    second.componentInstance.filter.set({
      ...emptyLedgerFilter,
      from: '2026-11-01',
      amountMin: '1',
    });
    host.filter.set({ ...emptyLedgerFilter, from: '2026-11-01', amountMin: '1' });
    await settle();
    second.detectChanges();
    await second.whenStable();
    const ids = [...Array.from(document.querySelectorAll('input[id]')).map((i) => i.id)].filter(
      (id) => /^(period|amount)-/.test(id),
    );
    expect(ids.length).toBeGreaterThanOrEqual(4);
    expect(new Set(ids).size).toBe(ids.length);
    second.nativeElement.remove();
  });

  it('shows «Скинути» only while a value is active, and clears everything', async () => {
    expect(button('Скинути')).toBeUndefined();
    await show({ period: 'this-year', accounts: ['11'], tags: [{ key: 'a', value: null }] });
    button('Скинути').click();
    await settle();
    expect(last()).toEqual(emptyLedgerFilter);
    expect(button('Скинути')).toBeUndefined();
  });
});
