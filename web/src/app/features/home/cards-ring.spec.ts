import { Router } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, vi } from 'vitest';

import type { AccountView, AssetId, EntryView } from '../../api/generated';
import { account, accounts } from '../../../testing/fake-api';
import { entry } from '../../../testing/entries-fixture';
import {
  $,
  all,
  books,
  cardOf,
  cleanUp,
  openWith,
  settle,
  topCategories,
  wordsOf,
} from '../../../testing/home-fixture';

type Books = ReturnType<typeof books>;

function spend(
  b: Books,
  category: AccountView,
  amount: string,
  asset: AssetId = b.uah.id,
): EntryView {
  return entry(
    [
      [asset === b.uah.id ? b.monoBlack : b.bankUsd, asset, `-${amount}`],
      [category, asset, amount],
    ],
    { kind: 'Spending', datetime: '2026-12-05T10:00:00Z' },
  );
}

const refund = (b: Books, category: AccountView, amount: string): EntryView =>
  entry(
    [
      [category, b.uah.id, `-${amount}`],
      [b.monoBlack, b.uah.id, amount],
    ],
    { kind: 'Spending', datetime: '2026-12-06T10:00:00Z' },
  );

function withCategories(b: Books) {
  const home = account('Житло', 'Expense');
  const cafe = account('Кафе', 'Expense', { folder: b.food.id });
  const taxi = account('Таксі', 'Expense');
  const clothes = account('Одяг', 'Expense');
  b.state.accounts = [...b.state.accounts, ...accounts(home, cafe, taxi, clothes)];
  return { home, cafe, taxi, clothes };
}

const plain = (el: Element) => el.textContent!.replace(/\s+/g, ' ').trim();
const middles = () => all('.ring-middle').map(plain);
const slices = () =>
  all('.ring-slice').map((p) =>
    [...p.classList]
      .filter((c) => c !== 'ring-slice')
      .sort()
      .join(' '),
  );
const rows = () => all('.dash-top li').map(plain);
const pie = { view: 'Pie' } as const;

describe('«Топ категорій» as a ring', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-13T10:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    cleanUp();
  });

  async function month(more: Parameters<typeof topCategories>[0] = {}) {
    const b = books();
    const c = withCategories(b);
    b.state.entries.push(
      spend(b, b.groceries, '5000'),
      spend(b, c.home, '3000'),
      spend(b, c.cafe, '1500'),
      spend(b, c.taxi, '500'),
    );
    await openWith(b, [topCategories({ ...pie, limit: 3, ...more }, { title: 'Топ' })]);
    return { b, ...c };
  }

  it('Split by category: a slice per row with «Решта» neutral, the total in the middle, no bars', async () => {
    await month();
    expect(slices()).toEqual([
      'is-link is-part-1',
      'is-link is-part-2',
      'is-link is-part-3',
      'is-part-rest',
    ]);
    expect(middles()).toEqual(['10 000,00 ₴Витрати']);
    expect(rows()).toEqual([
      'Продукти 5 000,00 ₴50 %',
      'Житло 3 000,00 ₴30 %',
      'Кафе 1 500,00 ₴15 %',
      'Решта: 1 категорія500,00 ₴5 %',
    ]);
    expect(all('.ring-key').map((k) => [...k.classList].filter((c) => c !== 'ring-key'))).toEqual([
      ['is-part-1'],
      ['is-part-2'],
      ['is-part-3'],
      ['is-part-rest'],
    ]);
    expect(all('.dash-bar-track, .dash-asset')).toHaveLength(0);
    expect($('.dash-top').getAttribute('aria-label')!.replace(/\s/g, ' ')).toBe(
      'Витрати 10 000,00 ₴',
    );
  });

  it('Split by folder: a folder is one slice', async () => {
    const b = books();
    const { cafe, taxi } = withCategories(b);
    b.state.entries.push(
      spend(b, b.groceries, '1000'),
      spend(b, cafe, '500'),
      spend(b, taxi, '500'),
    );
    await openWith(b, [topCategories({ ...pie, groupBy: 'Folders' }, { title: 'Топ' })]);
    expect(rows()).toEqual(['Їжа 1 500,00 ₴75 %', 'Таксі 500,00 ₴25 %']);
    expect(slices()).toHaveLength(2);
  });

  it('Refund in a ring: it is no slice and is named under the ring, and the total counts it', async () => {
    const b = books();
    const { cafe, clothes } = withCategories(b);
    b.state.entries.push(
      spend(b, b.groceries, '1000'),
      spend(b, cafe, '1000'),
      refund(b, clothes, '500'),
    );
    await openWith(b, [topCategories(pie, { title: 'Топ' })]);
    expect(slices()).toHaveLength(2);
    expect(middles()).toEqual(['1 500,00 ₴Витрати']);
    expect(plain($('.dash-ring .dash-legend > .dash-note'))).toContain('Одяг −500,00 ₴');
  });

  it('Only refunds: no ring, the heading with the total and the category', async () => {
    const b = books();
    const { clothes } = withCategories(b);
    b.state.entries.push(refund(b, clothes, '500'));
    await openWith(b, [topCategories(pie, { title: 'Топ' })]);
    expect(all('.ring')).toHaveLength(0);
    expect(plain($('.dash-asset'))).toBe('Витрати−500,00 ₴');
    expect(wordsOf('Топ')).toContain('Одяг');
  });

  it('Several assets in rings: each has its own with its total', async () => {
    const b = books();
    const { home } = withCategories(b);
    b.state.entries.push(spend(b, home, '4000'), spend(b, home, '120', b.usd.id));
    await openWith(b, [topCategories(pie, { title: 'Топ' })]);
    expect(middles()).toEqual(['4 000,00 ₴Витрати · UAH', '120,00 $Витрати · USD']);
    all('.dash-top li')[1]!.dispatchEvent(new Event('pointerenter'));
    await settle();
    expect(middles()).toEqual(['4 000,00 ₴Витрати · UAH', '100 %Житло']);
  });

  it('Refunds of one asset beside spending of another: each heading and note stays with its own asset', async () => {
    const b = books();
    const { clothes, home } = withCategories(b);
    b.state.entries.push(refund(b, clothes, '500'), spend(b, home, '120', b.usd.id));
    await openWith(b, [topCategories(pie, { title: 'Топ' })]);
    const parts = all('.dash-part');
    expect(parts).toHaveLength(2);
    const refunds = parts.find((p) => p.querySelector('.dash-asset'))!;
    expect(plain(refunds)).toContain('Одяг −500,00 ₴');
    expect(refunds.querySelector('.ring')).toBeNull();
    expect(parts.find((p) => p !== refunds)!.querySelector('.ring')).not.toBeNull();
  });

  it('Marking a slice: by focus on its row, by pointing at the row or the slice, and back to the total', async () => {
    await month();
    const marked = () => [
      all('.dash-top li').findIndex((r) => r.classList.contains('is-marked')),
      all('.ring-slice').findIndex((r) => r.classList.contains('is-marked')),
      middles()[0],
    ];
    const none = [-1, -1, '10 000,00 ₴Витрати'];
    expect(marked()).toEqual(none);
    const link = all<HTMLAnchorElement>('a.dash-top-name')[1]!;
    link.focus();
    await settle();
    expect(marked()).toEqual([1, 1, '30 %Житло']);
    all('.ring-slice')[3]!.dispatchEvent(new Event('pointerenter'));
    await settle();
    expect(marked()).toEqual([3, 3, '5 %Решта']);
    all('.ring-slice')[3]!.dispatchEvent(new Event('pointerleave'));
    await settle();
    expect(marked()).toEqual([1, 1, '30 %Житло']);
    link.blur();
    await settle();
    expect(marked()).toEqual(none);
  });

  it('From a slice to the entries: it opens what its row opens', async () => {
    await month({ groupBy: 'Folders' });
    const router = TestBed.inject(Router);
    const href = all('a.dash-top-name')[0]!.getAttribute('href');
    expect(wordsOf('Топ')).toContain('Їжа');
    const click = (i: number) =>
      all('.ring-slice')[i]!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(slices()).toHaveLength(3);
    click(0);
    await settle();
    expect(router.url).toBe(href);
  });

  it('«Решта» opens nothing', async () => {
    await month();
    const router = TestBed.inject(Router);
    all('.ring-slice')[3]!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await settle();
    expect(router.url).toBe('/home');
  });

  it.each([{ view: undefined }, { view: 'Bars' as const }])(
    'is the list with $view as its view',
    async (more) => {
      await month(more);
      expect(cardOf('Топ').querySelectorAll('.ring, .ring-key')).toHaveLength(0);
      expect(all('.dash-bar-track')).toHaveLength(4);
      all('.dash-top li')[0]!.dispatchEvent(new Event('pointerenter'));
      await settle();
      expect(all('.is-marked')).toHaveLength(0);
    },
  );
});
