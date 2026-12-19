import { computed, signal } from '@angular/core';

import type { Card, DashboardId, DashboardView } from '../../api/generated';
import { sizeAfterDrag } from './card-resize';
import { DashboardDraft, nearestWidth, stepWidth } from './dashboard-draft';

const card = (title: string, width = 4, height = 2): Card => ({
  title,
  width,
  height,
  content: { type: 'NetWorth', accounts: [], folders: [], currencies: [] },
});

function draftOf(...cards: Card[]) {
  const source: DashboardView = {
    id: '1' as DashboardId,
    name: 'Огляд',
    idx: 0,
    version: 3,
    cards,
  };
  const name = signal('Огляд');
  return {
    draft: new DashboardDraft(
      source,
      computed(() => name()),
    ),
    name,
    source,
  };
}

describe('DashboardDraft', () => {
  it('is clean until something changes, and clean again once it is changed back', () => {
    const { draft, name } = draftOf(card('A'), card('B'));
    expect(draft.dirty()).toBe(false);
    name.set('Інший');
    expect(draft.dirty()).toBe(true);
    name.set('Огляд');
    draft.move(0, 1);
    expect(draft.dirty()).toBe(true);
    draft.move(1, 0);
    expect(draft.dirty()).toBe(false);
  });

  it('treats no title and an empty title as the same', () => {
    const { draft } = draftOf({ ...card('A'), title: null });
    draft.replace(0, { ...card(''), title: '' });
    expect(draft.dirty()).toBe(false);
  });

  it('treats a field that is null and a field that is missing as the same', () => {
    const stored = {
      ...card('A'),
      content: { type: 'Balances', accounts: [], folders: [], currency: null },
    } as unknown as Card;
    const { draft } = draftOf(stored);
    draft.replace(0, {
      ...card('A'),
      content: { type: 'Balances', accounts: [], folders: [] },
    } as unknown as Card);
    expect(draft.dirty()).toBe(false);
  });

  it('moves a card and reports where it went; the ends stay', () => {
    const { draft } = draftOf(card('A'), card('B'), card('C'));
    expect(draft.move(2, 1)).toBe(1);
    expect(draft.slots().map((s) => s.card.title)).toEqual(['A', 'C', 'B']);
    expect(draft.move(0, -1)).toBeNull();
    expect(draft.move(2, 3)).toBeNull();
  });

  it('keeps a slot key with its card through moves', () => {
    const { draft } = draftOf(card('A'), card('B'));
    const key = draft.slots()[1]!.key;
    draft.move(1, 0);
    expect(draft.indexOf(key)).toBe(0);
  });

  it('resizes to an allowed width and a height of 1 to 6', () => {
    const { draft } = draftOf(card('A'));
    const key = draft.slots()[0]!.key;
    expect(draft.resize(key, 5, 9)).toBe(true);
    expect(draft.slots()[0]!.card).toMatchObject({ width: 4, height: 6 });
    expect(draft.resize(key, 4, 6)).toBe(false);
  });

  it('builds the request from the version it started from, with the name trimmed', () => {
    const { draft, name, source } = draftOf(card('A'));
    name.set('  Новий  ');
    expect(draft.body()).toEqual({ version: 3, name: 'Новий', cards: source.cards });
  });

  it('keeps a card it does not know as it is', () => {
    const unknown = { width: 12, height: 2, content: { type: 'Sparkline', n: 1 } } as never;
    const { draft } = draftOf(unknown, card('A'));
    draft.move(1, 0);
    expect(draft.body().cards[1]).toBe(unknown);
  });

  it('adds a card last, up to 40', () => {
    const { draft } = draftOf(...Array.from({ length: 39 }, (_, i) => card(String(i))));
    draft.add(card('last'));
    expect(draft.full()).toBe(true);
    draft.add(card('one too many'));
    expect(draft.slots()).toHaveLength(40);
    expect(draft.slots().at(-1)?.card.title).toBe('last');
  });
});

describe('sizes', () => {
  it('steps through the allowed widths', () => {
    expect([3, 4, 6, 8, 12].map((w) => stepWidth(w, 1))).toEqual([4, 6, 8, 12, 12]);
    expect([3, 4, 6, 8, 12].map((w) => stepWidth(w, -1))).toEqual([3, 3, 4, 6, 8]);
    expect(nearestWidth(7)).toBe(6);
    expect(nearestWidth(10)).toBe(8);
  });

  const wide = { columns: 12, columnWidth: 70, rowHeight: 84, gap: 16 };
  const start = { width: 4, height: 2, pxWidth: 3 * 70 + 3 * 16 + 70 - 70, pxHeight: 2 * 84 + 16 };

  it('snaps a corner drag to the allowed widths and whole rows on a wide page', () => {
    // A card of 4 columns is 4 * 70 + 3 * 16 = 328 px wide.
    const card4 = { ...start, pxWidth: 328 };
    expect(sizeAfterDrag(card4, 0, 0, wide)).toEqual({ width: 4, height: 2 });
    expect(sizeAfterDrag(card4, 2 * 86, 100, wide)).toEqual({ width: 6, height: 3 });
    expect(sizeAfterDrag(card4, 9 * 86, 1000, wide)).toEqual({ width: 12, height: 6 });
    expect(sizeAfterDrag(card4, -400, -1000, wide)).toEqual({ width: 3, height: 1 });
  });

  it('snaps to a half or the whole row on a tablet', () => {
    const tablet = { columns: 2, columnWidth: 300, rowHeight: 84, gap: 16 };
    const half = { width: 4, height: 2, pxWidth: 300, pxHeight: 184 };
    expect(sizeAfterDrag(half, 300, 0, tablet)).toEqual({ width: 12, height: 2 });
    expect(sizeAfterDrag({ ...half, width: 12, pxWidth: 616 }, -300, 0, tablet)).toEqual({
      width: 4,
      height: 2,
    });
    expect(sizeAfterDrag({ ...half, width: 3 }, 0, 0, tablet)).toEqual({ width: 3, height: 2 });
  });
});
