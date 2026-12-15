import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { $, all, button, ledger, text } from '../../../testing/entries-fixture';
import { lookup, mapper } from '../../../testing/fake-imports';
import { item, source } from '../../../testing/fake-sources';
import { cleanUp, settle, startApp } from '../../../testing/test-app';

const url = () => TestBed.inject(Router).url;
/** The parts of a sub-line are spaced by CSS, so the text reads with the separator normalised. */
const squash = (t: string) => t.replace(/\s/g, '');
const sub = () => text(all('.row-sub')).map((t) => squash(t ?? ''));

function wallet() {
  const l = ledger();
  l.state.lookups = [
    lookup('MCC', 'Account', {
      entries: [
        { match: { kind: 'Range', from: '5411', to: '5411' }, target: l.groceries.id as never },
      ],
    }),
    lookup('Валюти', 'Asset'),
  ];
  l.state.mappers = [
    mapper('Monobank — вебхук', {
      extract: {
        itemsPath: 'data.statementItem',
        fields: [
          {
            name: 'id',
            source: 'id',
            type: 'Text',
            transform: { decimalComma: false, scale: 0, negate: false },
          },
        ],
      },
      bindings: {
        account: { fixed: l.monoBlack.id },
        amount: 'amount',
        datetime: 'time',
        fees: [{ field: 'fee', category: l.commission.id }],
        tags: [],
      },
    }),
    mapper('Приватбанк — CSV', {
      format: 'Csv',
      extract: { delimiter: 'Semicolon', header: true, skipRows: 0, fields: [] },
    }),
  ];
  return l;
}

describe('imports page', () => {
  afterEach(cleanUp);

  it('lists the mappers by name with their format and fee, and counts the tabs', async () => {
    await startApp(wallet().state, '/imports/mappers');
    expect(text(all('[role="tab"]'))).toEqual(['Джерела', 'Мапери 2', 'Довідники 2']);
    expect(text(all('.row-title'))).toEqual(['Monobank — вебхук', 'Приватбанк — CSV']);
    expect(sub()).toEqual(
      [
        'JSON · рядки з data.statementItem · 1 поле',
        'CSV · роздільник «;» · заголовок · 0 полів',
      ].map(squash),
    );
    expect(text(all('.im-meta .pill')).slice(0, 2)).toEqual(['JSON', 'Комісія']);
    expect(document.querySelector('.scroll-area .page')?.classList.contains('page-list')).toBe(
      true,
    );
  });

  it('shows the lookups on their tab with the target and the number of records', async () => {
    await startApp(wallet().state, '/imports/mappers');
    button('Довідники 2').click();
    await settle();
    expect(url()).toBe('/imports/lookups');
    expect(text(all('.row-title'))).toEqual(['MCC', 'Валюти']);
    expect(sub()).toEqual(['Рахунки · 1 запис', 'Активи · 0 записів'].map(squash));
  });

  it('opens an editor from a row, and the new-item buttons lead to the empty ones', async () => {
    const l = wallet();
    await startApp(l.state, '/imports/mappers');
    expect($<HTMLAnchorElement>('.row').getAttribute('href')).toBe(
      `/imports/mappers/${l.state.mappers![0]!.id}`,
    );
    expect(all<HTMLAnchorElement>('.toolbar-actions a').map((a) => a.getAttribute('href'))).toEqual(
      ['/imports/mappers/new'],
    );
  });

  it('offers the first mapper in an empty wallet', async () => {
    const l = ledger();
    await startApp(l.state, '/imports/mappers');
    expect($('.empty h3').textContent).toBe('Маперів ще немає');
    expect(text(all('.empty a'))).toEqual(['Новий мапер']);
  });

  it('offers the first lookup in an empty wallet', async () => {
    await startApp(ledger().state, '/imports/lookups');
    expect($('.empty h3').textContent).toBe('Довідників ще немає');
    expect(text(all('.empty a'))).toEqual(['Новий довідник']);
  });

  it('opens on the sources: empty, with the first source offered', async () => {
    await startApp(ledger().state, '/imports');
    expect($('.empty h3').textContent).toBe('Джерел ще немає');
    expect(text(all('.empty a'))).toEqual(['Нове джерело']);
    expect(all<HTMLAnchorElement>('.empty a').map((a) => a.getAttribute('href'))).toEqual([
      '/imports/sources/new',
    ]);
    expect(button('Джерела').getAttribute('aria-selected')).toBe('true');
  });

  it('lists the sources with the mapper, the last delivery, the pending count and the off mark', async () => {
    const l = wallet();
    const m = l.state.mappers![0]!;
    l.state.sources = [
      source('Mono Black', m.id, { commitMode: 'Auto', lastDeliveryAt: '2026-12-11T12:05:00Z' }),
      source('Mono ФОП', m.id),
      source('Mono White (старий)', m.id, { isActive: false, commitMode: 'Auto' }),
    ];
    l.state.sourceItems = {
      [l.state.sources[1]!.id]: [item('Pending'), item('Pending'), item('Committed')],
    };
    await startApp(l.state, '/imports');
    expect(text(all('[role="tab"]'))).toEqual(['Джерела 3', 'Мапери 2', 'Довідники 2']);
    expect(text(all('.row-title'))).toEqual(['Mono Black', 'Mono White (старий)', 'Mono ФОП']);
    expect(sub()[0]).toContain(squash('Вебхук· мапер «Monobank — вебхук»'));
    expect(text(Array.from(all('.row')[0]!.querySelectorAll<HTMLElement>('.pill')))).toEqual([
      'Автоматично',
    ]);
    expect(text(Array.from(all('.row')[1]!.querySelectorAll<HTMLElement>('.pill')))).toEqual([
      'Вимкнено',
      'Автоматично',
    ]);
    expect(text(Array.from(all('.row')[2]!.querySelectorAll<HTMLElement>('.pill')))).toEqual([
      '2 очікують',
      'Перегляд',
    ]);
    expect(all<HTMLAnchorElement>('a.row')[0]!.getAttribute('href')).toBe(
      `/imports/sources/${l.state.sources[0]!.id}`,
    );
    expect(sub()[1]).toContain('доставок ще не було'.replace(/\s/g, ''));
  });

  it('replaces the placeholder: the destination has its own page', async () => {
    await startApp(ledger().state, '/imports');
    expect(document.body.textContent).not.toContain('Цей розділ з’явиться');
    expect($('h1').textContent).toBe('Імпорт');
  });
});
