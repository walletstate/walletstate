import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { AdminApi, type ApiError, type User } from '../../api/generated';
import { SessionStore } from '../../core/auth/session';
import { dateOf, browserZone } from '../../core/entries/entry-time';
import { errorText } from '../../core/errors/error-text';
import type { ApiFailure } from '../../core/http/api-failure';
import { request } from '../../core/http/api-result';
import { initials } from '../../core/wallet/wallets';
import { IconButton } from '../../ui/button/button';
import { Dialogs } from '../../ui/dialog/dialog';
import { Icon } from '../../ui/icon/icon';
import { Pill } from '../../ui/pill/pill';
import { ErrorState, SkeletonRows } from '../../ui/states/states';
import { Toasts } from '../../ui/toast/toast';
import { RevokeAdminDialog, type RevokeAdminData } from './revoke-admin-dialog';
import { SetPasswordDialog, type SetPasswordData } from './set-password-dialog';

/** Administration → Users: every account of the server, with role changes and password setting. */
@Component({
  selector: 'ws-users-page',
  imports: [CdkMenu, CdkMenuItem, CdkMenuTrigger, ErrorState, Icon, IconButton, Pill, SkeletonRows],
  templateUrl: './users-page.html',
})
export class UsersPage {
  private readonly api = inject(AdminApi);
  private readonly session = inject(SessionStore);
  private readonly dialogs = inject(Dialogs);
  private readonly toasts = inject(Toasts);
  private readonly router = inject(Router);

  protected readonly users = signal<readonly User[]>([]);
  protected readonly status = signal<'loading' | 'ready' | 'failed'>('loading');
  protected readonly failure = signal<ApiFailure<ApiError> | null>(null);

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.status.set('loading');
    const r = await request(this.api.listUsers());
    if (r.ok) {
      this.users.set(r.value);
      this.status.set('ready');
    } else {
      this.failure.set(r.failure);
      this.status.set('failed');
    }
  }

  protected isOwn(user: User): boolean {
    return user.id === this.session.user()?.id;
  }

  protected initials(user: User): string {
    return initials(user.displayName);
  }

  protected since(user: User): string {
    const date = dateOf(user.createdAt, browserZone());
    return $localize`:@@users.since:since ${date}:date:`;
  }

  protected actionsLabel(user: User): string {
    return $localize`:@@users.actions:Actions for ${user.username}:login:`;
  }

  protected async grant(user: User): Promise<void> {
    const r = await request(this.api.setUserRole(user.id, { role: 'Admin' }));
    if (!r.ok) {
      this.toasts.show('err', errorText(r.failure).message);
      return;
    }
    this.replace(r.value);
  }

  protected revoke(user: User): void {
    const own = this.isOwn(user);
    const ref = this.dialogs.open<User, RevokeAdminData>(RevokeAdminDialog, { user, own });
    ref.closed.subscribe((changed) => {
      if (!changed) return;
      this.replace(changed);
      if (own) void this.leaveAdmin();
    });
  }

  protected setPassword(user: User): void {
    const ref = this.dialogs.open<boolean, SetPasswordData>(SetPasswordDialog, { user });
    ref.closed.subscribe((done) => {
      if (done)
        this.toasts.show(
          'ok',
          $localize`:@@users.passwordSet:Password for ${user.username}:login: set`,
        );
    });
  }

  private replace(changed: User): void {
    this.users.update((list) => list.map((u) => (u.id === changed.id ? changed : u)));
  }

  /** The caller is no longer an administrator: refresh the session and go where an ordinary user lands. */
  private async leaveAdmin(): Promise<void> {
    await this.session.refresh();
    await this.router.navigateByUrl('/home');
  }
}
