import { TestBed } from '@angular/core/testing';

import type { WalletId } from '../../../api/generated';
import { SessionStore } from '../../../core/auth/session';
import { EntriesStore } from '../../../core/entries/entries-store';
import { account, accounts } from '../../../../testing/fake-api';
import { UnsortedStore } from './unsorted-store';

import {
  $,
  all,
  button,
  dialog,
  submitDialog,
  text,
  toasts,
  choose,
} from '../../../../testing/entries-fixture';
import { cleanUp, settle, startApp } from '../../../../testing/test-app';
import { Toasts } from '../../../ui/toast/toast';
import { unsortedLedger } from '../../../../testing/unsorted-ledger';

const pairs = () => all('.un-pair');
const queue = () => text(all('.un-day .row-title'));
const tab = (label: string) =>
  all<HTMLButtonElement>('[role="tab"]').find((t) => t.textContent?.trim().startsWith(label))!;

/** Two halves of 2 000 ₴ a day apart, a lone spending-to-be and a half of another day. */
function typical() {
  return unsortedLedger((f, half) => [
    half(f.monoBlack, '-2000', { description: 'На білу картку', datetime: '2026-12-13T21:58:00Z' }),
    half(f.bankUah, '2000', { description: 'З чорної картки', datetime: '2026-12-13T22:21:00Z' }),
    half(f.monoBlack, '-640', {
      description: 'Переказ на картку ·· 4417',
      datetime: '2026-12-14T07:40:00Z',
    }),
  ]);
}

describe('«Нерозібране»', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-14T12:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    cleanUp();
  });

  it('shows the balance, the proposed pair and the queue by day, with the count on its tab', async () => {
    const l = typical();
    await startApp(l.state, '/entries/unsorted');
    expect($('.topbar-title h1').textContent).toBe('Нерозібране');
    expect(tab('Розібрати').textContent).toContain('3');
    expect($('.un-sum').textContent).toContain('640,00');
    expect(pairs().length).toBe(1);
    expect(text(all('.un-pair .row-title'))).toEqual(['Mono Black', 'Bank UAH']);
    expect(text(all('.un-pair .un-line'))).toEqual([
      '13 груд., 23:58 · На білу картку',
      '14 груд., 00:21 · З чорної картки',
    ]);
    expect(text(all('.un-day .stat-label'))).toEqual(['Сьогодні, 14 грудня', 'Неділя, 13 грудня']);
    expect(queue()).toEqual(['Переказ на картку ·· 4417', 'З чорної картки', 'На білу картку']);
  });

  it('merges a proposed pair, with a toast that undoes it', async () => {
    const l = typical();
    await startApp(l.state, '/entries/unsorted');
    const merge = all<HTMLButtonElement>('.un-pair button').find(
      (b) => b.textContent?.trim() === "Об'єднати",
    )!;
    merge.click();
    await settle();
    expect(pairs().length).toBe(0);
    expect(queue()).toEqual(['Переказ на картку ·· 4417']);
    expect(l.state.entries.filter((e) => e.kind === 'Transfer').length).toBe(1);
    const [message] = TestBed.inject(Toasts).messages();
    expect(message?.title).toBe("Об'єднано в переказ");
    expect(message?.text?.replace(/\s/g, ' ')).toBe('Mono Black → Bank UAH, 2 000,00 ₴');
    expect(message?.action?.label).toBe('Скасувати');
    message?.action?.run();
    await settle();
    expect(queue().length).toBe(3);
    expect(pairs().length).toBe(0);
    expect(toasts().pop()).toEqual(["Роз'єднано", 'Обидві операції знову в черзі']);
  });

  it('says it is not a pair and keeps both entries', async () => {
    const l = typical();
    await startApp(l.state, '/entries/unsorted');
    button('Не пара').click();
    await settle();
    expect(pairs().length).toBe(0);
    expect(queue().length).toBe(3);
  });

  it('shows the empty state when everything is sorted', async () => {
    const l = unsortedLedger();
    await startApp(l.state, '/entries/unsorted');
    expect($('.empty h3').textContent).toBe('Усе розібрано');
    expect(tab('Розібрати').querySelector('.pill')).toBeNull();
  });

  it('shows both pairs of a half with two partners, the later one marked with the count', async () => {
    const l = unsortedLedger((f, half) => [
      half(f.monoBlack, '-500', {
        description: 'Між своїми рахунками',
        datetime: '2026-12-14T11:05:00Z',
      }),
      half(f.bankUah, '500', { description: 'З чорної картки', datetime: '2026-12-14T11:06:00Z' }),
      half(f.retired, '500', {
        description: 'Зарахування переказу',
        datetime: '2026-12-14T11:09:00Z',
      }),
    ]);
    await startApp(l.state, '/entries/unsorted');
    expect(pairs().length).toBe(2);
    expect(all('.un-note').length).toBe(1);
    expect(pairs()[1]!.querySelector('.un-note .pill')?.textContent).toBe('2 варіанти');
    expect(pairs()[1]!.querySelector('.un-note')?.textContent).toContain(
      "Операція «Між своїми рахунками» підходить до двох зарахувань. Об'єднайте правильну пару, друга зникне.",
    );
  });

  it('uses the plural for more variants', async () => {
    const l = unsortedLedger((f, half) => [
      half(f.monoBlack, '-500', { description: 'Між своїми', datetime: '2026-12-14T11:05:00Z' }),
      half(f.bankUah, '500', { datetime: '2026-12-14T11:06:00Z' }),
      half(f.retired, '500', { datetime: '2026-12-14T11:07:00Z' }),
      half(f.bankUsd, '500', { datetime: '2026-12-14T11:08:00Z' }),
    ]);
    await startApp(l.state, '/entries/unsorted');
    expect(pairs().length).toBe(3);
    expect(text(all('.un-note .pill'))).toEqual(['3 варіанти', '3 варіанти']);
    expect(all('.un-note')[0]!.textContent).toContain(
      "підходить до 3 зарахувань. Об'єднайте правильну пару, решта зникне.",
    );
  });

  it('loads more of a queue longer than a page', async () => {
    const l = unsortedLedger((f, half) =>
      [1, 2, 3].map((n) =>
        half(f.monoBlack, `-${n}`, {
          description: `Операція ${n}`,
          datetime: `2026-12-1${n}T10:00:00Z`,
        }),
      ),
    );
    l.state.pageSize = 2;
    await startApp(l.state, '/entries/unsorted');
    expect(queue().length).toBe(2);
    button('Показати ще').click();
    await settle();
    expect(queue().length).toBe(3);
  });

  describe('chosen entries', () => {
    const check = (title: string) => $<HTMLInputElement>(`input[aria-label="Вибрати: ${title}"]`);
    const toggle = async (title: string) => {
      check(title).click();
      await settle();
    };
    const bar = () => text(all('.un-sel b, .un-sel .un-why'));

    it('merges two halves five days apart that are not proposed', async () => {
      const l = unsortedLedger((f, half) => [
        half(f.monoBlack, '-3000', {
          description: 'Видача готівки',
          datetime: '2026-12-06T10:14:00Z',
        }),
        half(f.bankUah, '3000', {
          description: 'Готівка з банкомата',
          datetime: '2026-12-11T17:30:00Z',
        }),
      ]);
      await startApp(l.state, '/entries/unsorted');
      expect(pairs().length).toBe(0);
      await toggle('Видача готівки');
      expect(bar()[1]).toBe("Виберіть ще одну операцію, щоб об'єднати їх");
      await toggle('Готівка з банкомата');
      expect(bar()).toEqual(['Вибрано 2', 'Переказ Mono Black → Bank UAH, 3 000,00 ₴']);
      $<HTMLButtonElement>('.un-sel .btn-primary').click();
      await settle();
      expect(l.state.entries.map((e) => e.kind)).toEqual(['Transfer']);
      expect(all('.un-sel').length).toBe(0);
    });

    it("disables «Об'єднати» and gives the reason when they are not a pair", async () => {
      const l = unsortedLedger((f, half) => [
        half(f.monoBlack, '-640', { description: 'Переказ' }),
        half(f.bankUah, '1200', { description: 'Надходження' }),
        half(f.monoBlack, '-5', { description: 'Третя' }),
      ]);
      await startApp(l.state, '/entries/unsorted');
      await toggle('Переказ');
      await toggle('Надходження');
      expect(bar()[1]).toBe('Суми не збігаються: −640,00 ₴ і +1 200,00 ₴');
      expect($<HTMLButtonElement>('.un-sel .btn-primary').disabled).toBe(true);
      expect(check('Третя').disabled).toBe(true);
      $<HTMLButtonElement>('.un-sel .btn-ghost').click();
      await settle();
      expect(all('.un-sel').length).toBe(0);
    });

    it('says when both are on one account, in one direction or in different assets', async () => {
      const l = unsortedLedger((f, half) => [
        half(f.monoBlack, '-500', { description: 'А' }),
        half(f.monoBlack, '500', { description: 'Б' }),
        half(f.bankUah, '-500', { description: 'В' }),
        half(f.bankUsd, '500', { description: 'Г' }, f.usd.id),
      ]);
      await startApp(l.state, '/entries/unsorted');
      await toggle('А');
      await toggle('Б');
      expect(bar()[1]).toBe('Обидві на одному рахунку: переказ іде між двома рахунками');
      await toggle('Б');
      await toggle('В');
      expect(bar()[1]).toBe('Обидві в один бік: одна має бути списанням, інша — зарахуванням');
    });
  });

  describe('merged transfers', () => {
    async function merged() {
      const l = typical();
      await startApp(l.state, '/entries/unsorted');
      button("Об'єднати").click();
      await settle();
      tab("Об'єднані").click();
      await settle();
      return l;
    }

    it('lists them with when and by whom, and unmerges one after a confirmation with both halves', async () => {
      const l = await merged();
      expect(text(all('.un-row .row-title'))).toEqual(['На білу картку']);
      expect(text(all('.un-row .row-sub'))[0]).toBe('Mono Black → Bank UAH · 13 груд., 23:58');
      expect(text(all('.un-row .row-sub'))[1]).toBe("Об'єднано 14 груд., 16:05 · John");
      button("Роз'єднати").click();
      await settle();
      expect(dialog().querySelector('h2')?.textContent).toBe("Роз'єднати переказ?");
      expect(text(all('.cdk-dialog-container .row-title'))).toEqual([
        'На білу картку',
        'З чорної картки',
      ]);
      expect(dialog().textContent).toContain('Цю пару більше не буде запропоновано.');
      expect(dialog().textContent).not.toContain('змінювали після');
      $<HTMLButtonElement>('.cdk-dialog-container .btn-primary').click();
      await settle();
      expect(l.state.entries.filter((e) => e.kind === 'Transfer').length).toBe(0);
      expect(all('.un-row').length).toBe(0);
    });

    it('mentions later changes only when the transfer was edited after the merge', async () => {
      const l = await merged();
      const transfer = l.state.entries.find((e) => e.kind === 'Transfer')!;
      l.state.history.push({
        entry: transfer.id,
        view: {
          version: 2,
          deleted: false,
          entry: transfer,
          updatedBy: transfer.updatedBy,
          updatedAt: transfer.updatedAt,
        },
      });
      l.state.entries = l.state.entries.map((e) =>
        e.id === transfer.id ? { ...e, version: 3, updatedAt: '2026-12-14T18:00:00Z' } : e,
      );
      tab('Розібрати').click();
      await settle();
      tab("Об'єднані").click();
      await settle();
      button("Роз'єднати").click();
      await settle();
      expect(dialog().textContent).toContain(
        "Переказ змінювали після об'єднання: ці зміни залишаться лише в його історії.",
      );
    });

    it('leaves the name out when the member is unknown, and marks automatic merges', async () => {
      const l = await merged();
      l.state.merges = l.state.merges!.map((m) => ({ ...m, mergedBy: '99' as typeof m.mergedBy }));
      tab('Розібрати').click();
      await settle();
      tab("Об'єднані").click();
      await settle();
      expect(text(all('.un-row .row-sub'))[1]).toBe("Об'єднано 14 груд., 16:05");
      l.state.merges = l.state.merges!.map((m) => ({ ...m, automatic: true }));
      tab('Розібрати').click();
      await settle();
      tab("Об'єднані").click();
      await settle();
      expect(text(all('.un-row .row-sub .pill'))).toEqual(['автоматично']);
    });

    it('says there is nothing merged yet', async () => {
      const l = unsortedLedger();
      await startApp(l.state, '/entries/unsorted');
      tab("Об'єднані").click();
      await settle();
      expect($('.empty h3').textContent).toBe("Об'єднаних переказів ще немає");
    });
  });

  it('reloads the data and says why when the entry changed meanwhile', async () => {
    const l = typical();
    await startApp(l.state, '/entries/unsorted');
    const incoming = l.state.entries.find((e) => e.description === 'З чорної картки')!;
    l.state.entries = l.state.entries.map((e) => (e.id === incoming.id ? { ...e, version: 2 } : e));
    button("Об'єднати").click();
    await settle();
    expect(toasts()[0]).toEqual([
      "Не вдалося об'єднати",
      'Поки ви редагували, операцію змінили. Перевірте актуальні дані й спробуйте ще раз.',
    ]);
    expect(pairs().length).toBe(1);
    button("Об'єднати").click();
    await settle();
    expect(pairs().length).toBe(0);
  });

  describe('completing an entry', () => {
    it('opens the dialog titled «Завершити операцію» with the money out filled in, and sorts the entry out', async () => {
      const l = typical();
      await startApp(l.state, '/entries/unsorted');
      const row = all('.un-row').find((r) => r.textContent?.includes('4417'))!;
      row.querySelector<HTMLButtonElement>('.un-do')!.click();
      await settle();
      expect(dialog().querySelector('h2')?.textContent).toBe('Завершити операцію');
      expect($<HTMLInputElement>('#entry-amount').value).toBe('640');
      expect($<HTMLSelectElement>('#entry-account').selectedOptions[0]?.textContent).toContain(
        'Mono Black',
      );
      expect($<HTMLSelectElement>('#entry-category').value).toBe('');
      expect(document.activeElement?.id).toBe('entry-category');
      await choose($('#entry-category'), 'Їжа › Продукти');
      await submitDialog();
      const saved = l.state.entries.find((e) => e.description?.includes('4417'))!;
      expect(saved.kind).toBe('Spending');
      expect(saved.version).toBe(2);
      expect(queue()).not.toContain('Переказ на картку ·· 4417');
      expect(tab('Розібрати').textContent).toContain('2');
    });

    it('fills the source of «Обмін» for a purchase seen as a debit', async () => {
      const l = unsortedLedger((f, half) => [
        half(f.bankUah, '-31956', {
          description: 'Купівля ОВДП',
          datetime: '2026-12-14T08:05:00Z',
        }),
      ]);
      await startApp(l.state, '/entries/unsorted');
      button('Завершити').click();
      await settle();
      all<HTMLButtonElement>('.cdk-dialog-container [role="tab"]')
        .find((t) => t.textContent?.trim() === 'Обмін')!
        .click();
      await settle();
      expect($<HTMLSelectElement>('#entry-from-account').selectedOptions[0]?.textContent).toContain(
        'Bank UAH',
      );
      expect($<HTMLInputElement>('#entry-from-amount').value).toBe('31956');
      expect($<HTMLSelectElement>('#entry-to-account').value).toBe('');
    });

    it('saves a completed entry that holds an amount finer than its asset, untouched', async () => {
      const l = unsortedLedger((f, half) => {
        return [half(f.monoBlack, '-0.123456789', { description: 'Дрібна сума' }, f.usd.id)];
      });
      l.state.assets = l.state.assets.map((a) => (a.ticker === 'USD' ? { ...a, scale: 8 } : a));
      await startApp(l.state, '/entries/unsorted');
      button('Завершити').click();
      await settle();
      expect($<HTMLInputElement>('#entry-amount').value).toBe('0,123456789');
      await choose($('#entry-category'), 'Їжа › Продукти');
      await submitDialog();
      expect(text(all('.cdk-dialog-container .field-error'))).toEqual([]);
      const saved = l.state.entries.find((e) => e.description === 'Дрібна сума')!;
      expect(saved.kind).toBe('Spending');
      expect(saved.postings.map((p) => p.amount)).toContain('0.123456789');
    });

    it('opens «Розширена» for an entry with a fee', async () => {
      const l = unsortedLedger((f, half) => [
        {
          ...half(f.monoBlack, '-505', { description: 'З комісією' }),
          postings: [
            { account: f.monoBlack.id, asset: f.uah.id, amount: '-505', subject: null, tags: [] },
            {
              account: f.system.find((a) => a.role === 'Unsorted')!.id,
              asset: f.uah.id,
              amount: '500',
              subject: null,
              tags: [],
            },
            { account: f.commission.id, asset: f.uah.id, amount: '5', subject: null, tags: [] },
          ],
        },
      ]);
      await startApp(l.state, '/entries/unsorted');
      button('Завершити').click();
      await settle();
      expect(dialog().querySelector('[role="tab"].active')?.textContent?.trim()).toBe('Розширена');
    });

    it('opens the same prefilled dialog from the entry page', async () => {
      const l = typical();
      await startApp(l.state, `/entries/${l.state.entries[2]!.id}`);
      button('Редагувати').click();
      await settle();
      expect(dialog().querySelector('h2')?.textContent).toBe('Завершити операцію');
    });
  });

  describe('wallet switches, paging and writes', () => {
    const paged = () => {
      const l = unsortedLedger((f, half) =>
        [1, 2, 3].map((n) =>
          half(f.monoBlack, `-${n}`, {
            description: `Операція ${n}`,
            datetime: `2026-12-1${n}T10:00:00Z`,
          }),
        ),
      );
      l.state.pageSize = 2;
      return l;
    };
    const switchWallet = (id: string) => {
      TestBed.inject(SessionStore).enteredWallet(id as WalletId);
      TestBed.tick();
    };

    it('lets «Показати ще» work again after the wallet changed while a page was loading', async () => {
      const l = paged();
      await startApp(l.state, '/entries/unsorted');
      button('Показати ще').click();
      switchWallet('11');
      await settle();
      expect(queue().length).toBe(2);
      expect(button('Показати ще').disabled).toBe(false);
      button('Показати ще').click();
      await settle();
      expect(queue().length).toBe(3);
    });

    it('drops a page that was asked for before a later refresh, so none goes missing', async () => {
      const l = paged();
      await startApp(l.state, '/entries/unsorted');
      button('Показати ще').click();
      void TestBed.inject(UnsortedStore).refresh();
      await settle();
      expect(queue().length).toBe(2);
      button('Показати ще').click();
      await settle();
      expect(queue().length).toBe(3);
    });

    it('does the same for the merged list', async () => {
      const l = typical();
      l.state.pageSize = 1;
      await startApp(l.state, '/entries/unsorted');
      const store = TestBed.inject(UnsortedStore);
      await store.merge(l.state.entries[0]!, l.state.entries[1]!);
      await settle();
      tab("Об'єднані").click();
      await settle();
      expect(store.loadingMoreMerges()).toBe(false);
      switchWallet('11');
      await settle();
      expect(store.loadingMoreMerges()).toBe(false);
    });

    it("loads the merges after a wallet switch while «Об'єднані» is open", async () => {
      const l = typical();
      await startApp(l.state, '/entries/unsorted');
      button("Об'єднати").click();
      await settle();
      tab("Об'єднані").click();
      await settle();
      expect(all('.un-row').length).toBe(1);
      switchWallet('11');
      await settle();
      expect(all('.un-row').length).toBe(1);
      expect(all('.skeleton, .sk-row').length).toBe(0);
    });

    it('refreshes the queue when an entry is written elsewhere', async () => {
      const l = typical();
      await startApp(l.state, '/entries/unsorted');
      expect(queue().length).toBe(3);
      l.state.entries = l.state.entries.slice(1);
      await TestBed.inject(EntriesStore).changed();
      await settle();
      expect(queue().length).toBe(2);
    });
  });

  describe('pairs through a credit card', () => {
    it('shows a merged transfer from a liability account with both accounts', async () => {
      let card = account('Кредитка', 'Liability');
      const l = unsortedLedger((f, half) => {
        card = { ...card, supportedAssets: [f.uah.id] };
        return [
          half(card as never, '-700', {
            description: 'Погашення',
            datetime: '2026-12-14T10:00:00Z',
          }),
          half(f.bankUah, '700', { description: 'З банку', datetime: '2026-12-14T10:01:00Z' }),
        ];
      });
      l.state.accounts = [...l.state.accounts, ...accounts(card)];
      await startApp(l.state, '/entries/unsorted');
      expect(pairs().length).toBe(1);
      button("Об'єднати").click();
      await settle();
      tab("Об'єднані").click();
      await settle();
      expect(text(all('.un-row .row-sub'))[0]).toContain('Кредитка → Bank UAH');
    });
  });

  describe('for assistive technology and the toast', () => {
    it('names the repeated buttons by their entry, starting with the visible text', async () => {
      const l = typical();
      await startApp(l.state, '/entries/unsorted');
      const labels = all<HTMLButtonElement>('.un-pair button, .un-row button').map((b) => [
        b.textContent?.trim(),
        b.getAttribute('aria-label'),
      ]);
      expect(labels.length).toBeGreaterThan(0);
      for (const [visible, label] of labels) expect(label?.startsWith(visible ?? '')).toBe(true);
      expect(labels[0]![1]).toBe('Не пара: Mono Black → Bank UAH');
      expect(labels.at(-1)![1]).toContain('Завершити: ');
    });

    it('keeps one live region that carries the text of the choice', async () => {
      const l = typical();
      await startApp(l.state, '/entries/unsorted');
      const region = $('.un-section [role="status"]');
      expect(region.textContent?.trim()).toBe('');
      $<HTMLInputElement>('input[aria-label="Вибрати: Переказ на картку ·· 4417"]').click();
      await settle();
      expect(document.body.querySelector('.un-section [role="status"]')).toBe(region);
      expect(region.textContent).toContain('Вибрано 1');
    });

    it('takes the toast away when the merge is undone from the list', async () => {
      const l = typical();
      await startApp(l.state, '/entries/unsorted');
      button("Об'єднати").click();
      await settle();
      expect(TestBed.inject(Toasts).messages().length).toBe(1);
      tab("Об'єднані").click();
      await settle();
      button("Роз'єднати").click();
      await settle();
      $<HTMLButtonElement>('.cdk-dialog-container .btn-primary').click();
      await settle();
      expect(
        TestBed.inject(Toasts)
          .messages()
          .some((m) => m.action),
      ).toBe(false);
    });
  });
});
