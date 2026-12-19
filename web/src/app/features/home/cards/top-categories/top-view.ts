import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Amount } from '../../../../ui/amount/amount';
import { Icon } from '../../../../ui/icon/icon';
import type { TopGroup } from '../card-result';

/** The ranked rows of «Топ категорій» per asset, each with its share as a number and a bar. */
@Component({
  selector: 'ws-dash-top',
  imports: [Amount, Icon, NgTemplateOutlet, RouterLink],
  template: `
    @for (group of groups(); track group.asset.ticker) {
      <p class="dash-asset">
        <span>{{ heading(group) }}</span>
        <ws-amount [value]="group.total" [asset]="group.asset" [exact]="false" />
      </p>
      <ol class="dash-top">
        @for (row of group.rows; track row.id) {
          <li>
            @if (row.link && links()) {
              <a class="dash-top-name" routerLink="/entries" [queryParams]="row.link">
                <ng-container *ngTemplateOutlet="name; context: { row: row }" />
              </a>
            } @else {
              <span class="dash-top-name">
                <ng-container *ngTemplateOutlet="name; context: { row: row }" />
              </span>
            }
            <ws-amount [value]="row.amount" [asset]="group.asset" [exact]="false" />
            <span class="dash-share">{{ row.share }}</span>
            <span class="dash-bar-track" aria-hidden="true"
              ><span [style.--share]="row.bar"></span
            ></span>
          </li>
        }
        @if (group.rest; as rest) {
          <li>
            <span class="dash-top-name is-rest">
              @if (rest.folders) {
                <ng-container i18n="@@dash.restFolders"
                  >Rest:
                  {rest.count, plural,
                    one {{{ rest.count }} item}
                    other {{{ rest.count }} items}
                  }</ng-container
                >
              } @else {
                <ng-container i18n="@@dash.restCategories"
                  >Rest:
                  {rest.count, plural,
                    one {{{ rest.count }} category}
                    other {{{ rest.count }} categories}
                  }</ng-container
                >
              }
            </span>
            <ws-amount [value]="rest.amount" [asset]="group.asset" [exact]="false" />
            <span class="dash-share">{{ rest.share }}</span>
            <span class="dash-bar-track is-rest" aria-hidden="true"
              ><span [style.--share]="rest.bar"></span
            ></span>
          </li>
        }
      </ol>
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
      }
    }
    <ng-template #name let-row="row">
      @if (row.folder) {
        <ws-icon name="folder" [size]="16" />
      }
      {{ row.name }}
      @if (row.retired) {
        <span class="pill" i18n="@@dash.archived">archived</span>
      }
    </ng-template>
  `,
  host: { style: 'display: contents' },
})
export class DashTop {
  readonly groups = input.required<readonly TopGroup[]>();
  readonly side = input.required<'Expenses' | 'Income'>();
  /** A preview has no links. */
  readonly links = input(true);

  private readonly several = computed(() => this.groups().length > 1);

  protected heading(group: TopGroup): string {
    const side =
      this.side() === 'Expenses'
        ? $localize`:@@dash.expenses:Expenses`
        : $localize`:@@dash.income:Income`;
    return this.several() ? `${side} · ${group.asset.ticker}` : side;
  }

  protected belowText(): string {
    return this.side() === 'Expenses'
      ? $localize`:@@dash.belowExpenses:No share, as refunds exceed spending:`
      : $localize`:@@dash.belowIncome:No share, as the sum is below zero:`;
  }
}
