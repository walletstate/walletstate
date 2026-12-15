import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import type { PostingView } from '../api/generated';
import {
  $,
  all,
  button,
  dialog,
  entry,
  fill,
  ledger,
  must,
  pickTab,
  submitDialog,
  text,
} from '../../testing/entries-fixture';
import { cleanUp, settle, startApp } from '../../testing/test-app';

const tag = (key: string, value: string) => ({ key, value });
const url = () => TestBed.inject(Router).url;
const titles = () => text(all('.scroll-area .row-title'));
/** The tags inside an element as they read, without the layout whitespace. */
const tagTexts = (el: Element) =>
  Array.from(el.querySelectorAll('.tag')).map((t) => t.textContent?.replace(/\s/g, ''));
/** Types the way a user does: the field keeps its focus, so its suggestions stay open. */
async function typeInto(input: HTMLInputElement, value: string): Promise<void> {
  input.focus();
  input.value = value;
  input.dispatchEvent(new Event('input'));
  await settle();
}
const chip = () => document.querySelector('.active-filters .filter-chip');
/** Opens the filter sheet at its tag picker: «Фільтри», the section «Теги», «Додати тег». */
async function openTagPicker(): Promise<void> {
  button('Фільтри').click();
  await settle();
  button('Теги').click();
  await settle();
  button('Додати тег').click();
  await settle();
}

/** A wallet with a trip tagged on an entry, on a posting of another, and an entry without tags. */
function trips() {
  return ledger((f) => {
    const onEntry = entry(
      [
        [f.monoBlack, f.uah.id, '-2340'],
        [f.groceries, f.uah.id, '2340'],
      ],
      {
        kind: 'Spending',
        description: 'Ресторан',
        datetime: '2026-11-14T18:15:00Z',
        tags: [tag('trip', 'lviv'), tag('with', 'family')],
      },
    );
    const base = entry(
      [
        [f.monoBlack, f.uah.id, '-1106.40'],
        [f.groceries, f.uah.id, '1106.40'],
      ],
      { kind: 'Spending', description: 'Сільпо', datetime: '2026-11-14T09:02:00Z' },
    );
    const onPosting = {
      ...base,
      postings: base.postings.map((p, i): PostingView =>
        i === 1 ? { ...p, tags: [tag('trip', 'lviv')] } : p,
      ),
    };
    const plain = entry(
      [
        [f.monoBlack, f.uah.id, '-100'],
        [f.groceries, f.uah.id, '100'],
      ],
      { kind: 'Spending', description: 'Кава', datetime: '2026-11-13T09:00:00Z' },
    );
    return [onEntry, onPosting, plain];
  });
}

describe('tags on «Операції»', () => {
  afterEach(cleanUp);

  it('shows the tags of each entry and filters by the one clicked', async () => {
    const l = trips();
    await startApp(l.state, '/entries');
    expect(titles()).toEqual(['Ресторан', 'Сільпо', 'Кава']);
    const first = must(all('.scroll-area .card.list > .row')[0]);
    expect(tagTexts(first)).toEqual(['triplviv', 'withfamily']);
    first.querySelector<HTMLElement>('.tag-link')!.click();
    await settle();
    expect(url()).toBe('/entries?tag=trip=lviv');
    expect(titles()).toEqual(['Ресторан', 'Сільпо']);
    expect(chip()?.textContent).toContain('trip=lviv');
  });

  it('keeps the tag buttons out of the row links', async () => {
    const l = trips();
    await startApp(l.state, '/entries');
    expect(all('.scroll-area .tag-link').length).toBeGreaterThan(0);
    expect(all('.scroll-area .tag-link').every((t) => t.tagName === 'BUTTON')).toBe(true);
    expect(document.querySelector('a .tag-link, a button')).toBeNull();
  });

  it('shows the tag a posting matched with the account of the posting', async () => {
    const l = trips();
    await startApp(l.state, '/entries?tag=trip=lviv');
    const via = all('.scroll-area .card.list > .row')[1]!;
    expect(tagTexts(via)).toEqual(['triplviv']);
    expect(via.querySelector('.tag-src')?.textContent).toBe('на русі «Продукти»');
  });

  it('matches a key alone with any value', async () => {
    const l = trips();
    await startApp(l.state, '/entries?tag=with');
    expect(titles()).toEqual(['Ресторан']);
  });

  it('offers «Скинути фільтри» when nothing matches, which clears the address', async () => {
    const l = trips();
    await startApp(l.state, '/entries?tag=trip=nowhere');
    expect($('.empty h3').textContent).toBe('Немає операцій за цими фільтрами');
    button('Скинути фільтри').click();
    await settle();
    expect(url()).toBe('/entries');
    expect(titles()).toEqual(['Ресторан', 'Сільпо', 'Кава']);
  });

  it('picks a key and a value in the filter and clears it with the chip', async () => {
    const l = trips();
    await startApp(l.state, '/entries');
    await openTagPicker();
    await fill('#tag-filter-key', 'tr');
    expect(text(all('.tag-filter-pop [role="option"]'))).toEqual(['trip']);
    all('.tag-filter-pop [role="option"]')[0]!.click();
    await settle();
    expect(text(all('.tag-filter-pop [role="option"]'))).toEqual(['Будь-яке', 'lviv']);
    all('.tag-filter-pop [role="option"]')[1]!.click();
    await settle();
    expect(url()).toBe('/entries?tag=trip=lviv');
    expect(document.querySelector('.tag-filter-pop')).toBeNull();
    $<HTMLButtonElement>('.active-filters .filter-chip button').click();
    await settle();
    expect(url()).toBe('/entries');
    expect(chip()).toBeNull();
  });

  it('takes «Будь-яке» as a key-only filter', async () => {
    const l = trips();
    await startApp(l.state, '/entries');
    await openTagPicker();
    await fill('#tag-filter-key', 'trip');
    button('Будь-яке').click();
    await settle();
    expect(url()).toBe('/entries?tag=trip');
  });

  it('says so in the picker when the wallet has no tags', async () => {
    const l = ledger((f) => [
      entry([
        [f.monoBlack, f.uah.id, '-1'],
        [f.groceries, f.uah.id, '1'],
      ]),
    ]);
    await startApp(l.state, '/entries');
    await openTagPicker();
    expect($('.tag-filter-pop [role="status"]').textContent).toContain('У гаманці ще немає тегів');
  });

  it('opens «Операції» filtered from a tag on the entry page', async () => {
    const l = trips();
    await startApp(l.state, `/entries/${l.state.entries[0]!.id}`);
    all('.tag-list .tag-link')[0]!.click();
    await settle();
    expect(url()).toBe('/entries?tag=trip=lviv');
    expect(titles()).toEqual(['Ресторан', 'Сільпо']);
  });

  it('shows the tags of postings on the entry page as filters too', async () => {
    const l = trips();
    await startApp(l.state, `/entries/${l.state.entries[1]!.id}`);
    all('.scroll-area .card .tag-link')[0]!.click();
    await settle();
    expect(url()).toBe('/entries?tag=trip=lviv');
  });

  it('tags a posting on «Розширена» and finds the entry by it', async () => {
    const l = ledger((f) => [
      entry(
        [
          [f.monoBlack, f.uah.id, '-10'],
          [f.groceries, f.uah.id, '10'],
        ],
        { kind: 'Spending', description: 'Кава' },
      ),
    ]);
    await startApp(l.state, `/entries/${l.state.entries[0]!.id}`);
    $<HTMLButtonElement>('.scroll-area .btn-soft').click();
    await settle();
    await pickTab('Розширена');
    const input = must(
      document.querySelector<HTMLInputElement>('.cdk-dialog-container .tag-posting-tags input'),
    );
    expect(input.getAttribute('aria-label')).toBe('Теги, рух 1');
    await fill('.cdk-dialog-container .tag-posting-tags input', 'trip=lviv');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();
    await submitDialog();
    expect(l.state.entries[0]!.postings.map((p) => p.tags)).toEqual([[tag('trip', 'lviv')], []]);
    all('.scroll-area .card .tag-link')[0]!.click();
    await settle();
    expect(titles()).toEqual(['Кава']);
  });
});

describe('tags in the dialogs', () => {
  afterEach(cleanUp);

  it('suggests the keys and values of accounts in the account dialog', async () => {
    const l = ledger();
    l.state.accounts = l.state.accounts.map((a, i) =>
      i === 0
        ? { ...a, tags: [tag('bank', 'mono')] }
        : i === 1
          ? { ...a, tags: [tag('bank', 'privat')] }
          : a,
    );
    await startApp(l.state, '/accounts');
    button('Новий рахунок').click();
    await settle();
    const input = must(dialog().querySelector<HTMLInputElement>('#account-tags'));
    await typeInto(input, 'bank=p');
    expect(text(all('.cdk-dialog-container [role="option"] .tag-value'))).toEqual(['privat']);
    all('.cdk-dialog-container [role="option"]')[0]!.click();
    await settle();
    expect(tagTexts(dialog())).toEqual(['bankprivat×']);
    expect(input.value).toBe('');
  });

  it('works without suggestions when the tags cannot be loaded', async () => {
    const l = ledger();
    l.state.failing = ['GET /api/tags'];
    await startApp(l.state, '/accounts');
    button('Новий рахунок').click();
    await settle();
    await fill('.cdk-dialog-container #account-tags', 'trip=lviv');
    $('.cdk-dialog-container #account-tags').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    await settle();
    expect(tagTexts(dialog())).toEqual(['triplviv×']);
  });
});

describe('tags on the account page', () => {
  afterEach(cleanUp);

  it('filters the register but keeps the real balance, and shows where the tag is', async () => {
    const l = ledger((f) => {
      const a = entry(
        [
          [f.salary, f.uah.id, '-5000'],
          [f.monoBlack, f.uah.id, '5000'],
        ],
        { kind: 'Income', description: 'Зарплата', datetime: '2026-11-01T10:00:00Z' },
      );
      const b = entry(
        [
          [f.monoBlack, f.uah.id, '-810.74'],
          [f.groceries, f.uah.id, '810.74'],
        ],
        {
          kind: 'Spending',
          description: 'Сільпо',
          datetime: '2026-11-10T10:00:00Z',
          tags: [tag('trip', 'lviv')],
        },
      );
      const c = entry(
        [
          [f.monoBlack, f.uah.id, '-100'],
          [f.groceries, f.uah.id, '100'],
        ],
        { kind: 'Spending', description: 'Кава', datetime: '2026-11-12T10:00:00Z' },
      );
      return [a, b, c];
    });
    await startApp(l.state, `/accounts/${l.monoBlack.id}?tag=trip`);
    const rows = all('.scroll-area .card.list .row');
    expect(text(rows.map((r) => r.querySelector<HTMLElement>('.row-title')!))).toEqual(['Сільпо']);
    expect(rows[0]!.querySelector('.row-balance')?.textContent?.replace(/\s/g, ' ')).toContain(
      '4 189,26',
    );
    expect(rows[0]!.closest('.row-group')?.querySelector('.tag-src')?.textContent).toBe('операція');
    expect(tagTexts(rows[0]!.closest('.row-group')!)).toEqual(['triplviv']);
    expect(rows[0]!.querySelector('.tag')).toBeNull();
    expect(chip()?.textContent).toContain('trip');
  });

  it('shows the posting tags marked «рух», and the tags of the account on the page', async () => {
    const l = ledger((f) => {
      const e = entry(
        [
          [f.monoBlack, f.uah.id, '-5'],
          [f.groceries, f.uah.id, '5'],
        ],
        { kind: 'Spending', description: 'Кава' },
      );
      return [
        {
          ...e,
          postings: e.postings.map((p, i): PostingView =>
            i === 0 ? { ...p, tags: [tag('shop', 'x')] } : p,
          ),
        },
      ];
    });
    l.state.accounts = l.state.accounts.map((a) =>
      a.id === l.monoBlack.id ? { ...a, tags: [tag('bank', 'mono')] } : a,
    );
    await startApp(l.state, `/accounts/${l.monoBlack.id}`);
    expect($('.scroll-area .card.list .row-group .tag-src').textContent).toBe('рух');
    all('.scroll-area .card-pad .tag-link')[0]!.click();
    await settle();
    expect(url()).toBe('/accounts?tag=bank=mono');
  });

  it('says nothing matches, and resets', async () => {
    const l = ledger((f) => [
      entry([
        [f.monoBlack, f.uah.id, '-1'],
        [f.groceries, f.uah.id, '1'],
      ]),
    ]);
    await startApp(l.state, `/accounts/${l.monoBlack.id}?tag=no`);
    expect($('.empty h3').textContent).toBe('Немає рухів за цими фільтрами');
    button('Скинути фільтри').click();
    await settle();
    expect(url()).toBe(`/accounts/${l.monoBlack.id}`);
  });
});

describe('tag filter on the trees', () => {
  afterEach(cleanUp);

  const names = () => text(all('.scroll-area .tree-item .tree-label'));

  function tagged() {
    const l = ledger();
    l.state.accounts = l.state.accounts.map((a) =>
      a.id === l.monoBlack.id
        ? { ...a, tags: [tag('bank', 'mono')] }
        : a.id === l.bankUah.id
          ? { ...a, tags: [tag('bank', 'privat')] }
          : a,
    );
    return l;
  }

  it('keeps the matches and the folders on their path, and hides the rest and the system accounts', async () => {
    const l = tagged();
    await startApp(l.state, '/accounts?tag=bank=mono');
    expect(names()).toEqual(['Банки', 'Mono Black']);
    expect(document.querySelector('ws-system-accounts')).toBeNull();
    expect(tagTexts($('.scroll-area .tree'))).toEqual(['bankmono']);
  });

  it('turns drag and drop off and shows the hint to use «Перемістити…»', async () => {
    const l = tagged();
    await startApp(l.state, '/accounts?tag=bank');
    expect(names()).toEqual(['Банки', 'Mono Black', 'Bank UAH']);
    expect(document.querySelector('.cdk-drag-disabled')).toBeTruthy();
    expect(document.querySelector('.page-note')?.textContent).toContain('Перемістити');
  });

  it('applies the tag clicked on a row', async () => {
    const l = tagged();
    await startApp(l.state, '/accounts');
    all('.scroll-area .tree-item .tag-link')[0]!.click();
    await settle();
    expect(url()).toMatch(/^\/accounts\?tag=bank=(mono|privat)$/);
  });

  it('shows the empty state of the tab, which resets the filter', async () => {
    const l = tagged();
    await startApp(l.state, '/categories/expenses?tag=bank=mono');
    expect($('.empty h3').textContent).toBe('Немає категорій з цим тегом');
    button('Скинути фільтр').click();
    await settle();
    expect(url()).toBe('/categories/expenses');
  });

  it('says there are no accounts with the tag on «Рахунки»', async () => {
    const l = tagged();
    await startApp(l.state, '/accounts?tag=nothing');
    expect($('.empty h3').textContent).toBe('Немає рахунків з цим тегом');
  });

  it("filters «Об'єкти» by a key", async () => {
    const l = ledger();
    l.state.subjects = l.state.subjects.map((s) =>
      s.id === l.flat.id
        ? { ...s, tags: [tag('city', 'kyiv')] }
        : s.id === l.deposit.id
          ? { ...s, tags: [tag('city', 'irpin')] }
          : s,
    );
    await startApp(l.state, '/subjects?tag=city');
    expect(names()).toEqual(['Нерухомість', 'Квартира', 'Депозит']);
  });

  it("says there are no subjects with the tag on «Об'єкти»", async () => {
    const l = ledger();
    await startApp(l.state, '/subjects?tag=city=nowhere');
    expect($('.empty h3').textContent).toBe("Немає об'єктів з цим тегом");
  });
});
