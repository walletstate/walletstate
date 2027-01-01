import { LiveAnnouncer } from '@angular/cdk/a11y';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import type { Card } from '../../api/generated';
import { UnsavedChanges } from '../../core/page/unsaved-changes';
import {
  $,
  all,
  balances,
  books,
  cleanUp,
  dashboard,
  netWorth,
  openWith,
  placeholder,
  settle,
  startApp,
  text,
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

const cardMenu = (title: string, item: string) => menu(`Дії з карткою «${title}»`, item);
const edit = () => menu('Дії з дашбордом «Огляд»', 'Редагувати');
const titles = () => text(all('ws-dash-card h3'));

async function twoCards() {
  const b = books();
  const cards = [
    netWorth({ currencies: [b.uah.id] }, { title: 'Чиста вартість' }),
    balances({ folders: [b.banks.id] }, { title: 'Баланси' }),
  ];
  const { dashboard: d } = await openWith(b, cards);
  return { b, d };
}

describe('editing a dashboard', () => {
  afterEach(cleanUp);

  it('Rearranging by keyboard: «Перемістити раніше» moves a card, announces it and saves', async () => {
    const { b } = await twoCards();
    const announced = vi.spyOn(TestBed.inject(LiveAnnouncer), 'announce');
    await edit();
    await cardMenu('Баланси', 'Перемістити раніше');
    expect(titles()).toEqual(['Баланси', 'Чиста вартість']);
    expect(announced).toHaveBeenCalledWith('«Баланси» переміщено на позицію 1 з 2');
    expect(b.state.dashboards![0]!.cards.map((c) => c.title)).toEqual([
      'Чиста вартість',
      'Баланси',
    ]);
    await click(button('Зберегти'));
    expect(b.state.dashboards![0]).toMatchObject({ version: 2 });
    expect(b.state.dashboards![0]!.cards.map((c) => c.title)).toEqual([
      'Баланси',
      'Чиста вартість',
    ]);
    expect(all('.dash-edit')).toHaveLength(0);
    expect(titles()).toEqual(['Баланси', 'Чиста вартість']);
  });

  it('cannot move the first card earlier or the last one later', async () => {
    await twoCards();
    await edit();
    await click($('button[aria-label="Дії з карткою «Чиста вартість»"]'));
    const item = (label: string) =>
      all<HTMLButtonElement>('.menu .menu-item').find((b) => b.textContent?.trim() === label)!;
    expect(item('Перемістити раніше').getAttribute('aria-disabled')).toBe('true');
    expect(item('Перемістити далі').getAttribute('aria-disabled')).not.toBe('true');
  });

  it('resizes a card from its menu in the steps of the grid, and announces it', async () => {
    const { b } = await twoCards();
    const announced = vi.spyOn(TestBed.inject(LiveAnnouncer), 'announce');
    await edit();
    await cardMenu('Чиста вартість', 'Ширше');
    expect(all('ws-dash-card')[0]!.classList.contains('dash-w-6')).toBe(true);
    expect(announced).toHaveBeenCalledWith('«Чиста вартість»: ширина 6 з 12, висота 2');
    await cardMenu('Чиста вартість', 'Вище');
    await click(button('Зберегти'));
    expect(b.state.dashboards![0]!.cards[0]).toMatchObject({ width: 6, height: 3 });
  });

  it('Cancelling: a removed card comes back and nothing is stored', async () => {
    const { b } = await twoCards();
    await edit();
    await cardMenu('Баланси', 'Прибрати');
    expect(titles()).toEqual(['Чиста вартість']);
    await click(button('Скасувати'));
    expect(titles()).toEqual(['Чиста вартість', 'Баланси']);
    expect(b.state.dashboards![0]).toMatchObject({ version: 1 });
    expect(b.state.dashboards![0]!.cards).toHaveLength(2);
    expect(b.state.calls.filter((c) => c.startsWith('PUT '))).toEqual([]);
  });

  it('renames the dashboard', async () => {
    const { b } = await twoCards();
    await edit();
    const input = $<HTMLInputElement>('.dash-edit input');
    input.value = 'Мій огляд';
    input.dispatchEvent(new Event('input'));
    await settle();
    await click(button('Зберегти'));
    expect(b.state.dashboards![0]!.name).toBe('Мій огляд');
    expect($('.dash-bar h2').textContent).toBe('Мій огляд');
  });

  it('does not save a blank name', async () => {
    const { b } = await twoCards();
    await edit();
    const input = $<HTMLInputElement>('.dash-edit input');
    input.value = '  ';
    input.dispatchEvent(new Event('input'));
    await settle();
    await click(button('Зберегти'));
    expect($('.dash-edit .form-error').textContent).toContain('Введіть назву.');
    expect(b.state.calls.filter((c) => c.startsWith('PUT '))).toEqual([]);
  });

  it('Leaving with unsaved changes: asks, and staying keeps the changes', async () => {
    const { b } = await twoCards();
    await edit();
    await cardMenu('Баланси', 'Прибрати');
    const router = TestBed.inject(Router);
    // A navigation held by the guard keeps the app from settling, so these steps wait by the clock.
    const pause = () => new Promise((resolve) => setTimeout(resolve, 60));
    let leaving = router.navigateByUrl('/entries');
    await pause();
    expect($('.cdk-dialog-container').textContent).toContain('Вийти без збереження?');
    button('Залишитись').click();
    await leaving;
    await settle();
    expect(router.url).toBe('/home');
    expect(titles()).toEqual(['Чиста вартість']);
    expect(b.state.calls.filter((c) => c.startsWith('PUT '))).toEqual([]);
    leaving = router.navigateByUrl('/entries');
    await pause();
    button('Вийти').click();
    await leaving;
    await settle();
    expect(router.url).toBe('/entries');
  });

  it('leaves without asking when nothing changed', async () => {
    await twoCards();
    await edit();
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/entries');
    await settle();
    expect(router.url).toBe('/entries');
    expect(all('.cdk-dialog-container')).toHaveLength(0);
  });

  it('asks the wallet switcher too while there are unsaved changes', async () => {
    await twoCards();
    await edit();
    await cardMenu('Баланси', 'Прибрати');
    const left = TestBed.inject(UnsavedChanges).canLeave();
    await settle();
    expect($('.cdk-dialog-container').textContent).toContain('Вийти без збереження?');
    await click(button('Вийти'));
    expect(await left).toBe(true);
  });

  it("Conflict on saving: keeps the member's cards and offers the other version", async () => {
    const { b, d } = await twoCards();
    await edit();
    await cardMenu('Баланси', 'Прибрати');
    const theirs: Card = netWorth({}, { title: 'Чужа картка' });
    b.state.dashboards = [{ ...d, version: 2, cards: [theirs] }];
    await click(button('Зберегти'));
    expect($('.dash-edit .callout').textContent?.replace(/\s+/g, ' ')).toContain(
      'Цей дашборд щойно змінив інший учасник. Ваші зміни ще на екрані',
    );
    expect(titles()).toEqual(['Чиста вартість']);
    expect(b.state.dashboards![0]!.cards.map((c) => c.title)).toEqual(['Чужа картка']);
    await click(button('Завантажити нову версію'));
    expect(titles()).toEqual(['Чужа картка']);
    expect(all('.dash-edit .callout')).toHaveLength(0);
    expect(all('.dash-edit')).toHaveLength(1);
  });

  it('Deleted meanwhile: says so and saves the draft as a new dashboard', async () => {
    const { b } = await twoCards();
    await edit();
    await cardMenu('Баланси', 'Прибрати');
    b.state.dashboards = [];
    await click(button('Зберегти'));
    expect($('.dash-edit .callout').textContent).toContain('видалили');
    expect($('.dash-edit .callout').textContent).not.toContain('до нього не потраплять');
    expect(titles()).toEqual(['Чиста вартість']);
    await click(button('Зберегти як новий'));
    expect(b.state.dashboards).toHaveLength(1);
    expect(b.state.dashboards![0]).toMatchObject({ name: 'Огляд', version: 1 });
    expect(b.state.dashboards![0]!.cards.map((c) => c.title)).toEqual(['Чиста вартість']);
    expect(TestBed.inject(Router).url).toBe(`/home/${b.state.dashboards![0]!.id}`);
    expect(all('.dash-edit')).toHaveLength(0);
  });

  it('keeps a card of a type it does not know unchanged on save', async () => {
    const b = books();
    const unknown = {
      width: 12,
      height: 2,
      content: { type: 'Sparkline', series: [1, 2] },
    } as never;
    await openWith(b, [unknown, netWorth({}, { title: 'Чиста вартість' })]);
    await edit();
    await cardMenu('Чиста вартість', 'Перемістити раніше');
    expect(all('ws-dash-card')[0]!.querySelector('h3')!.textContent).toBe('Чиста вартість');
    await click(button('Зберегти'));
    expect(b.state.dashboards![0]!.cards[1]).toEqual(unknown);
    expect(b.state.dashboards![0]!.cards).toHaveLength(2);
  });

  it('Rearranging around the placeholder: it is sent back with its place, wherever it stands', async () => {
    const b = books();
    const kept = placeholder(1, 'Sparkline', { title: 'Ряд' });
    await openWith(b, [netWorth({}, { title: 'Чиста вартість' }), kept]);
    await edit();
    await click($('button[aria-label="Дії з карткою «Ряд»"]'));
    expect(text(all('.menu .menu-item'))).toEqual([
      'Перемістити раніше',
      'Перемістити далі',
      'Прибрати',
    ]);
    await click(
      all<HTMLButtonElement>('.menu .menu-item').find((i) =>
        i.textContent?.includes('Перемістити раніше'),
      )!,
    );
    await click(button('Зберегти'));
    expect(b.state.dashboards![0]!.cards[0]).toEqual(kept);
    expect(titles()).toEqual(['Ряд', 'Чиста вартість']);
  });

  it('Deleted dashboard with a placeholder: says it will be left out and saves the others', async () => {
    const b = books();
    await openWith(b, [
      netWorth({}, { title: 'Чиста вартість' }),
      placeholder(1, 'Sparkline', { title: 'Ряд' }),
    ]);
    await edit();
    await cardMenu('Чиста вартість', 'Ширше');
    b.state.dashboards = [];
    await click(button('Зберегти'));
    expect($('.dash-edit .callout').textContent!.replace(/\s+/g, ' ')).toContain(
      'редагували. Ваші зміни ще на екрані. Можна зберегти його як новий дашборд. Картки, які ця версія не може показати, до нього не потраплять.',
    );
    await click(button('Зберегти як новий'));
    expect(b.state.dashboards![0]!.cards.map((c) => c.title)).toEqual(['Чиста вартість']);
  });

  it('offers a card of an unknown type only moving and removing', async () => {
    const b = books();
    const unknown = { width: 12, height: 2, content: { type: 'Sparkline' } } as never;
    await openWith(b, [unknown]);
    await edit();
    await click($('button[aria-label="Дії з карткою «Картка нового типу»"]'));
    expect(text(all('.menu .menu-item'))).toEqual([
      'Перемістити раніше',
      'Перемістити далі',
      'Прибрати',
    ]);
  });

  it('Adding a card: the preview shows both totals while choosing, and the card goes last', async () => {
    const { b } = await twoCards();
    await edit();
    await click(button('Додати картку'));
    const dialogEl = () => $('.cdk-dialog-container');
    expect(text(all('.dash-type b'))).toEqual([
      'Чиста вартість',
      'Чиста вартість у часі',
      'Баланси',
      'Розподіл балансу',
      'Витрати й доходи',
      'Витрати й доходи в часі',
      'Топ категорій',
      'Рух коштів',
      'Співвідношення',
      'Операції',
      'Нерозібране',
      'Найближчі виплати',
    ]);
    expect($('.dash-type[aria-checked="true"]').textContent).toContain('Чиста вартість');

    const row = all<HTMLLabelElement>('.cdk-dialog-container .check-row').find(
      (l) => l.textContent?.trim() === 'Банки',
    )!;
    await click(row.querySelector('input')!);
    expect(dialogEl().textContent).toContain('Вибрано папок: 1, рахунків: 0.');

    for (const currency of ['UAH · Гривня', 'USD · Долар США']) {
      await click(button('Додати валюту'));
      await click(
        all<HTMLButtonElement>('.menu .menu-item').find((m) => m.textContent?.trim() === currency)!,
      );
    }
    expect(text(all('.filter-chip'))).toEqual(['UAH', 'USD']);
    expect(text(all('.dash-preview .amount'))).toEqual(['9 150,00 ₴', '220,49 $']);

    const title = $<HTMLInputElement>('#card-title');
    title.value = 'Готівка й банки';
    title.dispatchEvent(new Event('input'));
    await settle();
    await click(button('Готово'));
    expect(all('.cdk-dialog-container')).toHaveLength(0);
    expect(titles()).toEqual(['Чиста вартість', 'Баланси', 'Готівка й банки']);

    await click(button('Зберегти'));
    expect(b.state.dashboards![0]!.cards[2]).toEqual({
      title: 'Готівка й банки',
      width: 4,
      height: 2,
      content: {
        type: 'NetWorth',
        accounts: [],
        folders: [b.banks.id],
        currencies: [b.uah.id, b.usd.id],
      },
    });
  });

  it('changing the type keeps the accounts, folders, title and size', async () => {
    const { b } = await twoCards();
    await edit();
    await click(button('Додати картку'));
    const row = all<HTMLLabelElement>('.cdk-dialog-container .check-row').find(
      (l) => l.textContent?.trim() === 'Банки',
    )!;
    await click(row.querySelector('input')!);
    const title = $<HTMLInputElement>('#card-title');
    title.value = 'Моє';
    title.dispatchEvent(new Event('input'));
    await settle();
    const width = $<HTMLSelectElement>('#card-width');
    width.value = '8';
    width.dispatchEvent(new Event('input'));
    await settle();
    await click(
      all<HTMLButtonElement>('.dash-type').find((t) => t.textContent?.includes('Баланси'))!,
    );
    expect($('.dash-type[aria-checked="true"]').textContent).toContain('Баланси');
    expect($<HTMLInputElement>('#card-title').value).toBe('Моє');
    expect($<HTMLSelectElement>('#card-width').value).toBe('8');
    expect(text(all('.dash-preview .dash-line-name'))).toEqual(['Банки']);
    await click(button('Готово'));
    await click(button('Зберегти'));
    expect(b.state.dashboards![0]!.cards[2]).toMatchObject({
      title: 'Моє',
      width: 8,
      content: { type: 'Balances', folders: [b.banks.id] },
    });
  });

  it('sets up an existing card from its menu, with its settings in the editor', async () => {
    const { b } = await twoCards();
    await edit();
    await cardMenu('Баланси', 'Налаштувати');
    expect($('.dash-type[aria-checked="true"]').textContent).toContain('Баланси');
    expect($<HTMLInputElement>('#card-title').value).toBe('Баланси');
    const row = all<HTMLLabelElement>('.cdk-dialog-container .check-row').find(
      (l) => l.textContent?.trim() === 'Банки',
    )!;
    expect(row.querySelector('input')!.checked).toBe(true);
    const currency = $<HTMLSelectElement>('#card-currency');
    currency.value = b.uah.id;
    currency.dispatchEvent(new Event('input'));
    await settle();
    await click(button('Готово'));
    await click(button('Зберегти'));
    expect(b.state.dashboards![0]!.cards[1]!.content).toMatchObject({
      type: 'Balances',
      currency: b.uah.id,
    });
  });

  it('a card whose accounts are gone offers «Налаштувати», which opens the editor', async () => {
    const b = books();
    const gone = '99999' as typeof b.banks.id;
    await openWith(b, [netWorth({ folders: [gone] }, { title: 'Старі картки' })]);
    await click(button('Налаштувати'));
    expect(all('.dash-edit')).toHaveLength(1);
    expect($('.cdk-dialog-container h2').textContent).toBe('Налаштування картки');
  });

  it('a dashboard without cards offers «Додати картку»', async () => {
    const b = books();
    b.state.dashboards = [dashboard('Огляд')];
    await startApp(b.state, '/home');
    await click(button('Додати картку'));
    expect($('.cdk-dialog-container h2').textContent).toBe('Нова картка');
  });
});
