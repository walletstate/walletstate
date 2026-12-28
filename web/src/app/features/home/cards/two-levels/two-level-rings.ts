import { Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';

import { type AmountAsset, shortAmount } from '../../../../core/format/amount';
import { Amount } from '../../../../ui/amount/amount';
import { DoubleRing, type RingGroup, type RingMark } from '../../../../ui/chart/double-ring-chart';
import { LevelName, type RestOf } from './level-name';
import type { LevelGroup, LevelRow } from './levels';

/** Groups inside and their parts outside, with the legend on two levels and what is put inside under it; pointing at a sector or a row, or focusing a row, marks both. */
@Component({
  selector: 'ws-two-level-rings',
  imports: [Amount, DoubleRing, LevelName],
  templateUrl: './two-level-rings.html',
  host: { class: 'dash-ring is-double' },
})
export class TwoLevelRings {
  private readonly router = inject(Router);

  readonly groups = input.required<readonly LevelGroup[]>();
  readonly asset = input.required<AmountAsset>();
  /** The sum in the middle while nothing is marked, and what it is of. */
  readonly total = input.required<string>();
  readonly caption = input.required<string>();
  readonly restOfGroups = input.required<RestOf>();
  readonly restOfParts = input.required<RestOf>();
  /** A preview has no links. */
  readonly links = input(true);

  protected readonly pointed = signal<RingMark | null>(null);
  protected readonly focused = signal<RingMark | null>(null);
  protected readonly marked = computed(() => {
    const known = (m: RingMark | null) =>
      m !== null &&
      this.groups().some(
        (g) => g.key === m.group && (m.part === null || g.parts.some((p) => p.key === m.part)),
      );
    return [this.pointed(), this.focused()].find(known) ?? null;
  });

  protected readonly short = computed(() => shortAmount(this.total(), this.asset()));
  protected readonly middle = computed(() => {
    const mark = this.marked();
    const row = mark && this.rowOf(mark);
    return row ? { share: row.share, name: row.name ?? $localize`:@@dash.rest:Rest` } : null;
  });

  protected readonly rings = computed<readonly RingGroup[]>(() =>
    this.groups().map((g, i) => ({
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

  private opens(row: LevelRow): boolean {
    return this.links() && row.link !== null;
  }

  private rowOf(mark: RingMark): LevelRow | undefined {
    const group = this.groups().find((g) => g.key === mark.group);
    return group?.parts.find((p) => p.key === mark.part) ?? group;
  }

  protected colour(group: LevelGroup, index: number): string {
    return `is-part-${group.rest === null ? index + 1 : 'rest'}`;
  }

  protected isMarked(group: string, part: string): boolean {
    const mark = this.marked();
    return mark?.group === group && (mark.part === null || mark.part === part);
  }

  protected open(mark: RingMark): void {
    const row = this.rowOf(mark);
    if (row?.link)
      void this.router.navigate([...row.link], row.query ? { queryParams: row.query } : {});
  }
}
