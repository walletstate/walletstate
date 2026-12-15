import { Clipboard } from '@angular/cdk/clipboard';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import type { Field, ItemView, TargetId } from '../../api/generated';
import {
  $,
  all,
  button,
  choose,
  dialog,
  fill,
  ledger,
  text,
  toasts,
} from '../../../testing/entries-fixture';
import { lookup, mapper } from '../../../testing/fake-imports';
import { delivery, item, source } from '../../../testing/fake-sources';
import { cleanUp, settle, startApp } from '../../../testing/test-app';

const url = () => TestBed.inject(Router).url;
const squash = (t: string | null | undefined) => (t ?? '').replace(/\s/g, '');
const nothing = { decimalComma: false, scale: 0, negate: false };
const field = (name: string, source: string, type: Field['type'], more = {}): Field => ({
  name,
  source,
  type,
  transform: { ...nothing, ...more },
});
const hours = (n: number) => new Date(Date.now() - n * 3_600_000).toISOString();

// «сьогодні» and «вчора» depend on the clock; noon in the wallet's zone keeps a few hours back on the same day.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-11T10:00:00Z'));
});
afterEach(() => vi.useRealTimers());

function books() {
  const l = ledger();
  const cards = lookup('Картки Mono', 'Account', {
    entries: [
      { match: { kind: 'Exact', text: 'abc' }, target: l.monoBlack.id as string as TargetId },
    ],
  });
  const monobank = mapper('Monobank — вебхук', {
    extract: {
      itemsPath: 'data.statementItem',
      fields: [
        field('card', '$.data.account', 'Text'),
        field('id', 'id', 'Text'),
        field('time', 'time', 'DateTime', { format: 'EpochSeconds' }),
        field('amount', 'amount', 'Number', { scale: 2 }),
        field('description', 'description', 'Text'),
      ],
    },
    bindings: {
      account: { lookup: cards.id, field: 'card' },
      amount: 'amount',
      datetime: 'time',
      description: 'description',
      fees: [],
      tags: [],
    },
  });
  const privat = mapper('Приватбанк — CSV', { format: 'Csv' });
  l.state.lookups = [cards];
  l.state.mappers = [monobank, privat];
  return { ...l, cards, monobank, privat };
}

type Books = ReturnType<typeof books>;

const groceries = (l: Books, more: Partial<ItemView> = {}) =>
  item('Pending', {
    dedupKey: 'Zx9',
    outcome: {
      kind: 'Drafted',
      problems: [],
      draft: {
        datetime: hours(1),
        description: 'Сільпо',
        kind: 'Spending',
        tags: [],
        postings: [
          { account: l.monoBlack.id, asset: l.uah.id, amount: '-810.74' },
          { account: l.groceries.id, asset: l.uah.id, amount: '810.74' },
        ],
      },
    },
    ...more,
  });

const rows = () => all('.it-table tbody tr');
const filters = () => text(all('.pill-filter'));
const pressed = () => text(all('.pill-filter[aria-pressed="true"]'));
const pill = (label: string) =>
  all<HTMLButtonElement>('.pill-filter').find((b) => b.textContent?.trim() === label)!;
const submit = async (label = 'Зберегти') => {
  button(label).click();
  await settle();
};
const check = async (index: number) => {
  rows()[index]!.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click();
  await settle();
};

describe('source page: settings', () => {
  afterEach(cleanUp);

  it('starts a new source on the row hash and the review, with the first mapper and no address yet', async () => {
    const l = books();
    await startApp(l.state, '/imports/sources/new');
    expect($<HTMLInputElement>('#sf-name').value).toBe('');
    expect($<HTMLSelectElement>('#sf-mapper').selectedOptions[0]?.textContent?.trim()).toBe(
      'Monobank — вебхук',
    );
    expect(text(all('[aria-label="Ключ дедуплікації"] button.on'))).toEqual(['Хеш рядка']);
    expect(text(all('[aria-label="Коли записувати"] button.on'))).toEqual(['Перегляд']);
    expect(
      all('[aria-label="Ключ дедуплікації"] button').map((b) => b.textContent?.trim()),
    ).toEqual(['Поле', 'Кілька полів', 'Хеш рядка', 'Хеш доставки']);
    expect($('[role="switch"]').getAttribute('aria-checked')).toBe('true');
    expect(document.body.textContent).toContain('Адреса вебхука з’явиться після збереження.');
    expect(document.body.textContent).not.toContain('Новий секрет');
    expect(document.body.textContent).not.toContain('наявні елементи зберігають');
    expect($('.page').classList.contains('page-form')).toBe(true);
  });

  it('offers the mapper’s text and number fields to the key, and saves a new source with its address', async () => {
    const l = books();
    await startApp(l.state, '/imports/sources/new');
    await fill('#sf-name', 'Mono Black');
    button('Поле').click();
    await settle();
    expect(
      Array.from($<HTMLSelectElement>('#sf-key').options).map((o) => o.textContent?.trim()),
    ).toEqual(['Не вибрано', 'card', 'id', 'amount', 'description']);
    await submit('Створити');
    expect(document.body.textContent).toContain('Оберіть поле.');
    expect(l.state.sources ?? []).toEqual([]);

    await choose($<HTMLSelectElement>('#sf-key'), 'id');
    button('Автоматично').click();
    await settle();
    await submit('Створити');
    const [saved] = l.state.sources!;
    expect(saved).toMatchObject({
      name: 'Mono Black',
      mapper: l.monobank.id,
      dedup: { kind: 'Field', field: 'id' },
      commitMode: 'Auto',
      isActive: true,
    });
    expect(toasts()).toEqual([['Джерело збережено', '«Mono Black»']]);
    expect(url()).toBe(`/imports/sources/${saved!.id}`);
    expect($<HTMLInputElement>('[aria-label="Адреса вебхука"]').value).toBe(
      `${window.location.origin}/api/imports/hooks/${saved!.webhook!.secret}`,
    );
  });

  it('wants two to five fields for a key of several, in the mapper’s order', async () => {
    const l = books();
    await startApp(l.state, '/imports/sources/new');
    await fill('#sf-name', 'Mono');
    button('Кілька полів').click();
    await settle();
    expect(text(all('[role="group"] .row-check'))).toEqual([
      'card',
      'id',
      'time',
      'amount',
      'description',
    ]);
    const boxes = () => all<HTMLInputElement>('[role="group"] input');
    boxes()[1]!.click();
    await settle();
    await submit('Створити');
    expect(document.body.textContent).toContain('Оберіть від 2 до 5 полів.');
    boxes()[0]!.click();
    await settle();
    await submit('Створити');
    expect(l.state.sources![0]!.dedup).toEqual({ kind: 'Fields', fields: ['id', 'card'] });
  });

  it('keeps a loaded key of several fields of any type, in its order, when the source is renamed', async () => {
    const l = books();
    const key = ['time', 'amount', 'description'];
    const mono = source('Mono ФОП', l.monobank.id, { dedup: { kind: 'Fields', fields: key } });
    l.state.sources = [mono];
    await startApp(l.state, `/imports/sources/${mono.id}`);
    expect(all<HTMLInputElement>('[role="group"] input').map((i) => i.checked)).toEqual([
      false,
      false,
      true,
      true,
      true,
    ]);
    await fill('#sf-name', 'Mono ФОП 2');
    await submit();
    expect(l.state.sources![0]).toMatchObject({ name: 'Mono ФОП 2', dedup: { fields: key } });
  });

  it('keeps the same key when the source is turned off', async () => {
    const l = books();
    const key = ['time', 'amount', 'description'];
    const mono = source('Mono ФОП', l.monobank.id, { dedup: { kind: 'Fields', fields: key } });
    l.state.sources = [mono];
    l.state.sourceItems = { [mono.id]: [groceries(l, { status: 'Committed' })] };
    await startApp(l.state, `/imports/sources/${mono.id}`);
    button('Видалити джерело').click();
    await settle();
    button('Видалити').click();
    await settle();
    button('Вимкнути джерело').click();
    await settle();
    expect(l.state.sources![0]).toMatchObject({ isActive: false, dedup: { fields: key } });
  });

  it('drops a key field the other mapper does not have', async () => {
    const l = books();
    await startApp(l.state, '/imports/sources/new');
    button('Поле').click();
    await settle();
    await choose($<HTMLSelectElement>('#sf-key'), 'id');
    await choose($<HTMLSelectElement>('#sf-mapper'), 'Приватбанк');
    expect($<HTMLSelectElement>('#sf-key').value).toBe('');
    expect(
      Array.from($<HTMLSelectElement>('#sf-key').options).map((o) => o.textContent?.trim()),
    ).toEqual(['Не вибрано']);
  });

  it('shows a taken name on the name field', async () => {
    const l = books();
    l.state.sources = [source('Mono Black', l.monobank.id)];
    await startApp(l.state, '/imports/sources/new');
    await fill('#sf-name', 'mono black');
    await submit('Створити');
    expect(text(all('.field-error'))).toEqual(['Джерело з такою назвою вже є.']);
    expect(url()).toBe('/imports/sources/new');
  });

  it('edits a saved source: the key change is said to apply to new deliveries, saving keeps the page', async () => {
    const l = books();
    const mono = source('Mono ФОП', l.monobank.id, { dedup: { kind: 'Field', field: 'id' } });
    l.state.sources = [mono];
    await startApp(l.state, `/imports/sources/${mono.id}`);
    expect($('.page').classList.contains('page-detail')).toBe(true);
    expect(document.body.textContent).toContain(
      'Зміна діє на нові доставки; наявні елементи зберігають свої ключі.',
    );
    expect($<HTMLInputElement>('#sf-name').value).toBe('Mono ФОП');
    expect(text(all('[aria-label="Ключ дедуплікації"] button.on'))).toEqual(['Поле']);
    expect($<HTMLSelectElement>('#sf-key').value).toBe('id');
    await fill('#sf-name', 'Mono ФОП 2');
    $('[role="switch"]').click();
    await settle();
    await submit();
    expect(l.state.sources![0]).toMatchObject({ name: 'Mono ФОП 2', isActive: false });
    expect(toasts()).toEqual([['Джерело збережено', '«Mono ФОП 2»']]);
    expect(url()).toBe(`/imports/sources/${mono.id}`);
    expect($('h1').textContent).toBe('Mono ФОП 2');
  });

  it('shows the address, copies it and changes the secret after a confirmation', async () => {
    const l = books();
    const mono = source('Mono Black', l.monobank.id);
    l.state.sources = [mono];
    await startApp(l.state, `/imports/sources/${mono.id}`);
    const copy = vi.spyOn(TestBed.inject(Clipboard), 'copy').mockReturnValue(true);
    const address = `${window.location.origin}/api/imports/hooks/${mono.webhook!.secret}`;
    expect($<HTMLInputElement>('[aria-label="Адреса вебхука"]').value).toBe(address);

    button('Копіювати').click();
    await settle();
    expect(copy).toHaveBeenCalledWith(address);
    expect(toasts()).toEqual([['Адресу скопійовано', 'Вставте її в налаштуваннях вебхука банку']]);

    button('Новий секрет').click();
    await settle();
    expect(dialog().textContent).toContain('Стара адреса одразу перестане приймати дані');
    button('Згенерувати').click();
    await settle();
    const fresh = l.state.sources![0]!.webhook!.secret;
    expect(fresh).not.toBe(mono.webhook!.secret);
    expect($<HTMLInputElement>('[aria-label="Адреса вебхука"]').value).toBe(
      `${window.location.origin}/api/imports/hooks/${fresh}`,
    );
    expect(toasts().at(-1)).toEqual(['Секрет змінено', 'Оновіть адресу в банку']);
  });

  it('does not rotate the secret when the dialog is cancelled', async () => {
    const l = books();
    const mono = source('Mono Black', l.monobank.id);
    l.state.sources = [mono];
    await startApp(l.state, `/imports/sources/${mono.id}`);
    button('Новий секрет').click();
    await settle();
    button('Скасувати').click();
    await settle();
    expect(l.state.sources![0]!.webhook!.secret).toBe(mono.webhook!.secret);
  });

  it('deletes a source after a confirmation', async () => {
    const l = books();
    const mono = source('Mono Black', l.monobank.id);
    l.state.sources = [mono];
    await startApp(l.state, `/imports/sources/${mono.id}`);
    button('Видалити джерело').click();
    await settle();
    expect(dialog().textContent).toContain('Джерело «Mono Black»');
    button('Видалити').click();
    await settle();
    expect(l.state.sources).toEqual([]);
    expect(toasts()).toEqual([['Джерело видалено', '«Mono Black»']]);
    expect(url()).toBe('/imports');
  });

  it('refuses to delete a source with entries, and offers to turn it off', async () => {
    const l = books();
    const mono = source('Mono Black', l.monobank.id);
    l.state.sources = [mono];
    l.state.sourceItems = { [mono.id]: [groceries(l, { status: 'Committed' })] };
    await startApp(l.state, `/imports/sources/${mono.id}`);
    button('Видалити джерело').click();
    await settle();
    button('Видалити').click();
    await settle();
    expect(l.state.sources).toHaveLength(1);
    expect($('[role="alert"]').textContent).toContain(
      'З цього джерела вже записано операції, тож видалити його не можна.',
    );
    button('Вимкнути джерело').click();
    await settle();
    expect(l.state.sources![0]!.isActive).toBe(false);
    expect(toasts()).toEqual([['Джерело вимкнено', undefined]]);
    expect(document.body.textContent).not.toContain('Вимкнути джерело');
    expect($('[role="switch"]').getAttribute('aria-checked')).toBe('false');
  });

  it('shows a summary of the settings for the phone, opened by «Змінити»', async () => {
    const l = books();
    const mono = source('Mono ФОП', l.monobank.id, { dedup: { kind: 'Field', field: 'id' } });
    l.state.sources = [mono];
    await startApp(l.state, `/imports/sources/${mono.id}`);
    expect($('.sp-summary').textContent).toContain('Вебхук · Перегляд');
    expect($('.sp-summary').textContent).toContain('мапер «Monobank — вебхук» · ключ id');
    expect($('.detail-main').classList.contains('sp-off')).toBe(true);
    button('Змінити').click();
    await settle();
    expect($('.detail-main').classList.contains('sp-off')).toBe(false);
    expect($('.sp-summary').classList.contains('sp-summary-hidden')).toBe(true);
  });

  it('shows a source that is gone', async () => {
    const l = books();
    await startApp(l.state, '/imports/sources/999');
    expect($('.empty h3, ws-error-state h3').textContent).toBe('Не вдалося завантажити джерело');
  });
});

describe('source page: items', () => {
  afterEach(cleanUp);

  function setup(items: (l: Books) => ItemView[], pending?: boolean) {
    const l = books();
    const mono = source('Mono ФОП', l.monobank.id, { dedup: { kind: 'Field', field: 'id' } });
    l.state.sources = [mono];
    l.state.sourceItems = { [mono.id]: items(l) };
    return { l, mono, pending };
  }

  it('opens on «Очікують» when there are pending items, with every status to choose', async () => {
    const { l, mono } = setup((l) => [groceries(l), groceries(l, { dedupKey: 'Zx8' })]);
    await startApp(l.state, `/imports/sources/${mono.id}`);
    expect(filters()).toEqual([
      'Очікують · 2',
      'Усі',
      'Записано · 0',
      'Записується · 0',
      'Пропущено · 0',
      'Помилка · 0',
      'Дублікат · 0',
      'Відхилено · 0',
    ]);
    expect(pressed()).toEqual(['Очікують · 2']);
    expect(rows()).toHaveLength(2);
    expect(text(Array.from(rows()[0]!.querySelectorAll('td')))).toEqual([
      'Вибрати',
      expect.stringMatching(/^сьогодні \d{2}:\d{2}$/),
      'СільпоZx9',
      'Mono Black',
      '−810,74 ₴',
      'Продукти',
      'Очікує',
    ]);
  });

  it('opens on «Усі» when nothing is pending, and filters by a status', async () => {
    const { l, mono } = setup((l) => [
      groceries(l, { status: 'Committed', entry: '5' as never }),
      groceries(l, { status: 'Discarded' }),
    ]);
    await startApp(l.state, `/imports/sources/${mono.id}`);
    expect(pressed()).toEqual(['Усі']);
    expect(rows()).toHaveLength(2);
    pill('Відхилено · 1').click();
    await settle();
    expect(pressed()).toEqual(['Відхилено · 1']);
    expect(text(all('.it-table tbody .c-st'))).toEqual(['Відхилено']);
    expect(all('.it-table tbody input')).toHaveLength(0);
  });

  it('says nothing is there for a status without items', async () => {
    const { l, mono } = setup(() => []);
    await startApp(l.state, `/imports/sources/${mono.id}`);
    expect(document.body.textContent).toContain('Елементів із цим станом немає.');
    expect(document.body.textContent).not.toContain('Записати всі');
  });

  it('explains each status under the row', async () => {
    const { l, mono } = setup((l) => [
      item('Skipped', {
        fields: [{ name: 'description', value: 'Переказ з картки' }],
        outcome: { kind: 'Skipped', reason: { kind: 'AccountUnresolved', value: '7aKw' } },
      }),
      groceries(l, {
        status: 'Failed',
        outcome: {
          kind: 'Drafted',
          problems: [{ kind: 'AssetNotSupported', account: l.monoBlack.id, asset: l.usd.id }],
          draft: {
            datetime: hours(30),
            description: 'Amazon',
            kind: 'Spending',
            tags: [],
            postings: [
              { account: l.monoBlack.id, asset: l.usd.id, amount: '-42.99' },
              { account: l.groceries.id, asset: l.usd.id, amount: '42.99' },
            ],
          },
        },
      }),
      groceries(l, { status: 'Duplicate', dedupKey: 'Zx10' }),
      groceries(l, { status: 'Committing', dedupKey: 'Zx11' }),
      groceries(l, { status: 'Committed', entry: '77' as never, dedupKey: 'Zx12' }),
    ]);
    l.state.mappers![0] = {
      ...l.state.mappers![0]!,
      bindings: { ...l.state.mappers![0]!.bindings, description: 'description' },
    };
    await startApp(l.state, `/imports/sources/${mono.id}`);
    const notes = rows().map((r) => text(Array.from(r.querySelectorAll<HTMLElement>('.it-note'))));
    expect(notes[0]).toEqual([
      'Рахунок не знайдено: 7aKw',
      'Додайте його в довідник «Картки Mono» — і рядок стане операцією.',
    ]);
    expect(rows()[0]!.querySelector('.it-title')!.textContent).toBe('Переказ з картки');
    expect(notes[1]).toEqual(['Рахунок Mono Black не приймає USD.']);
    expect(rows()[1]!.querySelector('.it-note.neg')).not.toBeNull();
    expect(notes[2]).toEqual(['Ключ Zx10 уже має елемент.']);
    expect(notes[3]).toEqual([
      'Записування перервалось. Перевірте журнал і відхиліть елемент, якщо операція вже є.',
    ]);
    expect(notes[4]).toEqual(['Відкрити операцію ›']);
    expect(rows()[4]!.querySelector('a')!.getAttribute('href')).toBe('/entries/77');
    expect(text(all('.it-table tbody .c-st'))).toEqual([
      'Пропущено',
      'Помилка',
      'Дублікат',
      'Записується',
      'Записано',
    ]);
  });

  it('shows the fee under the row', async () => {
    const { l, mono } = setup((l) => [
      groceries(l, {
        outcome: {
          kind: 'Drafted',
          problems: [],
          draft: {
            datetime: hours(1),
            description: 'Нова пошта',
            kind: 'Spending',
            tags: [],
            postings: [
              { account: l.monoBlack.id, asset: l.uah.id, amount: '-95' },
              { account: l.groceries.id, asset: l.uah.id, amount: '95' },
              { account: l.monoBlack.id, asset: l.uah.id, amount: '-2.5' },
              { account: l.commission.id, asset: l.uah.id, amount: '2.5' },
            ],
          },
        },
      }),
    ]);
    await startApp(l.state, `/imports/sources/${mono.id}`);
    expect(squash(text(Array.from(rows()[0]!.querySelectorAll<HTMLElement>('.it-note')))[0])).toBe(
      squash('+ комісія −2,50 ₴ → Комісії'),
    );
  });

  it('selects pending items and writes them', async () => {
    const { l, mono } = setup((l) => [groceries(l), groceries(l, { dedupKey: 'Zx8' })]);
    await startApp(l.state, `/imports/sources/${mono.id}`);
    expect(document.querySelector('.sel-bar')).toBeNull();
    await check(0);
    expect(text(all('.sel-bar b'))).toEqual(['Вибрано 1']);
    button('Записати').click();
    await settle();
    expect(l.state.commits).toEqual([[l.state.sourceItems![mono.id]![0]!.id]]);
    expect(toasts()).toEqual([['Елементи записано', 'Записано: 1']]);
    expect(document.querySelector('.sel-bar')).toBeNull();
    expect(pressed()).toEqual(['Очікують · 1']);
    expect(filters()).toContain('Записано · 1');
    expect(rows()).toHaveLength(1);
    pill('Усі').click();
    await settle();
    expect(text(all('.it-table tbody .c-st'))).toEqual(['Записано', 'Очікує']);
    expect(all('.it-table tbody a').map((a) => a.getAttribute('href'))[0]).toMatch(/^\/entries\//);
  });

  it('lets an interrupted item be rejected, but not written', async () => {
    const { l, mono } = setup((l) => [
      groceries(l),
      groceries(l, { status: 'Committing', dedupKey: 'Zx11' }),
    ]);
    await startApp(l.state, `/imports/sources/${mono.id}`);
    pill('Усі').click();
    await settle();
    expect(rows()).toHaveLength(2);
    await check(1);
    expect(text(all('.sel-bar b'))).toEqual(['Вибрано 1']);
    const write = button('Записати');
    expect(write.disabled).toBe(true);
    button('Відхилити').click();
    await settle();
    expect(l.state.sourceItems![mono.id]!.map((i) => i.status)).toEqual(['Pending', 'Discarded']);
  });

  it('writes only a selection of pending items', async () => {
    const { l, mono } = setup((l) => [
      groceries(l),
      groceries(l, { status: 'Committing', dedupKey: 'Zx11' }),
    ]);
    await startApp(l.state, `/imports/sources/${mono.id}`);
    pill('Усі').click();
    await settle();
    await check(0);
    expect(button('Записати').disabled).toBe(false);
    await check(1);
    expect(button('Записати').disabled).toBe(true);
  });

  it('rejects the selected items', async () => {
    const { l, mono } = setup((l) => [groceries(l), groceries(l, { dedupKey: 'Zx8' })]);
    await startApp(l.state, `/imports/sources/${mono.id}`);
    $<HTMLInputElement>('.it-table thead input').click();
    await settle();
    expect(text(all('.sel-bar b'))).toEqual(['Вибрано 2']);
    button('Відхилити').click();
    await settle();
    expect(toasts()).toEqual([['Елементи відхилено', 'Відхилено: 2']]);
    expect(l.state.sourceItems![mono.id]!.map((i) => i.status)).toEqual(['Discarded', 'Discarded']);
    expect(rows()).toHaveLength(0);
  });

  it('writes all pending items at once, and shows items that failed to be written', async () => {
    const { l, mono } = setup((l) => [groceries(l), groceries(l, { dedupKey: 'Zx8' })]);
    l.state.commitFails = [l.state.sourceItems![mono.id]![1]!.id];
    await startApp(l.state, `/imports/sources/${mono.id}`);
    button('Записати всі').click();
    await settle();
    expect(l.state.commits).toEqual([l.state.sourceItems![mono.id]!.map((i) => i.id)]);
    expect(toasts()).toEqual([['Елементи записано', 'Записано: 1 · Помилок: 1']]);
  });

  it('asks before rejecting all pending items', async () => {
    const { l, mono } = setup((l) => [groceries(l), groceries(l, { dedupKey: 'Zx8' })]);
    await startApp(l.state, `/imports/sources/${mono.id}`);
    button('Відхилити всі').click();
    await settle();
    expect(dialog().textContent).toContain('Відхилити всі, що очікують?');
    button('Скасувати').click();
    await settle();
    expect(l.state.sourceItems![mono.id]!.map((i) => i.status)).toEqual(['Pending', 'Pending']);
    button('Відхилити всі').click();
    await settle();
    dialog()
      .querySelectorAll('button')
      .forEach((b) => b.textContent?.trim() === 'Відхилити всі' && b.click());
    await settle();
    expect(l.state.sourceItems![mono.id]!.map((i) => i.status)).toEqual(['Discarded', 'Discarded']);
  });

  it('loads the next page on «Показати ще»', async () => {
    const { l, mono } = setup((l) =>
      [1, 2, 3].map((n) => groceries(l, { dedupKey: `K${n}`, status: 'Committed' })),
    );
    l.state.itemsPageSize = 2;
    await startApp(l.state, `/imports/sources/${mono.id}`);
    expect(rows()).toHaveLength(2);
    button('Показати ще').click();
    await settle();
    expect(rows()).toHaveLength(3);
    expect(all('button').some((b) => b.textContent?.trim() === 'Показати ще')).toBe(false);
  });

  it('re-maps after a confirmation and shows the counts', async () => {
    const { l, mono } = setup((l) => [
      item('Skipped', { outcome: { kind: 'Skipped', reason: { kind: 'ZeroAmount' } } }),
      item('Skipped', { outcome: { kind: 'Skipped', reason: { kind: 'ZeroAmount' } } }),
      groceries(l, { status: 'Committed' }),
    ]);
    l.state.remapItem = (i) => groceries(l, { id: i.id, delivery: i.delivery, index: i.index });
    await startApp(l.state, `/imports/sources/${mono.id}`);
    button('Перемапити').click();
    await settle();
    expect(dialog().textContent).toContain('Записані й відхилені не зміняться.');
    button('Скасувати').click();
    await settle();
    expect(l.state.remaps ?? 0).toBe(0);
    button('Перемапити').click();
    await settle();
    dialog()
      .querySelectorAll('button')
      .forEach((b) => b.textContent?.trim() === 'Перемапити' && b.click());
    await settle();
    expect(l.state.remaps).toBe(1);
    expect(toasts()).toEqual([['Перемаплено', 'Очікує: 2']]);
    expect(filters()[0]).toBe('Очікують · 2');
    expect(text(all('.it-table tbody .c-st'))).toEqual(['Очікує', 'Очікує', 'Записано']);
  });

  it('puts the items and the deliveries in tabs on the phone layout', async () => {
    const { l, mono } = setup((l) => [groceries(l)]);
    await startApp(l.state, `/imports/sources/${mono.id}`);
    expect(text(all('.sp-tabs [role="tab"]'))).toEqual(['Елементи 1', 'Доставки']);
    const panes = () =>
      all('ws-source-items, ws-source-deliveries').map((e) => e.classList.contains('sp-off'));
    expect(panes()).toEqual([false, true]);
    button('Доставки').click();
    await settle();
    expect(panes()).toEqual([true, false]);
  });
});

describe('source page: deliveries', () => {
  afterEach(cleanUp);

  function setup() {
    const l = books();
    const mono = source('Mono Black', l.monobank.id, { lastDeliveryAt: hours(1) });
    const ok = delivery({
      receivedAt: hours(1),
      counts: [
        { status: 'Committed', count: 1 },
        { status: 'Duplicate', count: 2 },
        { status: 'Failed', count: 0 },
      ],
    });
    const broken = delivery({
      receivedAt: hours(30),
      problem: { kind: 'Unreadable', reason: 'очікували JSON' },
    });
    const big = delivery({ receivedAt: hours(50), problem: { kind: 'TooLarge' } });
    l.state.sources = [mono];
    l.state.sourceDeliveries = { [mono.id]: [ok, broken, big] };
    l.state.payloads = {
      [ok.id]: '{"type":"StatementItem","data":{"id":"Zx12"}}',
      [broken.id]: '<html>',
    };
    return { l, mono, ok, broken, big };
  }

  it('lists the deliveries with their counts and problems', async () => {
    const { l, mono } = setup();
    await startApp(l.state, `/imports/sources/${mono.id}`);
    const list = all('.dl-row');
    expect(list).toHaveLength(3);
    expect(
      text(Array.from(list[0]!.querySelectorAll<HTMLElement>('.row-title, .row-sub, .pill'))),
    ).toEqual([expect.stringMatching(/^сьогодні/), '3 рядки', '1 записано', '2 дублікати']);
    expect(text(Array.from(list[1]!.querySelectorAll<HTMLElement>('.row-sub, .pill')))).toEqual([
      'Не читається: очікували JSON',
      'Не читається',
    ]);
    expect(text(Array.from(list[2]!.querySelectorAll<HTMLElement>('.row-sub')))).toEqual([
      'Завелика: вміст не збережено',
    ]);
  });

  it('opens the raw payload, pretty-printed when it is JSON', async () => {
    const { l, mono } = setup();
    await startApp(l.state, `/imports/sources/${mono.id}`);
    all('.dl-row')[0]!.click();
    await settle();
    expect(dialog().querySelector('pre')!.textContent).toBe(
      '{\n  "type": "StatementItem",\n  "data": {\n    "id": "Zx12"\n  }\n}',
    );
    const copy = vi.spyOn(TestBed.inject(Clipboard), 'copy').mockReturnValue(true);
    button('Копіювати').click();
    await settle();
    expect(copy).toHaveBeenCalledTimes(1);
    button('Закрити').click();
    await settle();
    all('.dl-row')[1]!.click();
    await settle();
    expect(dialog().querySelector('pre')!.textContent).toBe('<html>');
  });

  it('says so when a payload was not kept', async () => {
    const { l, mono } = setup();
    await startApp(l.state, `/imports/sources/${mono.id}`);
    all('.dl-row')[2]!.click();
    await settle();
    expect(dialog().textContent).toContain('Вміст не збережено');
    expect(dialog().querySelector('pre')).toBeNull();
  });

  it('says a new source has had no deliveries', async () => {
    const l = books();
    const mono = source('Mono Black', l.monobank.id);
    l.state.sources = [mono];
    await startApp(l.state, `/imports/sources/${mono.id}`);
    expect(document.body.textContent).toContain('Джерело ще нічого не отримало.');
  });
});

describe('mapper page: sources in the way', () => {
  afterEach(cleanUp);

  it('names the sources that use the mapper when it cannot be deleted', async () => {
    const l = books();
    l.state.sources = [source('Mono Black', l.monobank.id), source('Mono ФОП', l.monobank.id)];
    await startApp(l.state, `/imports/mappers/${l.monobank.id}`);
    button('Видалити мапер').click();
    await settle();
    button('Видалити').click();
    await settle();
    expect(l.state.mappers).toHaveLength(2);
    expect(document.body.textContent).toContain(
      'Мапер використовують джерела «Mono Black» і «Mono ФОП».',
    );
  });

  it('names the sources whose key field the mapper drops', async () => {
    const l = books();
    l.state.sources = [
      source('Mono Black', l.monobank.id, { dedup: { kind: 'Field', field: 'id' } }),
    ];
    await startApp(l.state, `/imports/mappers/${l.monobank.id}`);
    $('[aria-label="Видалити поле 2"]').click();
    await settle();
    $<HTMLFormElement>('#mapper-form').dispatchEvent(new Event('submit'));
    await settle();
    expect(document.body.textContent).toContain('Поле id — ключ дедуплікації джерел «Mono Black».');
    expect(url()).toBe(`/imports/mappers/${l.monobank.id}`);
  });
});
