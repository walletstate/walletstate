import { Router } from '@angular/router';
import { TestBed } from '@angular/core/testing';

import {
  $,
  all,
  button,
  dialog,
  entry,
  fill,
  type Ledger,
  ledger,
  submitDialog,
  text,
  toasts,
} from '../../../testing/entries-fixture';
import { cleanUp, settle, startApp } from '../../../testing/test-app';

const exchange = (f: Ledger) =>
  entry(
    [
      [f.bankUah, f.uah.id, '-91900'],
      [f.conversion, f.uah.id, '91800'],
      [f.conversion, f.usd.id, '-2000'],
      [f.bankUsd, f.usd.id, '2000'],
      [f.commission, f.uah.id, '100'],
    ],
    { kind: 'Exchange', datetime: '2026-11-26T09:05:00Z', version: 2 },
  );

describe('entry page', () => {
  afterEach(cleanUp);

  it('shows the header, the postings and the history of versions', async () => {
    const l = ledger((f) => [exchange(f)]);
    const e = l.state.entries[0]!;
    l.state.history = [
      {
        entry: e.id,
        view: {
          version: 1,
          deleted: false,
          entry: { ...e, version: 1, postings: e.postings.map((p) => ({ ...p })) },
          updatedBy: e.updatedBy,
          updatedAt: '2026-11-26T09:06:00Z',
        },
      },
    ];
    await startApp(l.state, `/entries/${e.id}`);
    expect($('.topbar-title h1').textContent).toBe('Обмін');
    expect($('.topbar-back').textContent).toBe('Операції');
    expect($('.scroll-area .pill').textContent).toBe('Обмін');
    expect($('.scroll-area .toolbar .form-note').textContent).toContain('26.11.2026, 11:05');
    expect($('.scroll-area .toolbar .form-note').textContent).toContain('Europe/Kyiv');
    expect($('.scroll-area .toolbar .form-note').textContent).toContain('версія 2');
    const rows = all('.scroll-area .card')[0]!.querySelectorAll<HTMLElement>('.row');
    expect(text(Array.from(rows, (r) => r.querySelector<HTMLElement>('.row-title')!))).toEqual([
      'Банки › Bank UAH',
      'Конвертація',
      'Конвертація',
      'Банки › Bank USD',
      'Банк › Комісії',
    ]);
    expect(text(Array.from(rows, (r) => r.querySelector<HTMLElement>('.amount')!))).toEqual([
      '−91 900,00 ₴',
      '+91 800,00 ₴',
      '−2 000,00 $',
      '+2 000,00 $',
      '+100,00 ₴',
    ]);
    expect(rows[0]!.getAttribute('href')).toBe(`/accounts/${l.bankUah.id}`);
    expect(rows[1]!.getAttribute('href')).toBeNull();
    const history = all('.scroll-area .card')[1]!;
    expect(text(Array.from(history.querySelectorAll<HTMLElement>('.pill')))).toEqual([
      'Версія 2',
      'Версія 1',
    ]);
    expect(history.textContent).toContain('Поточна');
    expect(history.textContent).toContain('Створено');
    expect(history.querySelector('.sum-grid')).toBeNull();
    history.querySelector<HTMLButtonElement>('button.row')!.click();
    await settle();
    expect(history.querySelector('button.row')!.getAttribute('aria-expanded')).toBe('true');
    expect(
      text(Array.from(history.querySelectorAll<HTMLElement>('.sum-grid span'))).slice(0, 2),
    ).toEqual(['Банки › Bank UAH', '−91 900,00 ₴']);
  });

  it('shows the edit conflict, loads the current version and saves on the second try', async () => {
    const l = ledger((f) => [exchange(f)]);
    const e = l.state.entries[0]!;
    await startApp(l.state, `/entries/${e.id}`);
    $<HTMLButtonElement>('.scroll-area .btn-soft').click();
    await settle();
    await fill('#entry-description', 'Мій опис');
    l.state.entries = [
      {
        ...e,
        version: 3,
        description: 'Чужа правка',
        postings: e.postings.map((p) =>
          p.account === l.commission.id
            ? { ...p, amount: '120' }
            : p.account === l.bankUah.id
              ? { ...p, amount: '-91920' }
              : { ...p },
        ),
      },
    ];
    await submitDialog();
    expect(dialog()).toBeTruthy();
    expect($('.cdk-dialog-container .form-error').textContent).toContain(
      'Поки ви редагували, операцію змінили (тепер версія 3)',
    );
    expect($('.cdk-dialog-container .form-note').textContent).toBe('Версія 3');
    expect($<HTMLInputElement>('#entry-description').value).toBe('Чужа правка');
    expect($<HTMLInputElement>('#entry-fee-amount').value).toBe('120');
    expect($('.cdk-dialog-container [role="tab"][aria-selected="true"]').textContent?.trim()).toBe(
      'Обмін',
    );
    expect(l.state.entries[0]!.version).toBe(3);
    await submitDialog();
    expect(document.querySelector('.cdk-dialog-container')).toBeNull();
    expect(l.state.entries[0]!.version).toBe(4);
    expect(toasts()).toEqual([['Зміни збережено', 'Чужа правка']]);
    expect($('.scroll-area .toolbar .form-note').textContent).toContain('версія 4');
  });

  it('deletes after one confirmation that names the consequence, then returns to «Операції»', async () => {
    const l = ledger((f) => [
      entry(
        [
          [f.monoBlack, f.uah.id, '-810.74'],
          [f.groceries, f.uah.id, '810.74'],
        ],
        { kind: 'Spending', description: 'Сільпо' },
      ),
    ]);
    const e = l.state.entries[0]!;
    await startApp(l.state, `/entries/${e.id}`);
    button('Видалити').click();
    await settle();
    expect(dialog().querySelector('h2')?.textContent).toBe('Видалити операцію?');
    expect(text(all('.cdk-dialog-container p'))).toEqual([
      '«Сільпо», −810,74 ₴, зникне з балансів і реєстрів.',
      'Відновити її не можна; історія версій залишиться.',
    ]);
    expect(dialog().querySelector('.btn-danger')?.textContent?.trim()).toBe('Видалити');
    expect(l.state.entries).toHaveLength(1);
    dialog().querySelector<HTMLButtonElement>('.btn-danger')!.click();
    await settle();
    expect(TestBed.inject(Router).url).toBe('/entries');
    expect(l.state.entries).toHaveLength(0);
    expect(toasts()).toEqual([['Операцію видалено', 'Сільпо']]);
    expect($('.empty h3').textContent).toBe('Операцій ще немає');
  });

  it('says so when the entry is gone', async () => {
    const l = ledger();
    await startApp(l.state, '/entries/999999');
    expect($('.error-state h3').textContent).toBe('Не вдалося завантажити операцію');
  });
});
