import { type Signal, computed, signal } from '@angular/core';

import type { Card, DashboardView, UpdateDashboardBody } from '../../api/generated';
import { MaxCards, MaxHeight, Widths, isPlaceholder } from './cards/card-model';

/** A card of the draft with a key of its own: cards have no ids on the server, and the keys keep the screen's rows. */
export interface Slot {
  readonly key: number;
  readonly card: Card;
}

const sorted = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(sorted)
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.entries(value)
            .filter(([, v]) => v !== null && v !== undefined)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([k, v]) => [k, sorted(v)]),
        )
      : value;

/** Cards compared by what they say: no title, an empty title and a null one are the same, and so is a field that is null or missing. */
export const canonical = (cards: readonly Card[]): string =>
  JSON.stringify(sorted(cards.map((c) => ({ ...c, title: c.title?.trim() || null }))));

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/** The allowed width nearest to `columns`. */
export function nearestWidth(columns: number): number {
  return Widths.reduce((best, w) => (Math.abs(w - columns) < Math.abs(best - columns) ? w : best));
}

/** The next allowed width in a direction (`+1` wider, `-1` narrower), or the same at the end of the range. */
export function stepWidth(width: number, direction: 1 | -1): number {
  const at = Widths.findIndex((w) => w >= width);
  const from = at < 0 ? Widths.length - 1 : at;
  const next = direction > 0 ? (Widths[from] === width ? from + 1 : from) : from - 1;
  return Widths[clamp(next, 0, Widths.length - 1)] ?? width;
}

/** A dashboard being edited: a copy of the stored one that changes until it is saved or dropped. */
export class DashboardDraft {
  private nextKey = 0;
  readonly slots = signal<readonly Slot[]>([]);

  /** `name` is the name as typed in the bar. */
  constructor(
    readonly source: DashboardView,
    private readonly name: Signal<string>,
  ) {
    this.slots.set(source.cards.map((card) => this.slot(card)));
  }

  readonly dirty = computed(
    () =>
      this.name().trim() !== this.source.name ||
      canonical(this.slots().map((s) => s.card)) !== canonical(this.source.cards),
  );

  readonly full = computed(() => this.slots().length >= MaxCards);

  add(card: Card): void {
    if (this.full()) return;
    this.slots.update((l) => [...l, this.slot(card)]);
  }

  replace(key: number, card: Card): void {
    this.slots.update((l) => l.map((s) => (s.key === key ? { key, card } : s)));
  }

  remove(key: number): void {
    this.slots.update((l) => l.filter((s) => s.key !== key));
  }

  /** Moves a card to another place; returns its new place (0-based) or null when nothing moved. */
  move(from: number, to: number): number | null {
    const list = [...this.slots()];
    const at = clamp(to, 0, list.length - 1);
    const [moved] = list.splice(from, 1);
    if (!moved || at === from) return null;
    list.splice(at, 0, moved);
    this.slots.set(list);
    return at;
  }

  indexOf(key: number): number {
    return this.slots().findIndex((s) => s.key === key);
  }

  /** Gives a card another size; returns whether it changed. */
  resize(key: number, width: number, height: number): boolean {
    const slot = this.slots().find((s) => s.key === key);
    const w = nearestWidth(width);
    const h = clamp(Math.round(height), 1, MaxHeight);
    if (!slot || (slot.card.width === w && slot.card.height === h)) return false;
    this.replace(key, { ...slot.card, width: w, height: h });
    return true;
  }

  /** What `PUT` takes: the cards as the draft has them, the name trimmed. */
  body(): UpdateDashboardBody {
    return {
      version: this.source.version,
      name: this.name().trim(),
      cards: this.slots().map((s) => s.card),
    };
  }

  /** Whether some cards are placeholders: they stand for cards of the stored dashboard and mean nothing without it. */
  readonly hasPlaceholders = computed(() => this.slots().some((s) => isPlaceholder(s.card)));

  /** The cards another dashboard can be created with. */
  ownCards(): readonly Card[] {
    return this.slots()
      .map((s) => s.card)
      .filter((card) => !isPlaceholder(card));
  }

  private slot(card: Card): Slot {
    return { key: this.nextKey++, card };
  }
}
