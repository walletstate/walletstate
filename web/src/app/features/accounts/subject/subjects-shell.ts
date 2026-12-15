import { Component, computed, effect, inject, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';

import { SessionStore } from '../../../core/auth/session';
import { DepositsStore } from '../../../core/deposits/deposits-store';
import { HoldingsStore } from '../../../core/holdings/holdings-store';
import { type TabOption, Tabs } from '../../../ui/tabs/tabs';

type TabId = 'objects' | 'instruments';

/** The «Об'єкти» destination: the tabs, which are routes, above the tab's own page; «Інструменти» carries the number of accruals and payments to record. */
@Component({
  selector: 'ws-subjects-shell',
  imports: [RouterOutlet, Tabs],
  template: `
    <div class="page page-list page-stack">
      <ws-tabs
        i18n-label="@@subjects.tabsLabel"
        label="Subject sections"
        [tabs]="tabs()"
        [value]="active()"
        (valueChange)="go($event)"
      />
      <router-outlet />
    </div>
  `,
})
export class SubjectsShell {
  private readonly router = inject(Router);
  private readonly deposits = inject(DepositsStore);
  private readonly holdings = inject(HoldingsStore);
  private readonly session = inject(SessionStore);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );

  protected readonly tabs = computed<readonly TabOption<TabId>[]>(() => [
    { value: 'objects', label: $localize`:@@subjects.tab:Subjects` },
    {
      value: 'instruments',
      label: $localize`:@@instruments.tab:Instruments`,
      badge: this.deposits.dueTotal() + this.holdings.dueTotal(),
    },
  ]);

  protected readonly active = computed<TabId>(() => {
    const path = this.url().split(/[?#]/)[0] ?? '';
    return path.endsWith('/instruments') ? 'instruments' : 'objects';
  });

  constructor() {
    effect(() => {
      const wallet = this.session.session()?.walletId ?? null;
      untracked(() => {
        this.deposits.enter(wallet);
        this.holdings.enter(wallet);
      });
    });
  }

  protected go(tab: TabId): void {
    void this.router.navigateByUrl(tab === 'instruments' ? '/subjects/instruments' : '/subjects');
  }
}
