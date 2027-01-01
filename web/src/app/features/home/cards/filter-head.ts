import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Icon } from '../../../ui/icon/icon';
import type { ChartHead, FilterHead } from './card-result';

/**
 * The period of a card with a filter with its dates, the links to the screens with the same figures, and what narrows it.
 * What is put inside follows them as their sibling, so the design's `.dash-sub ~ .dash-message` reaches it.
 */
@Component({
  selector: 'ws-dash-filter',
  imports: [Icon, RouterLink],
  template: `
    @let h = head();
    <div class="dash-sub">
      <p class="dash-period">
        <b>{{ h.period }}</b>
        @if (h.dates) {
          {{ dot }}{{ h.dates }}
        }
        @if (h.market) {
          {{ dot }}<ng-container i18n="@@analytics.byMarket">at market prices</ng-container>
        }
        @if (own()) {
          <span class="pill" i18n="@@dash.ownPeriod">own period</span>
        }
      </p>
      @if (links() && (h.analytics || h.entries)) {
        <p class="dash-links">
          @if (h.analytics; as analytics) {
            <a
              [routerLink]="h.analyticsPath ?? '/analytics'"
              [queryParams]="analytics"
              i18n="@@dash.toAnalytics"
              >Analytics</a
            >
          }
          @if (h.entries; as entries) {
            <a routerLink="/entries" [queryParams]="entries" i18n="@@dash.toEntries">Entries</a>
          }
        </p>
      }
    </div>
    @if (h.narrowing) {
      <p class="dash-filter">
        <ws-icon name="filters" [size]="14" />
        <span>{{ h.narrowing }}</span>
      </p>
    }
    <ng-content />
  `,
  host: { style: 'display: contents' },
})
export class DashFilter {
  readonly head = input.required<FilterHead | ChartHead>();
  /** The card keeps its own period while a common one is chosen. */
  readonly own = input(false);
  /** A preview has no links. */
  readonly links = input(true);
  protected readonly dot = '· ';
}
