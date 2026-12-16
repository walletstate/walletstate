import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { PageTitle } from '../core/page/page-title';
import { Brand } from '../ui/brand/brand';
import { Icon } from '../ui/icon/icon';
import { UserMenu } from './user-menu';

/** The administration frame: its own side bar, no wallet switcher, so it works without a current wallet. */
@Component({
  selector: 'ws-admin-shell',
  imports: [Brand, Icon, RouterLink, RouterLinkActive, RouterOutlet, UserMenu],
  template: `
    <nav class="sidenav" i18n-aria-label="@@admin.nav" aria-label="Administration">
      <ws-brand />
      <a class="navlink" routerLink="/home">
        <ws-icon name="back" [size]="20" />
        <span i18n="@@admin.toWallet">To the wallet</span>
      </a>
      <div class="nav-section-label" i18n="@@nav.admin">Administration</div>
      <a
        class="navlink"
        routerLink="/admin/assets"
        routerLinkActive="active"
        ariaCurrentWhenActive="page"
      >
        <ws-icon name="assets" [size]="20" />
        <span i18n="@@admin.globalAssets">Global assets</span>
      </a>
      <a
        class="navlink"
        routerLink="/admin/prices"
        routerLinkActive="active"
        ariaCurrentWhenActive="page"
      >
        <ws-icon name="prices" [size]="20" />
        <span i18n="@@admin.marketPrices">Market prices</span>
      </a>
      <a
        class="navlink"
        routerLink="/admin/icons"
        routerLinkActive="active"
        ariaCurrentWhenActive="page"
      >
        <ws-icon name="picture" [size]="20" />
        <span i18n="@@admin.icons">Icons</span>
      </a>
      <a
        class="navlink"
        routerLink="/admin/users"
        routerLinkActive="active"
        ariaCurrentWhenActive="page"
      >
        <ws-icon name="users" [size]="20" />
        <span i18n="@@admin.users">Users</span>
      </a>
      <a
        class="navlink"
        routerLink="/admin/price-jobs"
        routerLinkActive="active"
        ariaCurrentWhenActive="page"
      >
        <ws-icon name="sync" [size]="20" />
        <span i18n="@@admin.priceJobs">Price sources</span>
      </a>
    </nav>

    <div class="main">
      <header class="topbar">
        <div class="topbar-wallet">
          @if (back(); as b) {
            <a class="icon-btn" [routerLink]="b.link" [attr.aria-label]="backLabel(b.label)">
              <ws-icon name="back" />
            </a>
          } @else {
            <a
              class="icon-btn"
              routerLink="/home"
              i18n-aria-label="@@admin.toWallet"
              aria-label="To the wallet"
            >
              <ws-icon name="back" />
            </a>
          }
        </div>
        <div class="topbar-title is-shown" [class.has-back]="back()">
          @if (back(); as b) {
            <a class="topbar-back" [routerLink]="b.link">{{ b.label }}</a>
          } @else {
            <small class="topbar-eyebrow" i18n="@@nav.admin">Administration</small>
          }
          <h1>{{ title() }}</h1>
        </div>
        <span class="topbar-spacer"></span>
        <div class="topbar-actions"><ws-user-menu /></div>
      </header>
      <main class="scroll-area">
        <router-outlet />
      </main>
    </div>
  `,
  host: { class: 'app' },
})
export class AdminShell {
  private readonly pageTitle = inject(PageTitle);
  protected readonly title = this.pageTitle.current;
  protected readonly back = this.pageTitle.back;

  protected backLabel(label: string): string {
    return $localize`:@@nav.back:Back to ${label}:label:`;
  }
}
