import { Router } from '@angular/router';
import { TestBed } from '@angular/core/testing';

import { fakeState, wallet } from '../../../testing/fake-api';
import { dialog, fill, submitDialog, toasts } from '../../../testing/entries-fixture';
import { type Card } from '../../api/generated';
import {
  $,
  all,
  books,
  cleanUp,
  dashboard,
  netWorth,
  openWith,
  settle,
  startApp,
  text,
} from '../../../testing/home-fixture';

const bare = () => {
  const state = fakeState({ wallets: [wallet('10', 'Домашній')] });
  state.session = { ...state.session!, walletId: wallet('10', '').id };
  return state;
};

const button = (label: string) =>
  all<HTMLButtonElement>('button').find((b) => b.textContent?.trim() === label)!;

async function menuItem(trigger: string, item: string): Promise<void> {
  $<HTMLButtonElement>(`button[aria-label="${trigger}"]`).click();
  await settle();
  all<HTMLButtonElement>('.menu .menu-item')
    .find((b) => b.textContent?.trim() === item)!
    .click();
  await settle();
}

describe('«Головна»', () => {
  afterEach(cleanUp);

  it('First visit: offers the first dashboard and opens it in edit mode', async () => {
    const state = bare();
    await startApp(state, '/home');
    expect($('.empty h3').textContent).toBe('Ще немає дашбордів');
    expect($('.empty p').textContent).toContain('Його бачать усі учасники гаманця.');
    button('Створити дашборд').click();
    await settle();
    await fill('#dashboard-name', 'Огляд');
    await submitDialog();
    expect(state.dashboards).toHaveLength(1);
    expect(state.dashboards![0]).toMatchObject({ name: 'Огляд', idx: 0, version: 1, cards: [] });
    expect(TestBed.inject(Router).url).toBe(`/home/${state.dashboards![0]!.id}`);
    expect($<HTMLInputElement>('.dash-edit input').value).toBe('Огляд');
    expect(text(all('.dash-edit button'))).toEqual(['Додати картку', 'Скасувати', 'Зберегти']);
    expect(text(all('.dash-add'))).toEqual(['Додати картку']);
  });

  it('shows the name of the only dashboard without tabs', async () => {
    const b = books();
    await openWith(b, []);
    expect($('.dash-bar h2').textContent).toBe('Огляд');
    expect(all('.tabs')).toHaveLength(0);
    expect($('.empty h3').textContent).toBe('Тут ще немає карток');
    expect(text(all('.empty button'))).toEqual(['Додати картку']);
  });

  it('Switching tabs: the address keeps the dashboard after a reload', async () => {
    const b = books();
    const first = dashboard('Огляд', [netWorth({}, { title: 'Перша' })]);
    const second = dashboard('Інвестиції', [netWorth({}, { title: 'Друга' })], { idx: 1 });
    b.state.dashboards = [first, second];
    await startApp(b.state, '/home');
    expect(text(all('.tabs .tab'))).toEqual(['Огляд', 'Інвестиції']);
    expect($('.tab.active').textContent).toBe('Огляд');
    expect(text(all('ws-dash-card h3'))).toEqual(['Перша']);
    all<HTMLAnchorElement>('.tabs .tab')[1]!.click();
    await settle();
    expect(TestBed.inject(Router).url).toBe(`/home/${second.id}`);
    expect(text(all('ws-dash-card h3'))).toEqual(['Друга']);
    TestBed.resetTestingModule();
    cleanUp();
    await startApp(b.state, `/home/${second.id}`);
    expect($('.tab.active').textContent).toBe('Інвестиції');
    expect(text(all('ws-dash-card h3'))).toEqual(['Друга']);
  });

  it('Deleted dashboard in the address: the main dashboard is shown', async () => {
    const b = books();
    b.state.dashboards = [dashboard('Огляд', [netWorth({}, { title: 'Перша' })])];
    await startApp(b.state, '/home/424242');
    expect(TestBed.inject(Router).url).toBe('/home');
    expect(text(all('ws-dash-card h3'))).toEqual(['Перша']);
  });

  it('Another main dashboard: moving a tab changes the order for everyone', async () => {
    const b = books();
    const first = dashboard('Огляд');
    const second = dashboard('Готівка', [], { idx: 1 });
    b.state.dashboards = [first, second];
    await startApp(b.state, `/home/${second.id}`);
    await menuItem('Дії з дашбордом «Готівка»', 'Перемістити ліворуч');
    expect(b.state.dashboards!.map((d) => [d.name, d.idx, d.version])).toEqual([
      ['Готівка', 0, 1],
      ['Огляд', 1, 1],
    ]);
    expect(text(all('.tabs .tab'))).toEqual(['Готівка', 'Огляд']);
  });

  it('Deleting the main dashboard: asks, then shows the next one', async () => {
    const b = books();
    const first = dashboard('Огляд');
    const second = dashboard('Інвестиції', [netWorth({}, { title: 'Друга' })], { idx: 1 });
    b.state.dashboards = [first, second];
    await startApp(b.state, '/home');
    await menuItem('Дії з дашбордом «Огляд»', 'Видалити…');
    expect(dialog().textContent).toContain('«Огляд» і його картки буде видалено назавжди');
    all<HTMLButtonElement>('.cdk-dialog-container button')
      .find((x) => x.textContent?.trim() === 'Видалити')!
      .click();
    await settle();
    expect(b.state.dashboards!.map((d) => [d.name, d.idx])).toEqual([['Інвестиції', 0]]);
    expect($('.dash-bar h2').textContent).toBe('Інвестиції');
    expect(toasts()[0]?.[0]).toBe('Дашборд видалено');
  });

  it('Limit of dashboards: says so in the create dialog', async () => {
    const b = books();
    b.state.dashboards = [dashboard('Огляд')];
    b.state.dashboardLimit = 1;
    await startApp(b.state, '/home');
    await menuItem('Дії з дашбордом «Огляд»', 'Новий дашборд');
    await fill('#dashboard-name', 'Ще один');
    await submitDialog();
    expect(dialog().textContent).toContain('У гаманці може бути до 20 дашбордів.');
    expect(b.state.dashboards).toHaveLength(1);
  });

  it('shows the failure to load with a retry', async () => {
    const b = books();
    b.state.failing = ['GET /api/dashboards'];
    await startApp(b.state, '/home');
    expect($('.error-state h3').textContent).toBe('Не вдалося завантажити дашборди');
    b.state.failing = [];
    $<HTMLButtonElement>('.error-state button').click();
    await settle();
    expect($('.empty h3').textContent).toBe('Ще немає дашбордів');
  });

  it('The same dashboard on three widths: cards keep their order and take their width class', async () => {
    const b = books();
    const cards: Card[] = [4, 4, 4, 12].map((width, i) =>
      netWorth({}, { width, title: `К${i + 1}` }),
    );
    await openWith(b, cards);
    expect(text(all('ws-dash-card h3'))).toEqual(['К1', 'К2', 'К3', 'К4']);
    expect(
      all('ws-dash-card').map((c) => [...c.classList].filter((n) => n.startsWith('dash-w-'))),
    ).toEqual([['dash-w-4'], ['dash-w-4'], ['dash-w-4'], ['dash-w-12']]);
    expect(all('ws-dash-card').map((c) => c.style.getPropertyValue('--dash-h'))).toEqual([
      '2',
      '2',
      '2',
      '2',
    ]);
  });
});
