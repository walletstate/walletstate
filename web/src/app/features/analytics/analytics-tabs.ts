import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

const exact = {
  paths: 'exact',
  queryParams: 'ignored',
  fragment: 'ignored',
  matrixParams: 'ignored',
} as const;

/** The two tabs of «Аналітика», which are routes; the period, currency, accounts and folders go with the person to the other one. */
@Component({
  selector: 'ws-analytics-tabs',
  imports: [RouterLink, RouterLinkActive],
  template: `
    <nav class="tabs" i18n-aria-label="@@analytics.tabsLabel" aria-label="Analytics">
      <a
        class="tab"
        routerLink="/analytics"
        queryParamsHandling="preserve"
        routerLinkActive="active"
        ariaCurrentWhenActive="page"
        [routerLinkActiveOptions]="exactMatch"
        i18n="@@analytics.tabIncomeExpenses"
        >Income and expenses</a
      >
      <a
        class="tab"
        routerLink="/analytics/net-worth"
        queryParamsHandling="preserve"
        routerLinkActive="active"
        ariaCurrentWhenActive="page"
        [routerLinkActiveOptions]="exactMatch"
        i18n="@@analytics.tabNetWorth"
        >Net worth</a
      >
    </nav>
  `,
})
export class AnalyticsTabs {
  protected readonly exactMatch = exact;
}
