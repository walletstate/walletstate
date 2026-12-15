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
import type {
  AccountId,
  Field,
  MapperPreview as Preview,
  PreviewBody,
  TargetId,
} from '../../api/generated';
import { PreviewDelay } from './mapper-preview';

const url = () => TestBed.inject(Router).url;
const label = (name: string) => `[aria-label="${name}"]`;
const select = (name: string) => $<HTMLSelectElement>(label(name));
const options = (el: HTMLSelectElement) => Array.from(el.options).map((o) => o.textContent?.trim());
const squash = (t: string | undefined) => (t ?? '').replace(/\s/g, '');
const nothing = { decimalComma: false, scale: 0, negate: false };

const field = (name: string, source: string, type: Field['type'], more = {}): Field => ({
  name,
  source,
  type,
  transform: { ...nothing, ...more },
});

const webhook = `{"data":{"account":"abc","statementItem":{"id":"Zx1","time":1733822400}}}`;

async function pastSettles(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, PreviewDelay + 150));
  await settle();
}

async function paste(sample: string): Promise<void> {
  await fill(label('Зразок даних'), sample);
  await pastSettles();
}

function books() {
  const l = ledger();
  const cards = lookup('Картки Mono', 'Account', {
    entries: [
      { match: { kind: 'Exact', text: 'abc' }, target: l.monoBlack.id as string as TargetId },
    ],
  });
  const mcc = lookup('MCC', 'Account', {
    entries: [
      {
        match: { kind: 'Range', from: '5411', to: '5411' },
        target: l.groceries.id as string as TargetId,
      },
    ],
  });
  const currencies = lookup('Валюти', 'Asset');
  const monobank = mapper('Monobank — вебхук', {
    extract: {
      itemsPath: 'data.statementItem',
      fields: [
        field('card', '$.data.account', 'Text'),
        field('id', 'id', 'Text'),
        field('time', 'time', 'DateTime', { format: 'EpochSeconds' }),
        field('amount', 'amount', 'Number', { scale: 2 }),
        field('mcc', 'mcc', 'Text'),
        field('description', 'description', 'Text'),
        field('fee', 'commissionRate', 'Number', { scale: 2 }),
      ],
    },
    bindings: {
      account: { lookup: cards.id, field: 'card' },
      amount: 'amount',
      datetime: 'time',
      description: 'description',
      counterpart: { lookup: mcc.id, fields: ['mcc', 'description'] },
      fees: [{ field: 'fee', category: l.commission.id }],
      tags: [{ key: 'mcc', field: 'mcc' }],
    },
  });
  l.state.lookups = [cards, mcc, currencies];
  l.state.mappers = [monobank];
  return { ...l, cards, mcc, currencies, monobank };
}

const groceryDraft = (l: ReturnType<typeof books>): Preview => ({
  total: 2,
  rows: [
    {
      index: 0,
      fields: [],
      problems: [],
      outcome: {
        kind: 'Drafted',
        problems: [],
        draft: {
          datetime: '2024-12-10T09:20:00Z',
          description: 'Сільпо',
          kind: 'Spending',
          tags: [{ key: 'mcc', value: '5411' }],
          postings: [
            { account: l.monoBlack.id, asset: l.uah.id, amount: '-810.74' },
            { account: l.groceries.id, asset: l.uah.id, amount: '810.74' },
          ],
        },
      },
    },
    {
      index: 1,
      fields: [],
      problems: [],
      outcome: { kind: 'Skipped', reason: { kind: 'AccountUnresolved', value: 'xyz' } },
    },
  ],
});

async function save(): Promise<void> {
  $<HTMLFormElement>('#mapper-form').dispatchEvent(new Event('submit'));
  await settle();
}

describe('mapper page', () => {
  afterEach(cleanUp);

  it('shows a saved mapper in its three sections with the bindings picked', async () => {
    const l = books();
    await startApp(l.state, `/imports/mappers/${l.monobank.id}`);
    expect($('h1').textContent).toBe('Monobank — вебхук');
    expect(text(all('.card-head h3'))).toEqual([
      'Формат і рядки',
      'Поля',
      'Операція',
      'Перевірка на зразку',
    ]);
    expect($<HTMLInputElement>('#mp-path').value).toBe('data.statementItem');
    expect(all('.mp-t tbody tr')).toHaveLength(7);
    expect(select('Довідник рахунків').selectedOptions[0]?.textContent?.trim()).toBe('Картки Mono');
    expect(select('Довідник контрагента').selectedOptions[0]?.textContent?.trim()).toBe('MCC');
    expect(text(all('.tag')).map(squash)).toEqual(['1mcc×', '2description×']);
    expect(select('Поле комісії 1').value).toBe('fee');
    expect(select('Категорія комісії 1').selectedOptions[0]?.textContent?.trim()).toBe('Комісії');
    expect($<HTMLInputElement>(label('Ключ тегу 1')).value).toBe('mcc');
  });

  it('offers for each binding only the fields of the type it needs', async () => {
    const l = books();
    await startApp(l.state, `/imports/mappers/${l.monobank.id}`);
    expect(options(select('Поле суми'))).toEqual(['Не вибрано', 'amount', 'fee']);
    expect(options(select('Поле дати'))).toEqual(['Не вибрано', 'time']);
    expect(options(select('Поле опису'))).toEqual([
      'Не вибрано',
      'card',
      'id',
      'mcc',
      'description',
    ]);
    expect(options(select('Поле комісії 1'))).toEqual(['Не вибрано', 'amount', 'fee']);
  });

  it('carries the bindings along when a field is renamed, and drops them when it is removed', async () => {
    const l = books();
    await startApp(l.state, `/imports/mappers/${l.monobank.id}`);
    await fill(label('Назва поля, рядок 4'), 'sum');
    expect(select('Поле суми').value).toBe('sum');
    $<HTMLButtonElement>(label('Видалити поле 7')).click();
    await settle();
    expect(select('Поле комісії 1').value).toBe('');
  });

  it('does not call the preview while the sample is empty', async () => {
    const l = books();
    await startApp(l.state, `/imports/mappers/${l.monobank.id}`);
    await fill('#mp-path', 'data');
    await pastSettles();
    expect(l.state.previews).toEqual([]);
  });

  it('tries the mapper as edited on the sample once the changes pause, and the latest wins', async () => {
    const l = books();
    l.state.previewReply = (body) => ({
      ...groceryDraft(l),
      total: body.mapper.name === 'Monobank — вебхук' ? 2 : 1,
    });
    await startApp(l.state, `/imports/mappers/${l.monobank.id}`);
    await fill(label('Зразок даних'), '{');
    await fill(label('Зразок даних'), webhook);
    await fill('#mp-name', 'Monobank 2');
    await pastSettles();
    const asked = l.state.previews as PreviewBody[];
    expect(asked).toHaveLength(1);
    expect(asked[0]!.sample).toBe(webhook);
    expect(asked[0]!.mapper.name).toBe('Monobank 2');
    expect(asked[0]!.mapper.extract.itemsPath).toBe('data.statementItem');
    expect(text(all('.pv-summary'))[0]).toContain('1 рядок');

    select('Довідник контрагента').value = '';
    await choose(select('Довідник контрагента'), 'Без довідника');
    await pastSettles();
    expect(l.state.previews).toHaveLength(2);
    expect(l.state.previews![1]!.mapper.bindings.counterpart).toBeNull();
  });

  it('shows the drafts as postings and the skipped row with its reason and the hint', async () => {
    const l = books();
    l.state.previewReply = () => groceryDraft(l);
    await startApp(l.state, `/imports/mappers/${l.monobank.id}`);
    await paste(webhook);
    expect(text(all('.pv-summary .pill'))).toEqual(['1 операція', '1 пропущено']);
    const rows = all('.pv-row');
    expect(squash(rows[0]!.querySelector('.pv-head')?.textContent ?? '')).toBe(
      squash('#1 10.12.2024 11:20 Сільпо Витрата'),
    );
    expect(text(Array.from(rows[0]!.querySelectorAll<HTMLElement>('.pv-post > *')))).toEqual([
      'Mono Black',
      '−810,74 ₴',
      'Продукти',
      '+810,74 ₴',
    ]);
    expect(text([rows[0]!.querySelector<HTMLElement>('.field-hint')!])).toEqual(['mcc=5411']);
    expect(
      text(Array.from(rows[1]!.querySelectorAll<HTMLElement>('.form-note, .field-hint'))),
    ).toEqual([
      'Рахунок не знайдено: xyz',
      'Додайте його в довідник «Картки Mono» — і рядок стане операцією.',
    ]);
  });

  it('marks a counterpart that was not found and a ledger problem of a draft', async () => {
    const l = books();
    const unsorted = l.system.find((a) => a.role === 'Unsorted')!.id;
    l.state.previewReply = () => ({
      total: 1,
      rows: [
        {
          index: 0,
          fields: [],
          problems: [],
          outcome: {
            kind: 'Drafted',
            problems: [{ kind: 'AssetNotSupported', account: l.bankUah.id, asset: l.usd.id }],
            draft: {
              datetime: '2024-12-10T10:20:00Z',
              description: 'Переказ',
              kind: 'Spending',
              tags: [],
              postings: [
                { account: l.bankUah.id, asset: l.usd.id, amount: '-5' },
                { account: unsorted as AccountId, asset: l.usd.id, amount: '5' },
              ],
            },
          },
        },
      ],
    });
    await startApp(l.state, `/imports/mappers/${l.monobank.id}`);
    await paste(webhook);
    expect(text(all('.pv-post .pill'))).toEqual(['невідомий контрагент']);
    expect(text(all('.pv-row .form-error'))).toEqual(['Рахунок Bank UAH не приймає USD.']);
    expect(text(all('.pv-summary .pill'))).toEqual(['1 операція', '1 з проблемою']);
  });

  it('says the sample cannot be read, and saving stays available', async () => {
    const l = books();
    l.state.previewReply = () => ({ unreadable: 'Немає колонки «Картка»' });
    await startApp(l.state, `/imports/mappers/${l.monobank.id}`);
    await paste('<html>');
    expect(text(all('.pv-error')).map(squash)).toEqual([
      squash('Зразок не вдається прочитати Немає колонки «Картка»'),
    ]);
    expect(document.body.textContent).toContain('перевірка не заважає збереженню');
    await save();
    expect(toasts()).toEqual([['Мапер збережено', '«Monobank — вебхук»']]);
    expect(url()).toBe('/imports/mappers');
  });

  it('puts the preview in its own tab on the phone layout', async () => {
    const l = books();
    await startApp(l.state, `/imports/mappers/${l.monobank.id}`);
    expect($('#mapper-form').classList.contains('mp-off')).toBe(false);
    expect($('.mp-side').classList.contains('mp-off')).toBe(true);
    button('Перевірка').click();
    await settle();
    expect($('#mapper-form').classList.contains('mp-off')).toBe(true);
    expect($('.mp-side').classList.contains('mp-off')).toBe(false);
  });

  it('checks a new mapper before sending and saves nothing while it is incomplete', async () => {
    const l = books();
    await startApp(l.state, '/imports/mappers/new');
    await save();
    expect(text(all('.field-error'))).toEqual(
      expect.arrayContaining(['Введіть назву.', 'Вкажіть, звідки брати.', 'Оберіть поле.']),
    );
    expect(l.state.mappers).toHaveLength(1);
    expect(url()).toBe('/imports/mappers/new');
  });

  it('saves the edited mapper with the form as the body', async () => {
    const l = books();
    await startApp(l.state, `/imports/mappers/${l.monobank.id}`);
    await fill('#mp-name', 'Monobank');
    await fill(label('Дріб, поле 4'), '3');
    await save();
    const saved = l.state.mappers![0]!;
    expect(saved.name).toBe('Monobank');
    expect(saved.extract.fields[3]!.transform.scale).toBe(3);
    expect(saved.bindings.counterpart).toEqual({
      lookup: l.mcc.id,
      fields: ['mcc', 'description'],
    });
    expect(saved.bindings.fees).toEqual([{ field: 'fee', category: l.commission.id }]);
    expect(url()).toBe('/imports/mappers');
  });

  it('shows the name taken on the name field', async () => {
    const l = books();
    const other = mapper('Інший', { ...l.monobank, id: undefined as never, name: 'Інший' });
    l.state.mappers = [l.monobank, { ...other, id: '99999' as never }];
    await startApp(l.state, '/imports/mappers/99999');
    await fill('#mp-name', 'MONOBANK — вебхук');
    await save();
    expect(text(all('.field-error'))).toEqual(['Мапер із такою назвою вже є.']);
    expect(url()).toBe('/imports/mappers/99999');
  });

  it('shows a refused lookup on the picker that holds it', async () => {
    const l = books();
    await startApp(l.state, `/imports/mappers/${l.monobank.id}`);
    l.state.importsFailure = { error: 'MapperLookupNotFound', details: { lookup: l.mcc.id } };
    await save();
    expect(text(all('.field-error'))).toEqual(['Довідник не знайдено']);
    expect(all('.form-error')).toHaveLength(0);
    expect(url()).toBe(`/imports/mappers/${l.monobank.id}`);
  });

  it('shows a refused fee category on its row, and the type it needs', async () => {
    const l = books();
    await startApp(l.state, `/imports/mappers/${l.monobank.id}`);
    l.state.importsFailure = {
      error: 'MapperAccountWrongType',
      details: { account: l.commission.id, expected: 'Expense' },
    };
    await save();
    expect(text(all('.field-error'))).toEqual(['Потрібна категорія витрат']);
  });

  it('shows a refusal that names no picker above the actions', async () => {
    const l = books();
    await startApp(l.state, `/imports/mappers/${l.monobank.id}`);
    l.state.importsFailure = { error: 'MapperAssetNotEnabled', details: { asset: '777' } };
    await save();
    expect(all('.field-error')).toHaveLength(0);
    expect(all('.form-error')).toHaveLength(1);
  });

  it('titles a skipped row with the field bound as the description', async () => {
    const l = books();
    l.state.mappers = [
      {
        ...l.monobank,
        extract: {
          ...l.monobank.extract,
          fields: [...l.monobank.extract.fields, field('memo', 'memo', 'Text')],
        },
        bindings: { ...l.monobank.bindings, description: 'memo' },
      },
    ];
    l.state.previewReply = () => ({
      total: 1,
      rows: [
        {
          index: 0,
          fields: [
            { name: 'description', value: 'не це' },
            { name: 'memo', value: 'Кава' },
          ],
          problems: [],
          outcome: { kind: 'Skipped', reason: { kind: 'ZeroAmount' } },
        },
      ],
    });
    await startApp(l.state, `/imports/mappers/${l.monobank.id}`);
    await paste(webhook);
    expect(text(all('.pv-title'))).toEqual(['Кава']);
  });

  it('deletes a mapper after the confirmation', async () => {
    const l = books();
    await startApp(l.state, `/imports/mappers/${l.monobank.id}`);
    button('Видалити мапер').click();
    await settle();
    expect(dialog().textContent).toContain('Мапер «Monobank — вебхук» буде видалено');
    button('Видалити').click();
    await settle();
    expect(l.state.mappers).toEqual([]);
    expect(toasts()).toEqual([['Мапер видалено', '«Monobank — вебхук»']]);
    expect(url()).toBe('/imports/mappers');
  });
});
