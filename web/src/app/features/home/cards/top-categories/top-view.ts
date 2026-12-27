import { Component, computed, input } from '@angular/core';

import type { TopView } from '../../../../api/generated';
import { Amount } from '../../../../ui/amount/amount';
import type { TopGroup } from '../card-result';
import { TwoLevelRings } from '../two-levels/two-level-rings';
import { DashRing } from './top-ring';
import { TopRows } from './top-rows';

/** The ranked rows of «Топ категорій» per asset with their shares, as a list with bars or a ring with its legend. */
@Component({
  selector: 'ws-dash-top',
  imports: [Amount, DashRing, TopRows, TwoLevelRings],
  template: `
    @for (group of groups(); track group.asset.ticker) {
      @if (view() === 'Pie' && group.rows.length > 0) {
        <ws-dash-ring [group]="group" [heading]="heading(group)" [links]="links()" />
      } @else {
        <p class="dash-asset">
          <span>{{ heading(group) }}</span>
          <ws-amount [value]="group.total" [asset]="group.asset" [exact]="false" />
        </p>
        @if (group.levels; as levels) {
          @if (levels.groups.length > 0) {
            <ws-two-level-rings
              [groups]="levels.groups"
              [asset]="group.asset"
              [total]="group.total"
              [caption]="sideName()"
              restOfGroups="items"
              restOfParts="categories"
              [links]="links()"
            />
          }
        } @else {
          <ws-dash-top-rows [group]="group" [links]="links()" />
        }
      }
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
    }
  `,
  host: { style: 'display: contents' },
})
export class DashTop {
  readonly groups = input.required<readonly TopGroup[]>();
  readonly side = input.required<'Expenses' | 'Income'>();
  readonly view = input<TopView>('Bars');
  /** A preview has no links. */
  readonly links = input(true);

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
