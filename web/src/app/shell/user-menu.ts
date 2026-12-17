import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { SessionStore } from '../core/auth/session';
import { SignInRedirect } from '../core/auth/sign-in-redirect';
import { PhoneWidth } from '../core/page/breakpoints';
import { Theme, type ThemeChoice } from '../core/theme/theme';
import { initials } from '../core/wallet/wallets';
import { Icon } from '../ui/icon/icon';
import { Segmented, type SegmentOption } from '../ui/segmented/segmented';
import { ActiveDestination } from './active-destination';
import { destinations } from './destinations';
import { ServerVersion } from './server-version';

@Component({
  selector: 'ws-user-menu',
  imports: [CdkMenu, CdkMenuItem, CdkMenuTrigger, Icon, RouterLink, Segmented],
  template: `
    <button
      type="button"
      class="avatar"
      [cdkMenuTriggerFor]="menu"
      i18n-aria-label="@@user.menu"
      aria-label="User menu"
    >
      {{ avatar() }}
    </button>
    <ng-template #menu>
      <div class="menu menu-wide" cdkMenu>
        @if (session.user(); as user) {
          <div class="menu-user">
            <span class="menu-user-name">{{ user.displayName }}</span>
            <span class="menu-user-login">{{ login() }}</span>
          </div>
          <div class="menu-sep"></div>
        }
        <a class="menu-item" cdkMenuItem routerLink="/profile">
          <ws-icon name="user" [size]="16" />
          <span i18n="@@nav.profile">Profile</span>
        </a>
        @if (phone()) {
          @for (d of menuDestinations; track d.path) {
            <a
              class="menu-item"
              cdkMenuItem
              [routerLink]="['/', d.path]"
              [attr.aria-current]="active() === d.path ? 'page' : null"
            >
              <ws-icon [name]="d.icon" [size]="16" />
              <span>{{ d.label }}</span>
            </a>
          }
        } @else {
          <a class="menu-item" cdkMenuItem routerLink="/settings">
            <ws-icon name="settings" [size]="16" />
            <span i18n="@@nav.settings">Settings</span>
          </a>
        }
        @if (session.isAdmin()) {
          <a class="menu-item" cdkMenuItem routerLink="/admin/assets">
            <ws-icon name="shield" [size]="16" />
            <span i18n="@@nav.admin">Administration</span>
          </a>
        }
        <div class="menu-sep"></div>
        <div class="menu-label" i18n="@@theme.label">Theme</div>
        <div class="theme-choice">
          <ws-segmented
            [options]="themes"
            [value]="theme.choice()"
            (valueChange)="theme.choose($event)"
            [label]="themeLabel"
          />
        </div>
        <div class="menu-sep"></div>
        <button type="button" class="menu-item" cdkMenuItem (cdkMenuItemTriggered)="signOut()">
          <ws-icon name="signOut" [size]="16" />
          <span i18n="@@user.signOut">Sign out</span>
        </button>
        @if (version.value(); as v) {
          <div class="menu-label">
            <span i18n="@@user.version">Version</span>&ngsp;<span class="menu-value">{{ v }}</span>
          </div>
        }
      </div>
    </ng-template>
  `,
  host: { class: 'popover-anchor' },
})
export class UserMenu {
  protected readonly session = inject(SessionStore);
  protected readonly theme = inject(Theme);
  protected readonly version = inject(ServerVersion);
  private readonly signIn = inject(SignInRedirect);

  /** Destinations the phone's bottom bar has no room for. */
  protected readonly menuDestinations = destinations.filter((d) => !d.onPhone);
  protected readonly phone = signal(false);
  protected readonly active = inject(ActiveDestination).path;

  protected readonly login = computed(() => {
    const username = this.session.user()?.username ?? '';
    return this.session.isAdmin()
      ? username + $localize`:@@user.adminRole: · administrator`
      : username;
  });
  protected readonly avatar = computed(() => initials(this.session.user()?.displayName ?? '', 1));
  protected readonly themeLabel = $localize`:@@theme.label:Theme`;
  protected readonly themes: readonly SegmentOption<ThemeChoice>[] = [
    { value: 'system', label: $localize`:@@theme.system:System` },
    { value: 'light', label: $localize`:@@theme.light:Light` },
    { value: 'dark', label: $localize`:@@theme.dark:Dark` },
  ];

  constructor() {
    if (typeof matchMedia !== 'function') return;
    const query = matchMedia(PhoneWidth);
    this.phone.set(query.matches);
    const listener = (e: MediaQueryListEvent) => this.phone.set(e.matches);
    query.addEventListener('change', listener);
    inject(DestroyRef).onDestroy(() => query.removeEventListener('change', listener));
  }

  protected signOut(): Promise<void> {
    return this.signIn.signOut();
  }
}
