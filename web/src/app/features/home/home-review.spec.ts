import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Subject, of } from 'rxjs';

import { entry } from '../../../testing/entries-fixture';
import { wallet } from '../../../testing/fake-api';
import {
  $,
  all,
  balances,
  books,
  cardOf,
  cleanUp,
  dashboard,
  netWorth,
  openWith,
  placeholder,
  settle,
  startApp,
  text,
} from '../../../testing/home-fixture';
import { type Card, DashboardsApi, type DashboardView, type WalletId } from '../../api/generated';
import { EntriesStore } from '../../core/entries/entries-store';
import { Wallets } from '../../core/wallet/wallets';
import { CardData } from './card-data';
import { cardOf as editorCard, editorModel } from './card-editor-model';
import { DashboardsStore } from './dashboards-store';

const button = (label: string) =>
  all<HTMLButtonElement>('button').find((b) => b.textContent?.trim() === label)!;

const pause = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));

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

const edit = (name = 'Огляд') => menu(`Дії з дашбордом «${name}»`, 'Редагувати');
const titles = () => text(all('ws-dash-card h3'));
const url = () => TestBed.inject(Router).url;

/** Two wallets, each with a dashboard; the fake server keeps one list, so the test swaps it with the wallet. */
async function twoWallets() {
  const b = books();
  b.state.wallets = [wallet('10', 'Домашній'), wallet('20', 'ФОП')];
  const mine = dashboard('Огляд', [netWorth({}, { title: 'Чиста вартість' })]);
  const theirs = dashboard('Бізнес', [balances({}, { title: 'Рахунки ФОП' })]);
  b.state.dashboards = [mine];
  await startApp(b.state, `/home/${mine.id}`);
  return { b, mine, theirs };
}

async function switchWallet(name: string): Promise<void> {
  await click($<HTMLButtonElement>('.sidenav .wallet-switch'));
  await click(
    all<HTMLButtonElement>('.menu .wallet-item').find((i) => i.textContent?.includes(name))!,
  );
}

describe('review findings of «Головна»', () => {
  afterEach(cleanUp);

  describe('another wallet', () => {
    it('the edit mode of a wallet is gone after switching to another one, and nothing is saved there', async () => {
      const { b, theirs } = await twoWallets();
      await edit();
      expect(all('.dash-edit')).toHaveLength(1);
      b.state.dashboards = [theirs];
      await switchWallet('ФОП');
      expect(all('.dash-edit')).toHaveLength(0);
      expect(b.state.calls.filter((c) => c.startsWith('PUT '))).toEqual([]);
      expect($('.dash-bar h2').textContent).toBe('Бізнес');
    });

    it('asks once before switching with unsaved changes, and Leave drops them', async () => {
      const { b, theirs } = await twoWallets();
      await edit();
      await menu('Дії з карткою «Чиста вартість»', 'Прибрати');
      b.state.dashboards = [theirs];
      await click($<HTMLButtonElement>('.sidenav .wallet-switch'));
      all<HTMLButtonElement>('.menu .wallet-item')
        .find((i) => i.textContent?.includes('ФОП'))!
        .click();
      await pause();
      expect($('.cdk-dialog-container').textContent).toContain('Вийти без збереження?');
      button('Вийти').click();
      await pause(200);
      expect(all('.cdk-dialog-container')).toHaveLength(0);
      expect(TestBed.inject(Wallets).current()?.name).toBe('ФОП');
      expect(all('.dash-edit')).toHaveLength(0);
      expect(titles()).toEqual(['Рахунки ФОП']);
      expect(b.state.calls.filter((c) => c.startsWith('PUT '))).toEqual([]);
    });

    it('staying keeps the wallet and the changes', async () => {
      const { b } = await twoWallets();
      await edit();
      await menu('Дії з карткою «Чиста вартість»', 'Прибрати');
      await click($<HTMLButtonElement>('.sidenav .wallet-switch'));
      all<HTMLButtonElement>('.menu .wallet-item')
        .find((i) => i.textContent?.includes('ФОП'))!
        .click();
      await pause();
      button('Залишитись').click();
      await pause();
      expect(TestBed.inject(Wallets).current()?.name).toBe('Домашній');
      expect(all('.dash-edit')).toHaveLength(1);
      expect(b.state.calls).not.toContain('POST /api/wallets/20/enter');
    });

    it('creating a wallet from the switcher asks first, and staying opens no dialog', async () => {
      await twoWallets();
      await edit();
      await menu('Дії з карткою «Чиста вартість»', 'Прибрати');
      await click($<HTMLButtonElement>('.sidenav .wallet-switch'));
      all<HTMLButtonElement>('.menu .menu-item')
        .find((i) => i.textContent?.includes('Створити гаманець'))!
        .click();
      await pause();
      expect($('.cdk-dialog-container').textContent).toContain('Вийти без збереження?');
      button('Залишитись').click();
      await pause();
      expect(all('.cdk-dialog-container')).toHaveLength(0);
      expect(all('.dash-edit')).toHaveLength(1);
    });

    it('a late answer about a dashboard of the wallet left is ignored', async () => {
      const late = new Subject<DashboardView>();
      const other = dashboard('Інший');
      const calls: string[] = [];
      const api = {
        listDashboards: () => of([] as DashboardView[]),
        updateDashboard: () => late,
        createDashboard: () => late,
        moveDashboard: () => {
          calls.push('move');
          return late;
        },
        deleteDashboard: () => late,
      };
      TestBed.configureTestingModule({ providers: [{ provide: DashboardsApi, useValue: api }] });
      const store = TestBed.inject(DashboardsStore);
      store.enter('1' as WalletId);
      await pause(10);
      const created = store.create('Новий');
      const updated = store.update(other.id, { version: 1, name: 'Інший', cards: [] });
      store.enter('2' as WalletId);
      await pause(10);
      late.next({ ...other, name: 'Прийшов із запізненням' });
      late.complete();
      await Promise.all([created, updated]);
      expect(store.list()).toEqual([]);
    });
  });

  describe('the valuations after a write', () => {
    it('are asked again and the old figures stay until the answer comes', async () => {
      const b = books();
      await openWith(b, [netWorth({}, { title: 'Чиста вартість' })]);
      const data = TestBed.inject(CardData);
      const total = () => text(all('ws-dash-card .amount'));
      expect(total()).toEqual(['9 650,00 ₴']);
      const asked = b.state.calls.filter((c) => c === 'GET /api/valuation').length;
      b.state.valuation = { ...b.state.valuation!, total: '9700' };
      void TestBed.inject(EntriesStore).changed();
      TestBed.tick();
      expect(data.valuation({ currency: 'reporting', market: false })?.status).toBe('ready');
      await settle();
      expect(b.state.calls.filter((c) => c === 'GET /api/valuation').length).toBe(asked + 1);
      expect(total()).toEqual(['9 700,00 ₴']);
    });
  });

  describe('Cancel and Back', () => {
    it('Cancel after "deleted meanwhile" leaves for the other dashboard', async () => {
      const b = books();
      const first = dashboard('Огляд', [netWorth({}, { title: 'Перша' })]);
      const second = dashboard('Інвестиції', [netWorth({}, { title: 'Друга' })], { idx: 1 });
      b.state.dashboards = [first, second];
      await startApp(b.state, `/home/${second.id}`);
      await edit('Інвестиції');
      b.state.dashboards = [first];
      await click(button('Зберегти'));
      expect($('.dash-edit .callout').textContent).toContain('видалили');
      await click(button('Скасувати'));
      expect(url()).toBe('/home');
      expect(titles()).toEqual(['Перша']);
    });

    it('Load the new version takes the edited dashboard, not the first one', async () => {
      const b = books();
      const first = dashboard('Огляд', [netWorth({}, { title: 'Перша' })]);
      const second = dashboard('Інвестиції', [netWorth({}, { title: 'Друга' })], { idx: 1 });
      b.state.dashboards = [first, second];
      await startApp(b.state, '/home');
      await edit();
      // Another member changes the open dashboard and puts the other one first.
      b.state.dashboards = [
        { ...second, idx: 0 },
        { ...first, idx: 1, version: 2, cards: [netWorth({}, { title: 'Чужа' })] },
      ];
      await click(button('Зберегти'));
      expect($('.dash-edit .callout')).toBeTruthy();
      await click(button('Завантажити нову версію'));
      expect($<HTMLInputElement>('.dash-edit input').value).toBe('Огляд');
      expect(titles()).toEqual(['Чужа']);
    });

    it('another dashboard in the address leaves the edit mode of the first', async () => {
      const b = books();
      const first = dashboard('Огляд', [netWorth({}, { title: 'Перша' })]);
      const second = dashboard('Інвестиції', [netWorth({}, { title: 'Друга' })], { idx: 1 });
      b.state.dashboards = [first, second];
      await startApp(b.state, `/home/${first.id}`);
      await edit();
      expect(all('.dash-edit')).toHaveLength(1);
      await TestBed.inject(Router).navigateByUrl(`/home/${second.id}`);
      await settle();
      expect(all('.dash-edit')).toHaveLength(0);
      expect(titles()).toEqual(['Друга']);
    });

    it('keeps the edit mode while the address stays', async () => {
      const b = books();
      const first = dashboard('Огляд', [netWorth({}, { title: 'Перша' })]);
      b.state.dashboards = [first, dashboard('Інвестиції', [], { idx: 1 })];
      await startApp(b.state, '/home');
      await edit();
      b.state.dashboards = [first];
      await click(button('Зберегти'));
      expect(all('.dash-edit')).toHaveLength(0);
      await edit();
      expect(all('.dash-edit')).toHaveLength(1);
    });
  });

  describe('the main dashboard on /home', () => {
    it('moving it keeps the user on it', async () => {
      const b = books();
      const first = dashboard('Огляд', [netWorth({}, { title: 'Перша' })]);
      const second = dashboard('Інвестиції', [netWorth({}, { title: 'Друга' })], { idx: 1 });
      b.state.dashboards = [first, second];
      await startApp(b.state, '/home');
      await menu('Дії з дашбордом «Огляд»', 'Перемістити праворуч');
      expect(url()).toBe(`/home/${first.id}`);
      expect($('.tab.active').textContent).toBe('Огляд');
      expect(titles()).toEqual(['Перша']);
      expect(text(all('.tabs .tab'))).toEqual(['Інвестиції', 'Огляд']);
    });
  });

  describe('tabs', () => {
    it('start dragging after a touch rests on them, and at once for the mouse', async () => {
      const b = books();
      b.state.dashboards = [dashboard('Огляд'), dashboard('Інвестиції', [], { idx: 1 })];
      await startApp(b.state, '/home');
      const ng = (globalThis as unknown as { ng?: { getDirectives(e: Element): object[] } }).ng;
      const drag = ng?.getDirectives($('.tabs .tab')).find((d) => 'dragStartDelay' in d) as
        { dragStartDelay: unknown } | undefined;
      expect(drag?.dragStartDelay).toEqual({ touch: 300, mouse: 0 });
    });
  });

  describe('the card editor', () => {
    it('Done without changes is no change when the stored currency is null', async () => {
      const b = books();
      const stored = balances(
        { folders: [b.banks.id], currency: null as never },
        { title: 'Баланси' },
      );
      await openWith(b, [stored]);
      await edit();
      await menu('Дії з карткою «Баланси»', 'Налаштувати');
      await click(button('Готово'));
      const router = TestBed.inject(Router);
      await router.navigateByUrl('/entries');
      await settle();
      expect(url()).toBe('/entries');
      expect(all('.cdk-dialog-container')).toHaveLength(0);
    });

    it('keeps the settings of a known type that the editor does not know', () => {
      const original = {
        width: 4,
        height: 2,
        keep: 'card',
        content: { type: 'NetWorth', accounts: [], folders: [], currencies: [], rounding: 'tens' },
      } as unknown as Card;
      const model = editorModel(original, 'NetWorth');
      const card = editorCard({ ...model, title: 'Нова', width: '6' }, original) as unknown as {
        keep: string;
        title: string;
        width: number;
        content: { rounding: string };
      };
      expect(card.content.rounding).toBe('tens');
      expect(card.keep).toBe('card');
      expect(card).toMatchObject({ title: 'Нова', width: 6 });
    });

    it('drops them when the type changes, and the currency when it is cleared', () => {
      const original = {
        width: 4,
        height: 3,
        content: { type: 'Balances', accounts: [], folders: [], currency: '1', rounding: 'tens' },
      } as unknown as Card;
      const model = editorModel(original, 'Balances');
      expect(editorCard({ ...model, currency: '' }, original).content).toEqual({
        type: 'Balances',
        accounts: [],
        folders: [],
        rounding: 'tens',
      });
      expect(editorCard({ ...model, type: 'NetWorth' }, original).content).toEqual({
        type: 'NetWorth',
        accounts: [],
        folders: [],
        currencies: [],
      });
    });

    it('does not offer «Налаштувати» in the preview of a card whose accounts are gone', async () => {
      const b = books();
      await openWith(b, [netWorth({ folders: ['99999' as never] }, { title: 'Старі картки' })]);
      await click(button('Налаштувати'));
      expect($('.cdk-dialog-container .dash-preview')).toBeTruthy();
      expect($('.cdk-dialog-container .dash-preview').textContent).toContain('більше немає');
      const inPreview = all<HTMLButtonElement>('.cdk-dialog-container .dash-preview button');
      expect(inPreview.map((x) => x.textContent?.trim())).not.toContain('Налаштувати');
    });
  });

  describe('edit mode details', () => {
    it('puts the focus on «Додати картку» after the last card is removed', async () => {
      const b = books();
      await openWith(b, [netWorth({}, { title: 'Єдина' })]);
      await edit();
      await menu('Дії з карткою «Єдина»', 'Прибрати');
      await pause();
      expect(document.activeElement).toBe($('.dash-add'));
    });

    it('keeps the focus on the card that moved', async () => {
      const b = books();
      await openWith(b, [netWorth({}, { title: 'Перша' }), balances({}, { title: 'Друга' })]);
      await edit();
      await menu('Дії з карткою «Друга»', 'Перемістити раніше');
      await pause();
      expect(document.activeElement).toBe(
        cardOf('Друга').querySelector('button[aria-label="Дії з карткою «Друга»"]'),
      );
      expect(titles()).toEqual(['Друга', 'Перша']);
    });

    it('warns before the page unloads only with unsaved changes', async () => {
      const b = books();
      await openWith(b, [netWorth({}, { title: 'Перша' })]);
      const unload = () => {
        const event = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(event);
        return event.defaultPrevented;
      };
      expect(unload()).toBe(false);
      await edit();
      expect(unload()).toBe(false);
      await menu('Дії з карткою «Перша»', 'Прибрати');
      expect(unload()).toBe(true);
      await click(button('Скасувати'));
      expect(unload()).toBe(false);
    });

    it('a card of an unknown type has no grip and is not dragged by its surface; a placeholder has the corner', async () => {
      class Observer {
        constructor(private readonly callback: (entries: object[]) => void) {}
        observe(): void {
          this.callback([{ contentRect: { width: 1000 } }]);
        }
        disconnect(): void {
          // Nothing to release.
        }
      }
      vi.stubGlobal('ResizeObserver', Observer);
      const b = books();
      const unknown = { width: 12, height: 2, content: { type: 'Sparkline' } } as never;
      await openWith(b, [
        unknown,
        netWorth({}, { title: 'Чиста вартість' }),
        placeholder(2, 'Sparkline'),
      ]);
      await edit();
      const cards = all('ws-dash-card');
      expect(cards[0]!.querySelector('.dash-grip')).toBeNull();
      expect(cards[0]!.classList.contains('cdk-drag-disabled')).toBe(true);
      expect(cards[1]!.querySelector('.dash-grip')).not.toBeNull();
      expect(cards[1]!.classList.contains('cdk-drag-disabled')).toBe(false);
      expect(cards[2]!.querySelector('.dash-grip')).toBeNull();
      expect(cards[2]!.classList.contains('cdk-drag-disabled')).toBe(true);
      expect(cards.map((c) => c.querySelector('.dash-resize') !== null)).toEqual([
        false,
        true,
        true,
      ]);
    });
  });

  describe('Balances lines', () => {
    it('a retired account without a balance is left out, one with a balance is shown with «архів»', async () => {
      const b = books();
      await openWith(b, [balances({}, { title: 'Баланси' })]);
      expect(text(all('.dash-line-name'))).toEqual(['Банки', 'Готівка']);
      cleanUp();
      TestBed.resetTestingModule();
      const l = books();
      l.state.entries = [
        ...l.state.entries,
        entry([
          [l.retired, l.uah.id, '10'],
          [l.salary, l.uah.id, '-10'],
        ]),
      ];
      await openWith(l, [balances({}, { title: 'Баланси' })]);
      expect(text(all('.dash-line-name'))).toEqual(['Банки', 'Privat архів', 'Готівка']);
      expect(l.retired.folder).toBeNull();
      expect(l.retired.isActive).toBe(false);
    });
  });
});
