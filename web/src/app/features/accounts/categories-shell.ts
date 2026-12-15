import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';

import { type TabOption, Tabs } from '../../ui/tabs/tabs';

type TabId = 'income' | 'expenses';

/** The «Категорії» destination: the tabs, which are routes, above the tab's own page. */
@Component({
  selector: 'ws-categories-shell',
  imports: [RouterOutlet, Tabs],
  template: `
    <div class="page page-list page-stack">
      <ws-tabs
        i18n-label="@@categories.tabsLabel"
        label="Category trees"
        [tabs]="tabs"
        [value]="active()"
        (valueChange)="go($event)"
      />
      <router-outlet />
    </div>
  `,
})
export class CategoriesShell {
  private readonly router = inject(Router);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );

  protected readonly tabs: readonly TabOption<TabId>[] = [
    { value: 'income', label: $localize`:@@accounts.tabIncome:Income` },
    { value: 'expenses', label: $localize`:@@accounts.tabExpenses:Expenses` },
  ];

  protected readonly active = computed<TabId>(() => {
    const path = this.url().split(/[?#]/)[0] ?? '';
    return path.endsWith('/expenses') ? 'expenses' : 'income';
  });

  protected go(tab: TabId): void {
    void this.router.navigateByUrl(`/categories/${tab}`);
  }
}
