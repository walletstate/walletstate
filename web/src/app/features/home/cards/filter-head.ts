import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Icon } from '../../../ui/icon/icon';
import type { FilterHead } from './card-result';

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
      </p>
      @if (links()) {
        <p class="dash-links">
          @if (h.analytics; as analytics) {
            <a routerLink="/analytics" [queryParams]="analytics" i18n="@@dash.toAnalytics"
              >Analytics</a
            >
          }
          <a routerLink="/entries" [queryParams]="h.entries" i18n="@@dash.toEntries">Entries</a>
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
  readonly head = input.required<FilterHead>();
  /** A preview has no links. */
  readonly links = input(true);
  protected readonly dot = '· ';
}
