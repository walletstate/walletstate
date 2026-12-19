import { Component, input } from '@angular/core';
import { type Params, RouterLink } from '@angular/router';

import { Amount } from '../../../../ui/amount/amount';
import { Icon } from '../../../../ui/icon/icon';
import type { EntryRow } from '../card-result';

/** The newest entries of «Операції»: a row per entry that leads to it, and a link to the others. */
@Component({
  selector: 'ws-dash-entries',
  imports: [Amount, Icon, RouterLink],
  template: `
    <ul class="dash-lines">
      @for (row of rows(); track row.id) {
        <li class="dash-line">
          <span class="dash-line-icon"
            ><ws-icon [name]="row.icon" [size]="18" /><span class="visually-hidden">{{
              row.kind
            }}</span></span
          >
          <span class="dash-line-text">
            @if (links()) {
              <a class="dash-line-name" [routerLink]="['/entries', row.id]">{{ row.title }}</a>
            } @else {
              <span class="dash-line-name">{{ row.title }}</span>
            }
            <span class="dash-line-sub">{{ row.sub }}</span>
          </span>
          <span class="dash-line-sums">
            @for (a of row.amounts; track $index) {
              <ws-amount
                [class.amt-pos]="a.tone === 'pos'"
                [class.amt-muted]="a.tone === 'muted'"
                [plus]="a.tone === 'pos'"
                [value]="a.amount"
                [asset]="a.asset"
              />
            }
          </span>
        </li>
      }
    </ul>
    @if (more()) {
      <p class="dash-more">
        <ng-container i18n="@@dash.moreEntries">There are more entries</ng-container>
        @if (links()) {
          {{ dot
          }}<a routerLink="/entries" [queryParams]="query()" i18n="@@dash.showAll">show all</a>
        }
      </p>
    }
  `,
  host: { style: 'display: contents' },
})
export class DashEntries {
  readonly rows = input.required<readonly EntryRow[]>();
  readonly more = input.required<boolean>();
  /** The filter of the card, for the link to all its entries. */
  readonly query = input.required<Params>();
  /** A preview has no links. */
  readonly links = input(true);
  protected readonly dot = '· ';
}
