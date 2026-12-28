import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import type { AllocationGrouping, AssetId } from '../../../../api/generated';
import type { OwnPriced } from '../../../../core/analytics/own-priced';
import { signOf } from '../../../../core/entries/decimal';
import { type AmountAsset, shortAmount } from '../../../../core/format/amount';
import { Amount } from '../../../../ui/amount/amount';
import { OwnPricedNote } from '../../../../ui/chart/own-priced-note';
import { RingChart, type RingSlice } from '../../../../ui/chart/ring-chart';
import { ScrollRegion } from '../../../../ui/scroll-region/scroll-region';
import type { Money } from '../card-result';
import { allocationGroupings } from './allocation';
import { LevelName, type RestOf } from '../two-levels/level-name';
import { TwoLevelRings } from '../two-levels/two-level-rings';
import type { Split, SplitGroup } from './split';

/** The split as its rings with the legend beside them, and what has no sector under the legend. */
@Component({
  selector: 'ws-dash-alloc',
  imports: [
    Amount,
    LevelName,
    NgTemplateOutlet,
    OwnPricedNote,
    RingChart,
    RouterLink,
    ScrollRegion,
    TwoLevelRings,
  ],
  templateUrl: './allocation-view.html',
  host: { style: 'display: contents' },
})
export class AllocationView {
  private readonly router = inject(Router);

  /** The name of the card, for the region that scrolls. */
  readonly name = input.required<string>();
  readonly split = input.required<Split>();
  readonly asset = input.required<AmountAsset>();
  readonly groupBy = input.required<AllocationGrouping>();
  readonly market = input(false);
  readonly ownPriced = input<readonly OwnPriced[]>([]);
  readonly unpriced = input<readonly (Money & { readonly id: AssetId })[]>([]);
  /** A preview has no links. */
  readonly links = input(true);

  /** The marks of the one ring of assets alone. */
  protected readonly pointed = signal<string | null>(null);
  protected readonly focused = signal<string | null>(null);
  protected readonly marked = computed(() => {
    const known = (key: string | null) => this.split().groups.some((g) => g.key === key);
    return [this.pointed(), this.focused()].find(known) ?? null;
  });

  protected readonly grouping = computed(
    () => allocationGroupings.find((g) => g.value === this.groupBy())?.label ?? '',
  );
  protected readonly restOfGroups = computed<RestOf>(() =>
    this.groupBy() === 'Accounts' ? 'accounts' : 'items',
  );
  protected readonly totalLabel = $localize`:@@dash.alloc.total:Total`;
  protected readonly ownPricedLabel = $localize`:@@dash.ownPriced:By own prices:`;
  protected readonly short = computed(() => shortAmount(this.split().total, this.asset()));
  protected readonly anyBelow = computed(() => this.split().below.length > 0);
  protected readonly anySector = computed(() => signOf(this.split().sectors) > 0);

  protected readonly middle = computed(() => {
    const row = this.split().groups.find((g) => g.key === this.marked());
    return row ? { share: row.share, name: row.name ?? $localize`:@@dash.rest:Rest` } : null;
  });

  protected readonly slices = computed<readonly RingSlice[]>(() =>
    this.split().groups.map((g, i) => ({
      id: g.key,
      amount: g.amount,
      part: g.rest === null ? i + 1 : null,
      opens: this.links() && g.link !== null,
    })),
  );

  protected colour(group: SplitGroup, index: number): string {
    return `is-part-${group.rest === null ? index + 1 : 'rest'}`;
  }

  protected open(key: string): void {
    const link = this.split().groups.find((g) => g.key === key)?.link;
    if (link) void this.router.navigate([...link]);
  }
}
