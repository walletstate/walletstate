import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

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
import { cleanUp, settle, startApp } from '../../../testing/test-app';
import type { LookupEntry, TargetId } from '../../api/generated';

const url = () => TestBed.inject(Router).url;
const label = (name: string) => `[aria-label="${name}"]`;
const target = (id: string) => id as TargetId;

const range = (from: string, to: string, to2: string): LookupEntry => ({
  match: { kind: 'Range', from, to },
  target: target(to2),
});
const exact = (value: string, to: string): LookupEntry => ({
  match: { kind: 'Exact', text: value },
  target: target(to),
});

async function submit(): Promise<void> {
  $<HTMLFormElement>('form').dispatchEvent(new Event('submit'));
  await settle();
}

function books() {
  return ledger();
}

describe('lookup page', () => {
  afterEach(cleanUp);

  it('creates a lookup of accounts with a range record, shows a toast and goes back to the list', async () => {
    const l = books();
    await startApp(l.state, '/imports/lookups/new');
    await fill('#lk-name', 'MCC');
    button('Додати запис').click();
    await settle();
    await choose($<HTMLSelectElement>(label('Як порівнювати, запис 1')), 'Діапазон');
    await fill(label('Від, запис 1'), '5411');
    await fill(label('До, запис 1'), '5411');
    await choose($<HTMLSelectElement>(label('Рахунок або категорія, запис 1')), 'Продукти');
    await submit();

    expect(l.state.lookups).toHaveLength(1);
    expect(l.state.lookups![0]).toMatchObject({
      name: 'MCC',
      target: 'Account',
      entries: [range('5411', '5411', l.groceries.id)],
    });
    expect(toasts()).toEqual([['Довідник збережено', '«MCC»']]);
    expect(url()).toBe('/imports/lookups');
  });

  it('offers only active accounts that are not system ones, and assets for an asset lookup', async () => {
    const l = books();
    await startApp(l.state, '/imports/lookups/new');
    button('Додати запис').click();
    await settle();
    const names = (select: HTMLSelectElement) =>
      Array.from(select.options).map((o) => o.textContent?.trim());
    const accounts = names($<HTMLSelectElement>(label('Рахунок або категорія, запис 1')));
    expect(accounts).toContain('Mono Black');
    expect(accounts).toContain('Продукти');
    expect(accounts).not.toContain('Privat');
    expect(accounts).not.toContain('Unsorted');

    button('Активи').click();
    await settle();
    button('Додати запис').click();
    await settle();
    expect(names($<HTMLSelectElement>(label('Актив, запис 1')))).toEqual([
      'Не вибрано',
      'UAH · Гривня',
      'USD · Долар США',
    ]);
  });

  it('shows the checks before sending: a range upside down and an empty value', async () => {
    const l = books();
    await startApp(l.state, '/imports/lookups/new');
    await fill('#lk-name', 'MCC');
    button('Додати запис').click();
    button('Додати запис').click();
    await settle();
    await choose($<HTMLSelectElement>(label('Як порівнювати, запис 2')), 'Діапазон');
    await fill(label('Від, запис 2'), '5814');
    await fill(label('До, запис 2'), '5811');
    await submit();
    expect(text(all('.field-error'))).toEqual(
      expect.arrayContaining([
        'Введіть значення.',
        'Верхня межа не може бути меншою за нижню.',
        'Оберіть, що знайти.',
      ]),
    );
    expect(l.state.lookups).toEqual([]);
  });

  it('shows the name taken on the name field', async () => {
    const l = books();
    l.state.lookups = [lookup('Картки Mono')];
    await startApp(l.state, '/imports/lookups/new');
    await fill('#lk-name', 'картки mono');
    await submit();
    expect(text(all('.field-error'))).toEqual(['Довідник із такою назвою вже є.']);
    expect(url()).toBe('/imports/lookups/new');
  });

  it('shows a refused account on the record that holds it', async () => {
    const l = books();
    l.state.lookups = [lookup('MCC', 'Account', { entries: [exact('4121', l.salary.id)] })];
    await startApp(l.state, `/imports/lookups/${l.state.lookups[0]!.id}`);
    l.state.importsFailure = { error: 'LookupAccountNotFound', details: { account: l.salary.id } };
    await submit();
    expect(text(all('.field-error'))).toEqual(['Цей рахунок не знайдено або його архівовано']);
    expect(all('.form-error')).toHaveLength(0);
  });

  it('edits an existing lookup: the kind is locked, records move and the default is kept', async () => {
    const l = books();
    const mcc = lookup('MCC', 'Account', {
      entries: [exact('4121', l.salary.id), range('5411', '5411', l.groceries.id)],
      default: target(l.commission.id),
    });
    l.state.lookups = [mcc];
    await startApp(l.state, `/imports/lookups/${mcc.id}`);
    expect($('h1').textContent).toBe('MCC');
    expect(all<HTMLButtonElement>('.segmented button').every((b) => b.disabled)).toBe(true);
    expect($<HTMLButtonElement>(label('Посунути запис 1 вище')).disabled).toBe(true);
    expect($<HTMLButtonElement>(label('Посунути запис 2 нижче')).disabled).toBe(true);
    expect($<HTMLSelectElement>('#lk-default').selectedOptions[0]?.textContent?.trim()).toBe(
      'Комісії',
    );

    $<HTMLButtonElement>(label('Посунути запис 2 вище')).click();
    await settle();
    await submit();
    expect(l.state.lookups![0]!.entries).toEqual([
      range('5411', '5411', l.groceries.id),
      exact('4121', l.salary.id),
    ]);
    expect(l.state.lookups![0]!.default).toBe(l.commission.id);
    expect(url()).toBe('/imports/lookups');
  });

  it('turns only the «вище» caret upside down', async () => {
    const l = books();
    const mcc = lookup('MCC', 'Account', {
      entries: [exact('4121', l.salary.id), range('5411', '5411', l.groceries.id)],
    });
    l.state.lookups = [mcc];
    await startApp(l.state, `/imports/lookups/${mcc.id}`);
    // ws-icon's host is display: contents (a transform on it does nothing): the turn is on the wrapper span
    const up = $(label('Посунути запис 1 вище')).querySelector('.icon-up')!;
    expect(up.tagName).toBe('SPAN');
    expect(up.querySelector('ws-icon')).not.toBeNull();
    expect(getComputedStyle(up).display).not.toBe('contents');
    expect(getComputedStyle(up).transform).toMatch(/rotate\(180deg\)|matrix\(-1, ?0/);
    const down = $(label('Посунути запис 1 нижче'));
    expect(down.querySelector('.icon-up')).toBeNull();
    expect(getComputedStyle(down.querySelector('ws-icon')!).transform).not.toMatch(/rotate|matrix/);
    expect(getComputedStyle(down.querySelector('svg')!).transform).not.toMatch(/rotate|matrix/);
  });

  it('separates the default label from its hint with one space', async () => {
    await startApp(books().state, '/imports/lookups/new');
    expect($('label[for="lk-default"]').textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Типово · якщо нічого не підійшло',
    );
  });

  it('removes a record', async () => {
    const l = books();
    const mcc = lookup('MCC', 'Account', {
      entries: [exact('4121', l.salary.id), exact('5411', l.groceries.id)],
    });
    l.state.lookups = [mcc];
    await startApp(l.state, `/imports/lookups/${mcc.id}`);
    $<HTMLButtonElement>(label('Видалити запис 1')).click();
    await settle();
    await submit();
    expect(l.state.lookups![0]!.entries).toEqual([exact('5411', l.groceries.id)]);
  });

  it('refuses to delete a lookup a mapper uses and names the mapper', async () => {
    const l = books();
    const mcc = lookup('MCC', 'Account');
    l.state.lookups = [mcc];
    l.state.mappers = [
      mapper('Monobank — вебхук', {
        bindings: {
          account: { fixed: l.monoBlack.id },
          amount: 'amount',
          datetime: 'time',
          counterpart: { lookup: mcc.id, fields: ['mcc'] },
          fees: [],
          tags: [],
        },
      }),
    ];
    await startApp(l.state, `/imports/lookups/${mcc.id}`);
    button('Видалити довідник').click();
    await settle();
    expect(dialog().textContent).toContain('Довідник «MCC» буде видалено');
    button('Видалити').click();
    await settle();
    expect(text(all('.form-error'))).toEqual([
      'Довідник використовують мапери «Monobank — вебхук». Спершу приберіть його з них.',
    ]);
    expect(l.state.lookups).toHaveLength(1);
    expect(url()).toBe(`/imports/lookups/${mcc.id}`);
  });

  it('deletes a lookup nothing uses after the confirmation', async () => {
    const l = books();
    const mcc = lookup('MCC', 'Account');
    l.state.lookups = [mcc];
    await startApp(l.state, `/imports/lookups/${mcc.id}`);
    button('Видалити довідник').click();
    await settle();
    button('Видалити').click();
    await settle();
    expect(l.state.lookups).toEqual([]);
    expect(toasts()).toEqual([['Довідник видалено', '«MCC»']]);
    expect(url()).toBe('/imports/lookups');
  });

  it('puts the form on the form layout with a way back to the lookups', async () => {
    await startApp(books().state, '/imports/lookups/new');
    expect(document.querySelector('.scroll-area .page')?.classList.contains('page-form')).toBe(
      true,
    );
    expect($('.topbar-back').textContent).toBe('Імпорт · Довідники');
  });
});
