import { Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { NgTemplateOutlet } from '@angular/common';

import type { AllocationGrouping, AssetId } from '../../../../api/generated';
import type { OwnPriced } from '../../../../core/analytics/own-priced';
import { signOf } from '../../../../core/entries/decimal';
import { type AmountAsset, shortAmount } from '../../../../core/format/amount';
import { Amount } from '../../../../ui/amount/amount';
import { DoubleRing, type RingGroup, type RingMark } from '../../../../ui/chart/double-ring-chart';
import { OwnPricedNote } from '../../../../ui/chart/own-priced-note';
import { RingChart, type RingSlice } from '../../../../ui/chart/ring-chart';
import type { Money } from '../card-result';
import { allocationGroupings } from './allocation';
import type { Split, SplitGroup, SplitRow } from './split';

/** The split as its rings with the legend beside them, and what has no sector under them. */
@Component({
  selector: 'ws-dash-alloc',
  imports: [Amount, DoubleRing, NgTemplateOutlet, OwnPricedNote, RingChart, RouterLink],
  templateUrl: './allocation-view.html',
  host: { style: 'display: contents' },
})
export class AllocationView {
  private readonly router = inject(Router);

  readonly split = input.required<Split>();
  readonly asset = input.required<AmountAsset>();
  readonly groupBy = input.required<AllocationGrouping>();
  readonly market = input(false);
  readonly ownPriced = input<readonly OwnPriced[]>([]);
  readonly unpriced = input<readonly (Money & { readonly id: AssetId })[]>([]);
  /** A preview has no links. */
  readonly links = input(true);

  protected readonly pointed = signal<RingMark | null>(null);
  protected readonly focused = signal<RingMark | null>(null);
  protected readonly marked = computed(() => {
    const known = (m: RingMark | null) =>
      m !== null &&
      this.split().groups.some(
        (g) => g.key === m.group && (m.part === null || g.parts.some((p) => p.key === m.part)),
      );
    return [this.pointed(), this.focused()].find(known) ?? null;
  });
  protected readonly ringMarked = computed(() => this.marked()?.group ?? null);

  protected readonly grouping = computed(
    () => allocationGroupings.find((g) => g.value === this.groupBy())?.label ?? '',
  );
  protected readonly ownPricedLabel = $localize`:@@dash.ownPriced:By own prices:`;
  protected readonly short = computed(() => shortAmount(this.split().total, this.asset()));
  protected readonly anyBelow = computed(() => this.split().below.length > 0);
  protected readonly anySector = computed(() => signOf(this.split().sectors) > 0);

  protected readonly middle = computed(() => {
    const mark = this.marked();
    const group = this.split().groups.find((g) => g.key === mark?.group);
    if (!group) return null;
    const row: SplitRow = group.parts.find((p) => p.key === mark?.part) ?? group;
    return { share: row.share, name: row.name ?? $localize`:@@dash.rest:Rest` };
  });

  protected readonly slices = computed<readonly RingSlice[]>(() =>
    this.split().groups.map((g, i) => ({
      id: g.key,
      amount: g.amount,
      part: g.rest === null ? i + 1 : null,
      opens: this.opens(g),
    })),
  );
  protected readonly rings = computed<readonly RingGroup[]>(() =>
    this.split().groups.map((g, i) => ({
      id: g.key,
      part: g.rest === null ? i + 1 : null,
      opens: this.opens(g),
      parts: (g.parts.length ? g.parts : [g]).map((p) => ({
        id: p.key,
        amount: p.amount,
        opens: this.opens(p),
      })),
    })),
  );

  private opens(row: SplitRow): boolean {
    return this.links() && row.link !== null;
  }

  protected colour(group: SplitGroup, index: number): string {
    return `is-part-${group.rest === null ? index + 1 : 'rest'}`;
  }

  protected isMarked(group: string, part: string | null): boolean {
    const mark = this.marked();
    return mark?.group === group && (mark.part === null || mark.part === part);
  }

  protected pointRing(key: string | null): void {
    this.pointed.set(key === null ? null : { group: key, part: null });
  }

  protected openSlice(key: string): void {
    this.open({ group: key, part: null });
  }

  protected open(mark: RingMark): void {
    const group = this.split().groups.find((g) => g.key === mark.group);
    const row = group?.parts.find((p) => p.key === mark.part) ?? group;
    if (row?.link) void this.router.navigate([...row.link]);
  }
}
