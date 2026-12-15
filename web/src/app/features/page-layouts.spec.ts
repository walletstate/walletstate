import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { $, all, entry, ledger } from '../../testing/entries-fixture';
import { cleanUp, settle, startApp } from '../../testing/test-app';

const tag = (key: string, value: string) => ({ key, value });
const url = () => TestBed.inject(Router).url;
const page = () => document.querySelector('.scroll-area .page');

function books() {
  const l = ledger((f) => [
    entry(
      [
        [f.salary, f.uah.id, '-5000'],
        [f.monoBlack, f.uah.id, '5000'],
      ],
      { kind: 'Income', description: 'Зарплата', tags: [tag('owner', 'A')] },
    ),
  ]);
  l.state.accounts = l.state.accounts.map((a) =>
    a.id === l.monoBlack.id ? { ...a, tags: [tag('owner', 'A')] } : a,
  );
  return l;
}

describe('page layouts', () => {
  afterEach(cleanUp);

  it('puts a list page on the list layout, with the toolbar in two zones', async () => {
    await startApp(books().state, '/accounts');
    expect(page()?.classList.contains('page-list')).toBe(true);
    expect(page()?.classList.contains('page-narrow')).toBe(false);
    expect(document.querySelector('.toolbar > .toolbar-filters ws-tag-filter')).not.toBeNull();
    const actions = Array.from(document.querySelectorAll('.toolbar > .toolbar-actions button'));
    expect(actions.map((b) => b.textContent?.trim())).toEqual(['Нова папка', 'Новий рахунок']);
  });

  it('puts the flat list of entries on the list layout, in a list box', async () => {
    await startApp(books().state, '/entries');
    expect(page()?.classList.contains('page-list')).toBe(true);
    expect(document.querySelector('.list-box > .card.list > .row')).not.toBeNull();
  });

  it('puts the account page on the detail layout, facts first', async () => {
    const l = books();
    await startApp(l.state, `/accounts/${l.monoBlack.id}`);
    expect(page()?.classList.contains('page-detail')).toBe(true);
    expect(page()?.firstElementChild?.classList.contains('detail-aside')).toBe(true);
    expect(page()?.lastElementChild?.classList.contains('detail-main')).toBe(true);
  });

  it('puts the profile and the settings on the form layout', async () => {
    await startApp(books().state, '/profile');
    expect(page()?.classList.contains('page-form')).toBe(true);
    await TestBed.inject(Router).navigateByUrl('/settings');
    await settle();
    expect(page()?.classList.contains('page-form')).toBe(true);
  });

  it('shows a chip for the tag filter under the toolbar, and removing it clears the filter', async () => {
    await startApp(books().state, '/accounts?tag=owner=A');
    expect(all('.active-filters .filter-chip')).toHaveLength(1);
    expect($('.active-filters .filter-chip').textContent).toContain('owner=A');
    expect(document.querySelector('.tag-filter-chip')).toBeNull();
    $<HTMLButtonElement>('[aria-label="Прибрати фільтр Тег: owner=A"]').click();
    await settle();
    expect(url()).toBe('/accounts');
    expect(document.querySelector('.active-filters')).toBeNull();
  });

  it('shows the chip on «Операції» too', async () => {
    await startApp(books().state, '/entries?tag=owner=A');
    expect(all('.active-filters .filter-chip')).toHaveLength(1);
  });
});
