import { Router } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, vi } from 'vitest';

import { SessionStore } from '../../core/auth/session';
import { EntriesStore } from '../../core/entries/entries-store';
import { SubjectsStore } from '../../core/subjects/subjects-store';
import { CardData } from './card-data';
import type { AccountView, AssetId, Card, SubjectView } from '../../api/generated';
import { account, accounts, folder } from '../../../testing/fake-api';
import { entry } from '../../../testing/entries-fixture';
import { subject, subjects } from '../../../testing/fake-subjects';
import {
  $,
  all,
  books,
  cardOf,
  cleanUp,
  entriesFilter,
  incomeExpenses,
  openWith,
  ratio,
  savedFilter,
  settle,
} from '../../../testing/home-fixture';

type Books = ReturnType<typeof books>;

const move = (
  b: Books,
  category: AccountView,
  amount: string,
  of?: SubjectView,
  assetId: AssetId = b.uah.id,
) => {
  const income = category.type === 'Income';
  return entry(
    [
      [assetId === b.uah.id ? b.monoBlack : b.bankUsd, assetId, income ? amount : `-${amount}`],
      [category, assetId, income ? `-${amount}` : amount, of],
    ],
    { datetime: '2026-12-05T10:00:00Z' },
  );
};

const click = async (el: HTMLElement): Promise<void> => {
  el.click();
  await settle();
};
const button = (label: string) =>
  all<HTMLButtonElement>('button').find((b) => b.textContent?.trim() === label)!;
const menu = async (trigger: string, item: string) => {
  await click($<HTMLButtonElement>(`button[aria-label="${trigger}"]`));
  await click(
    all<HTMLButtonElement>('.menu .menu-item').find((b) => b.textContent?.trim() === item)!,
  );
};
const edit = () => menu('Дії з дашбордом «Огляд»', 'Редагувати');
const setUp = (title: string) => menu(`Дії з карткою «${title}»`, 'Налаштувати');
const pickType = (name: string) =>
  click(all<HTMLButtonElement>('.dash-type').find((t) => t.textContent?.trim().startsWith(name))!);
const save = async () => {
  await click(button('Готово'));
  await click(button('Зберегти'));
};

const plain = (el: Element) => el.textContent!.replace(/\s+/g, ' ').trim();
const title = { title: 'Частка' };
const body = (name = 'Частка') => plain(cardOf(name).querySelector('.dash-card-body')!);
const percent = (name = 'Частка') => plain(cardOf(name).querySelector('.meter-percent')!);
const sums = (name = 'Частка') =>
  Array.from(cardOf(name).querySelectorAll('.meter-sums > div')).map(
    (row) => `${plain(row.querySelector('dt')!)} | ${plain(row.querySelector('dd')!)}`,
  );
const target = (name = 'Частка') => {
  const found = cardOf(name).querySelector('.meter-target');
  return found ? plain(found) : null;
};
const meter = (name = 'Частка') => cardOf(name).querySelector('.meter')!;

function world() {
  const b = books();
  b.state.entries = [];
  const must = folder('Обов’язкові', null, { kind: 'Expense' });
  const bills = account('Комунальні', 'Expense', { folder: must.id });
  const dividends = account('Дивіденди', 'Income');
  const invest = folder('Інвестиції', null, { kind: 'Subjects' });
  const funds = folder('Фонди', invest, { kind: 'Subjects' });
  const fund = subject('Фонд «Обрій»', { folder: funds.id, isActive: false });
  b.state.folders = [...b.state.folders, must, invest, funds];
  b.state.accounts = [...b.state.accounts, ...accounts(bills, dividends)];
  b.state.subjects = [...b.state.subjects, ...subjects(fund)];
  return { ...b, must, bills, dividends, invest, funds, fund };
}

type World = ReturnType<typeof world>;

const goal = (kind: 'AtMost' | 'AtLeast', percent: number) => ({ goal: { kind, percent } });

const coverage = (b: World, more: Parameters<typeof ratio>[0] = {}): Card =>
  ratio(
    {
      part: { show: 'Result', filter: entriesFilter({ folder: [b.invest.id] }) },
      whole: { show: 'Expenses', filter: entriesFilter() },
      withoutPartSubjects: true,
      ...more,
    },
    title,
  );

describe('«Співвідношення»', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-13T10:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    cleanUp();
  });

  it('Goal not to exceed', async () => {
    const b = world();
    b.state.entries.push(move(b, b.salary, '50000'), move(b, b.groceries, '41000'));
    await openWith(b, [ratio(goal('AtMost', 80), title)]);
    expect(percent()).toBe('82 %');
    expect(sums()).toEqual(['Витрати | 41 000,00 ₴', 'від Доходи | 50 000,00 ₴']);
    expect(target()).toBe('Ціль: не більше 80 %більше за ціль');
    expect(meter().classList).toContain('is-missed');
    expect(plain(cardOf('Частка').querySelector('.dash-period')!)).toContain('12 місяців');
    expect(cardOf('Частка').querySelector('.dash-links')).toBeNull();
  });

  it('Goal to reach', async () => {
    const b = world();
    b.state.entries.push(move(b, b.salary, '50000'), move(b, b.groceries, '41000'));
    await openWith(b, [ratio(goal('AtLeast', 80), title)]);
    expect(target()).toBe('Ціль: не менше 80 %ціль досягнуто');
    expect(meter().classList).toContain('is-met');
  });

  it('Without a goal', async () => {
    const b = world();
    b.state.entries.push(move(b, b.salary, '50000'), move(b, b.groceries, '67000'));
    await openWith(b, [ratio({}, title)]);
    expect(percent()).toBe('134 %');
    expect(target()).toBeNull();
    expect(meter().className).toBe('meter');
  });

  it('leaves the expenses of the subjects of the income out, sub-folders and archived ones too', async () => {
    const b = world();
    b.state.entries.push(
      move(b, b.dividends, '10000', b.fund),
      move(b, b.commission, '1800', b.fund),
      move(b, b.groceries, '20000'),
    );
    await openWith(b, [coverage(b)]);
    expect(percent()).toBe('41 %');
    expect(sums()).toEqual([
      "РезультатОб'єкти: Інвестиції | 8 200,00 ₴",
      'від Витрати | 20 000,00 ₴',
    ]);
    expect(body()).toContain(
      "Без 1 800,00 ₴ витрат цих об'єктів: їх уже віднято в чистому доході.",
    );
    expect(b.state.analytics).toHaveLength(2);
  });

  it('counts them without the setting', async () => {
    const b = world();
    b.state.entries.push(
      move(b, b.dividends, '10000', b.fund),
      move(b, b.commission, '1800', b.fund),
      move(b, b.groceries, '20000'),
    );
    await openWith(b, [coverage(b, { withoutPartSubjects: false })]);
    expect(percent()).toBe('38 %');
    expect(sums()[1]).toBe('від Витрати | 21 800,00 ₴');
    expect(body()).not.toContain('Без 1');
  });

  it('says only what is left out when the income is narrowed by more than subjects', async () => {
    const b = world();
    b.state.entries.push(
      move(b, b.dividends, '10000', b.fund),
      move(b, b.commission, '1800', b.fund),
      move(b, b.groceries, '20000'),
    );
    const filter = entriesFilter({ folder: [b.invest.id], category: [b.dividends.id] });
    await openWith(b, [coverage(b, { part: { show: 'Result', filter } })]);
    expect(body()).toContain("Без 1 800,00 ₴ витрат цих об'єктів.");
    expect(body()).not.toContain('віднято');
  });

  it('says the second sum is below zero', async () => {
    const b = world();
    const returned = entry(
      [
        [b.monoBlack, b.uah.id, '-500'],
        [b.salary, b.uah.id, '500'],
      ],
      { datetime: '2026-12-05T10:00:00Z' },
    );
    b.state.entries.push(returned, move(b, b.groceries, '3000'));
    await openWith(b, [ratio({}, title)]);
    expect(percent()).toBe('—');
    expect(body()).toContain('Друга сума нижче нуля, тож відсоток не рахується.');
    expect(body()).not.toContain('немає доходів');
  });

  const write = async () => {
    TestBed.inject(EntriesStore).written.update((n) => n + 1);
    await settle();
  };

  it('loads a subject another member added', async () => {
    const b = world();
    b.state.entries.push(move(b, b.dividends, '10000', b.fund), move(b, b.groceries, '20000'));
    await openWith(b, [coverage(b)]);
    const added = subject('Фонд «Крок»', { folder: b.funds.id });
    b.state.subjects = [...b.state.subjects, ...subjects(added)];
    b.state.entries.push(move(b, b.groceries, '500', added));
    await write();
    expect(sums()[1]).toBe('від Витрати | 20 000,00 ₴');
    expect(body()).toContain("Без 500,00 ₴ витрат цих об'єктів");
  });

  it('loads the subjects once for one it cannot find', async () => {
    const b = world();
    b.state.entries.push(move(b, b.dividends, '10000', b.fund), move(b, b.groceries, '20000'));
    await openWith(b, [coverage(b)]);
    const reload = vi.spyOn(TestBed.inject(SubjectsStore), 'reload');
    b.state.entries.push(move(b, b.groceries, '500', subject('Фонд «Крок»')));
    await write();
    await write();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('loads the subjects again when Home is entered', async () => {
    const b = world();
    await openWith(b, [coverage(b)]);
    const reload = vi.spyOn(TestBed.inject(SubjectsStore), 'reload');
    const data = TestBed.inject(CardData);
    data.enter(TestBed.inject(SessionStore).session()?.walletId ?? null);
    data.ensureLedger();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('Sum without a price', async () => {
    const b = world();
    b.state.entries.push(
      move(b, b.salary, '10000'),
      move(b, b.groceries, '3000'),
      move(b, b.groceries, '2', undefined, b.usd.id),
    );
    await openWith(b, [ratio({}, title)]);
    expect(percent()).toBe('30 %');
    expect(body()).toContain('не все враховано');
    expect(body()).toContain('Не враховано витрати: 2,00 $');
    expect(body()).toContain('вказати ціну');
  });

  it('Only without a price', async () => {
    const b = world();
    b.state.entries.push(move(b, b.salary, '2', undefined, b.usd.id), move(b, b.groceries, '3000'));
    await openWith(b, [ratio({}, title)]);
    expect(percent()).toBe('—');
    expect(sums()).toEqual(['Витрати | 3 000,00 ₴', 'від Доходи | —']);
    expect(body()).toContain('Не враховано доходи: 2,00 $');
    expect(body()).toContain('складається лише з того, що не має ціни');
    expect(body()).not.toContain('не все враховано');
  });

  it('No sums at all', async () => {
    const b = world();
    await openWith(b, [ratio(goal('AtMost', 80), title)]);
    expect(body()).toContain('За цей період немає доходів і витрат.');
    expect(cardOf('Частка').querySelector('.meter')).toBeNull();
  });

  it('Subjects that no longer exist', async () => {
    const b = world();
    b.state.entries.push(move(b, b.groceries, '3000'));
    await openWith(b, [
      ratio({ part: { show: 'Result', filter: entriesFilter({ folder: ['999'] }) } }, title),
    ]);
    expect(body()).toContain('Частини вибраного у фільтрі більше немає');
    expect(cardOf('Частка').querySelector('.meter')).toBeNull();
    expect(button('Налаштувати')).toBeDefined();
  });

  it('Ratio without a currency', async () => {
    const b = world();
    b.state.displayAsset = null;
    await openWith(b, [ratio({}, title)]);
    expect(body()).toContain('Виберіть валюту, і суми складуться разом.');
    expect(button('Вибрати валюту')).toBeDefined();
    expect(b.state.analytics ?? []).toEqual([]);
  });

  it('From a sum to the analytics', async () => {
    const b = world();
    b.state.entries.push(
      entry(
        [
          [b.monoBlack, b.uah.id, '-700'],
          [b.bills, b.uah.id, '700'],
        ],
        { datetime: '2026-11-05T10:00:00Z' },
      ),
    );
    await openWith(b, [
      ratio(
        {
          period: 'last-month',
          whole: { show: 'Expenses', filter: entriesFilter({ folder: [b.must.id] }) },
        },
        title,
      ),
    ]);
    const link = Array.from(
      cardOf('Частка').querySelectorAll<HTMLAnchorElement>('a.meter-name'),
    )[1]!;
    const query = new URLSearchParams(link.getAttribute('href')!.split('?')[1]);
    expect(link.getAttribute('href')).toContain('/analytics?');
    expect([
      query.get('period'),
      query.getAll('folder'),
      query.get('in'),
      query.get('compare'),
    ]).toEqual(['last-month', [b.must.id], b.uah.id, 'none']);
    await click(link);
    expect(TestBed.inject(Router).url).toContain('/analytics?');
    expect(plain(document.querySelector('main')!)).toContain('700,00');
  });

  it('One of the sums fails', async () => {
    const b = world();
    b.state.entries.push(move(b, b.dividends, '100', b.fund), move(b, b.groceries, '200'));
    b.state.failing = ['GET /api/analytics/subjects'];
    await openWith(b, [coverage(b)]);
    expect(body()).toContain('Спробувати ще раз');
    expect(cardOf('Частка').querySelector('.meter')).toBeNull();
    b.state.failing = [];
    await click(button('Спробувати ще раз'));
    expect(percent()).toBe('50 %');
  });

  it('Ratio follows the dashboard', async () => {
    const b = world();
    b.state.rates = { [b.uah.id]: '0.025' };
    b.state.entries.push(
      entry(
        [
          [b.monoBlack, b.uah.id, '-4000'],
          [b.groceries, b.uah.id, '4000'],
        ],
        { datetime: '2025-06-05T10:00:00Z' },
      ),
      entry(
        [
          [b.monoBlack, b.uah.id, '8000'],
          [b.salary, b.uah.id, '-8000'],
        ],
        { datetime: '2025-06-05T10:00:00Z' },
      ),
    );
    await openWith(b, [ratio({}, title)], `/home?period=last-year&in=${b.usd.id}`);
    expect(plain(cardOf('Частка').querySelector('.dash-period')!)).toContain('Минулий рік');
    expect(percent()).toBe('50 %');
    expect(sums()).toEqual(['Витрати | 100,00 $', 'від Доходи | 200,00 $']);
  });
});

describe('Setting up «Співвідношення»', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-13T10:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    cleanUp();
  });

  const heads = () => all('.ratio-sum-head').map((h) => h.getAttribute('aria-expanded'));
  const headOf = (i: number) => plain(all('.ratio-sum-head > span')[i]!);
  const set = (name: string) =>
    click(
      all<HTMLButtonElement>('.dash-type').find((t) => t.querySelector('b')!.textContent === name)!,
    );
  const unfold = (i: number) => click(all('.ratio-sum-head')[i]!);
  const section = (sum: number, name: string) =>
    Array.from(
      all('.ratio-sum')[sum]!.querySelectorAll<HTMLButtonElement>('.filter-section-head'),
    ).find((h) => plain(h).startsWith(name))!;
  const check = (sum: number, name: string) =>
    click(
      Array.from(all('.ratio-sum')[sum]!.querySelectorAll<HTMLElement>('.check-row'))
        .find((r) => plain(r) === name)!
        .querySelector('input')!,
    );
  const type = async (selector: string, value: string) => {
    const input = $<HTMLInputElement>(selector);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  };
  const choose = async (selector: string, value: string) => {
    const select = $<HTMLSelectElement>(selector);
    select.value = value;
    select.dispatchEvent(new Event('input'));
    select.dispatchEvent(new Event('change'));
    await settle();
  };
  const notes = () => all('.ratio-sum [role="status"] p').map(plain);
  const stored = (b: World) => b.state.dashboards![0]!.cards[0]!;

  it('Expenses of income from the ready set', async () => {
    const b = world();
    b.state.entries.push(move(b, b.salary, '50000'), move(b, b.groceries, '41000'));
    await openWith(b, []);
    await edit();
    await click(button('Додати картку'));
    await pickType('Співвідношення');
    expect(heads()).toEqual(['true', 'false']);
    expect($<HTMLSelectElement>('#card-width').value).toBe('4');
    expect($<HTMLSelectElement>('#card-height').value).toBe('4');
    expect($<HTMLSelectElement>('#card-goal').value).toBe('');
    expect($<HTMLInputElement>('#card-title').value).toBe('Витрати від доходів');
    expect($('.dash-editor-form').textContent).toContain(
      'Нерозібрані операції не входять у жодну із сум.',
    );
    expect(all('.dash-preview a')).toHaveLength(0);
    await pickType('Баланси');
    expect($<HTMLInputElement>('#card-title').value).toBe('');
    await pickType('Співвідношення');
    await save();
    expect(stored(b)).toMatchObject({
      title: 'Витрати від доходів',
      width: 4,
      height: 4,
      content: {
        type: 'Ratio',
        part: { show: 'Expenses' },
        whole: { show: 'Income' },
        period: 'last-12-months',
      },
    });
    for (const key of ['currency', 'goal', 'withoutPartSubjects', 'ownPeriod'])
      expect(stored(b).content).not.toHaveProperty(key);
    expect(percent('Витрати від доходів')).toBe('82 %');
  });

  it('Coverage from the ready set', async () => {
    const b = world();
    b.state.entries.push(
      move(b, b.dividends, '6000', b.fund),
      move(b, b.commission, '1000', b.fund),
      move(b, b.bills, '20000'),
    );
    await openWith(b, []);
    await edit();
    await click(button('Додати картку'));
    await pickType('Співвідношення');
    await set('Покриття витрат доходом');
    expect($<HTMLInputElement>('#card-title').value).toBe('Покриття витрат доходом');
    expect($('.dash-editor-form').textContent).toContain(
      'Поки що рахується результат усього гаманця.',
    );
    expect(headOf(0)).toBe('Чистий дохід');
    await unfold(0);
    await click(button("Вибрати об'єкти доходу"));
    expect(heads()[0]).toBe('true');
    expect(section(0, "Об'єкти").getAttribute('aria-expanded')).toBe('true');
    await check(0, 'Інвестиції');
    expect($('.dash-editor-form').textContent).not.toContain('усього гаманця');
    expect(headOf(0)).toBe("Чистий дохід · Об'єкти: Інвестиції");
    await unfold(1);
    await click(section(1, 'Категорії'));
    await check(1, 'Обов’язкові');
    expect($('.dash-editor-form').textContent).toContain("Без витрат об'єктів першої суми");
    await choose('#card-goal', 'AtLeast');
    await click(button('Готово'));
    expect(all('[role="alert"]').map(plain)).toContain('Заповніть це поле.');
    await type('#card-goal-percent', '50');
    await save();
    expect(stored(b).content).toMatchObject({
      part: { show: 'Result', name: 'Чистий дохід', filter: { folder: [b.invest.id] } },
      whole: { show: 'Expenses', filter: { folder: [b.must.id] } },
      withoutPartSubjects: true,
      goal: { kind: 'AtLeast', percent: 50 },
    });
    expect(percent('Покриття витрат доходом')).toBe('25 %');
    cleanUp();
    TestBed.resetTestingModule();
    await openWith(b, [stored(b)]);
    expect(percent('Покриття витрат доходом')).toBe('25 %');
  });

  it('Changing a set-up card', async () => {
    const b = world();
    await openWith(b, [
      ratio(
        { part: { show: 'Expenses', filter: entriesFilter({ account: [b.monoBlack.id] }) } },
        { title: 'Моя ціль' },
      ),
    ]);
    await edit();
    await setUp('Моя ціль');
    await set('Покриття витрат доходом');
    await save();
    expect(stored(b)).toMatchObject({
      title: 'Моя ціль',
      content: {
        part: { show: 'Result', name: 'Чистий дохід', filter: { account: [] } },
        whole: { show: 'Expenses', filter: { account: [] } },
        period: 'last-12-months',
        withoutPartSubjects: true,
      },
    });
  });

  it('From income and expenses to a ratio', async () => {
    const b = world();
    await openWith(b, [
      incomeExpenses(
        {
          currency: b.usd.id,
          filter: savedFilter({ period: 'last-month', account: [b.monoBlack.id] }),
        },
        title,
      ),
    ]);
    await edit();
    await setUp('Частка');
    await pickType('Співвідношення');
    await save();
    const filter = { account: [b.monoBlack.id] };
    expect(stored(b).content).toMatchObject({
      type: 'Ratio',
      period: 'last-month',
      currency: b.usd.id,
      part: { filter },
      whole: { filter },
    });
    expect(stored(b).title).toBe('Частка');
    await edit();
    await setUp('Частка');
    await pickType('Витрати й доходи');
    await save();
    expect(stored(b).content).toMatchObject({
      type: 'IncomeExpenses',
      currency: b.usd.id,
      filter: { period: 'last-month', ...filter },
    });
  });

  it('Coverage of one side', async () => {
    const b = world();
    await openWith(b, [ratio({ part: { show: 'Result', filter: entriesFilter() } }, title)]);
    await edit();
    await setUp('Частка');
    expect(notes()).toEqual([]);
    await click(section(0, 'Категорії'));
    await check(0, 'Дивіденди');
    expect(notes()).toEqual(['Через вибрані категорії витрати в цій сумі не враховано.']);
    await save();
    expect(stored(b).content).toMatchObject({ part: { filter: { category: [b.dividends.id] } } });
  });

  it('keeps the preview while the goal is typed wrong', async () => {
    const b = world();
    b.state.entries.push(move(b, b.salary, '50000'), move(b, b.groceries, '41000'));
    await openWith(b, [ratio(goal('AtMost', 80), title)]);
    await edit();
    await setUp('Частка');
    for (const typed of ['80%', '12,5', '']) {
      await type('#card-goal-percent', typed);
      expect(plain($('.dash-preview .meter-percent'))).toBe('82 %');
      expect($('.dash-preview').querySelector('.meter-target')).toBeNull();
    }
    await type('#card-goal-percent', '80%');
    await click(button('Готово'));
    expect(all('[role="alert"]')).toHaveLength(1);
  });

  it('keeps a typed amount range of a folded section, and opens it on «Готово»', async () => {
    const b = world();
    await openWith(b, [ratio({}, title)]);
    await edit();
    await setUp('Частка');
    await click(section(0, 'Сума'));
    await type('.ratio-sum input[inputmode="decimal"]', 'багато');
    $('.ratio-sum input[inputmode="decimal"]').dispatchEvent(new Event('change'));
    await settle();
    await unfold(0);
    expect(heads()[0]).toBe('false');
    expect($('.ratio-sum-body').hidden).toBe(true);
    await click(button('Готово'));
    expect(heads()[0]).toBe('true');
    expect($<HTMLInputElement>('.ratio-sum input[inputmode="decimal"]').value).toBe('багато');
    expect(all('[role="alert"]').length).toBeGreaterThan(0);
    expect(all('.ratio-sum-head')).toHaveLength(2);
  });

  it('does not open «Об’єкти» again after the type is switched away and back', async () => {
    const b = world();
    await openWith(b, [ratio({}, title)]);
    await edit();
    await setUp('Частка');
    await set('Покриття витрат доходом');
    await click(button("Вибрати об'єкти доходу"));
    await pickType('Баланси');
    await pickType('Співвідношення');
    expect(section(0, "Об'єкти").getAttribute('aria-expanded')).toBe('false');
  });

  it('shows the hint of the own expenses only when subjects alone narrow the income', async () => {
    const b = world();
    await openWith(b, [coverage(b)]);
    await edit();
    await setUp('Частка');
    await unfold(1);
    const text = () => $('.dash-editor-form').textContent;
    expect(text()).toContain('тож двічі вони не рахуються');
    await click(section(0, 'Категорії'));
    await check(0, 'Дивіденди');
    expect(text()).toContain("Без витрат об'єктів першої суми");
    expect(text()).not.toContain('тож двічі вони не рахуються');
  });

  it('refuses a goal out of range and a long name, and opens the folded section', async () => {
    const b = world();
    await openWith(b, [
      ratio(
        {
          whole: { show: 'Income', filter: entriesFilter(), name: 'а'.repeat(65) },
          ...goal('AtMost', 1001),
        },
        title,
      ),
    ]);
    await edit();
    await setUp('Частка');
    await click(button('Готово'));
    expect(heads()).toEqual(['true', 'true']);
    expect(all('[role="alert"]')).toHaveLength(2);
  });
});
