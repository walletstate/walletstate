import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input } from '@angular/core';

import type { TopView } from '../../../../api/generated';
import type { UnpricedItem } from '../../../../core/analytics/unpriced';
import { Amount } from '../../../../ui/amount/amount';
import { ChartUnpriced } from '../../../../ui/chart/chart-unpriced';
import { ScrollRegion } from '../../../../ui/scroll-region/scroll-region';
import type { TopGroup } from '../card-result';
import { TwoLevelRings } from '../two-levels/two-level-rings';
import { DashRing } from './top-ring';
import { TopRows } from './top-rows';

/** The ranked rows of «Топ категорій» per asset with their shares, as a list with bars or a ring with its legend. */
@Component({
  selector: 'ws-dash-top',
  imports: [
    Amount,
    ChartUnpriced,
    DashRing,
    NgTemplateOutlet,
    ScrollRegion,
    TopRows,
    TwoLevelRings,
  ],
  template: `
    <div [class.dash-scroll]="view() === 'Pie'" [wsScrollRegion]="groups()" [regionName]="name()">
      @for (group of groups(); track group.asset.ticker; let last = $last) {
        <div class="dash-part">
          @if (view() === 'Pie' && group.rows.length > 0) {
            <ws-dash-ring [group]="group" [heading]="heading(group)" [links]="links()">
              <ng-container *ngTemplateOutlet="notes; context: { group, last }" />
            </ws-dash-ring>
          } @else {
            <p class="dash-asset">
              <span>{{ heading(group) }}</span>
              <ws-amount [value]="group.total" [asset]="group.asset" [exact]="false" />
            </p>
            @if (group.levels?.groups?.length) {
              <ws-two-level-rings
                [groups]="group.levels!.groups"
                [asset]="group.asset"
                [total]="group.total"
                [caption]="sideName()"
                restOfGroups="items"
                restOfParts="categories"
                [links]="links()"
              >
                <ng-container *ngTemplateOutlet="notes; context: { group, last }" />
              </ws-two-level-rings>
            } @else {
              @if (!group.levels) {
                <ws-dash-top-rows [group]="group" [links]="links()" />
              }
              <ng-container *ngTemplateOutlet="notes; context: { group, last }" />
            }
          }
        </div>
      } @empty {
        <ws-chart-unpriced card [links]="links()" [label]="unpricedLabel" [items]="unpriced()" />
      }
    </div>
    <ng-template #notes let-group="group" let-last="last">
      @if (group.below.length > 0) {
        <p class="dash-note">
          {{ belowText() }}
          @for (b of group.below; track b.id; let i = $index) {
            @if (i > 0) {
              <span>, </span>
            }
            {{ b.name }} <ws-amount [value]="b.amount" [asset]="group.asset" [exact]="false" />
          }
        </p>
        @if (group.levels?.groups?.length) {
          <p class="dash-note">
            <span i18n="@@dash.alloc.sectors">All sectors —</span>{{ ' '
            }}<ws-amount [value]="group.levels!.sectors" [asset]="group.asset" [exact]="false" />
          </p>
        }
      }
      @if (last) {
        <ws-chart-unpriced card [links]="links()" [label]="unpricedLabel" [items]="unpriced()" />
      }
    </ng-template>
  `,
  host: { style: 'display: contents' },
})
export class DashTop {
  /** The name of the card, for the region that scrolls. */
  readonly name = input.required<string>();
  readonly groups = input.required<readonly TopGroup[]>();
  readonly side = input.required<'Expenses' | 'Income'>();
  readonly view = input<TopView>('Bars');
  readonly unpriced = input<readonly UnpricedItem[]>([]);
  /** A preview has no links. */
  readonly links = input(true);

  protected readonly unpricedLabel = $localize`:@@dash.unpriced:Not counted:`;
  private readonly several = computed(() => this.groups().length > 1);

  protected readonly sideName = computed(() =>
    this.side() === 'Expenses'
      ? $localize`:@@dash.expenses:Expenses`
      : $localize`:@@dash.income:Income`,
  );

  protected heading(group: TopGroup): string {
    return this.several() ? `${this.sideName()} · ${group.asset.ticker}` : this.sideName();
  }

  protected belowText(): string {
    return this.side() === 'Expenses'
      ? $localize`:@@dash.belowExpenses:No share, as refunds exceed spending:`
      : $localize`:@@dash.belowIncome:No share, as the sum is below zero:`;
  }
}
