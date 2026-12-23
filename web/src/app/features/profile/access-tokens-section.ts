import { Component, inject } from '@angular/core';

import type { AccessTokenView } from '../../api/generated';
import { SessionStore } from '../../core/auth/session';
import { dateOf, dayKey, timeOf } from '../../core/entries/entry-time';
import { Wallets } from '../../core/wallet/wallets';
import { Button } from '../../ui/button/button';
import { Dialogs } from '../../ui/dialog/dialog';
import { Icon } from '../../ui/icon/icon';
import { Pill } from '../../ui/pill/pill';
import { ErrorState } from '../../ui/states/states';
import { Toasts } from '../../ui/toast/toast';
import { AccessTokensStore } from './access-tokens-store';
import { CreateTokenDialog } from './create-token-dialog';
import { RevokeTokenDialog } from './revoke-token-dialog';

/** The profile's «Доступ для AI» card: the user's access tokens, creating and revoking them. */
@Component({
  selector: 'ws-access-tokens-section',
  imports: [Button, ErrorState, Icon, Pill],
  providers: [AccessTokensStore],
  templateUrl: './access-tokens-section.html',
})
export class AccessTokensSection {
  protected readonly store = inject(AccessTokensStore);
  private readonly dialogs = inject(Dialogs);
  private readonly toasts = inject(Toasts);
  private readonly wallets = inject(Wallets);
  protected readonly isAdmin = inject(SessionStore).isAdmin;

  constructor() {
    void this.store.load();
  }

  protected scopeText(token: AccessTokenView): string {
    return token.scope === 'ReadWrite'
      ? $localize`:@@accessToken.scopeReadWrite:Read and change`
      : $localize`:@@accessToken.scopeRead:Read only`;
  }

  /** `Домашній · ` or `Адміністрування · `, before the hint. */
  protected targetPart({ target }: AccessTokenView): string {
    const name =
      target.kind === 'Admin'
        ? $localize`:@@accessToken.targetAdmin:Administration`
        : target.walletName;
    return `${name} · `;
  }

  protected hintText(token: AccessTokenView): string {
    return `wsat_…${token.hint}`;
  }

  /** `Створено 14.12.2026 · `, shown on wide screens only. */
  protected createdPart(token: AccessTokenView): string {
    return `${this.created(token)} · `;
  }

  /** `Використано сьогодні о 10:42 · Діє до 14.03.2027`. */
  protected usagePart(token: AccessTokenView): string {
    return `${this.lastUsed(token)} · ${this.expiry(token)}`;
  }

  /** `Створено 14.12.2026`. */
  protected created(token: AccessTokenView): string {
    const date = dateOf(token.createdAt, this.wallets.zone());
    return $localize`:@@accessToken.created:Created ${date}:date:`;
  }

  /** `Використано сьогодні о 10:42`, `Використано 28.11.2026` or `Не використовувався`. */
  protected lastUsed(token: AccessTokenView): string {
    const at = token.lastUsedAt;
    if (!at) return $localize`:@@accessToken.neverUsed:Never used`;
    const zone = this.wallets.zone();
    if (dayKey(at, zone) === dayKey(Date.now(), zone)) {
      const time = timeOf(at, zone);
      return $localize`:@@accessToken.usedToday:Used today at ${time}:time:`;
    }
    const date = dateOf(at, zone);
    return $localize`:@@accessToken.used:Used ${date}:date:`;
  }

  /** `Діє до 14.03.2027`, `Діяв до 30.11.2026` or `Без терміну`. */
  protected expiry(token: AccessTokenView): string {
    const at = token.expiresAt;
    if (!at) return $localize`:@@accessToken.noExpiry:No expiry`;
    const date = dateOf(at, this.wallets.zone());
    return token.expired
      ? $localize`:@@accessToken.expiredOn:Expired ${date}:date:`
      : $localize`:@@accessToken.validUntil:Valid until ${date}:date:`;
  }

  protected revokeLabel(token: AccessTokenView): string {
    return $localize`:@@accessToken.revokeNamed:Revoke the token “${token.name}:name:”`;
  }

  protected openCreate(): void {
    this.dialogs.open(CreateTokenDialog, { store: this.store }, { width: 640 });
  }

  protected async revoke(token: AccessTokenView): Promise<void> {
    const confirmed = await new Promise<boolean>((resolve) => {
      this.dialogs
        .open<boolean>(RevokeTokenDialog, { name: token.name, target: token.target })
        .closed.subscribe((v) => resolve(v === true));
    });
    if (!confirmed) return;
    const r = await this.store.revoke(token.id);
    const gone =
      !r.ok && r.failure.kind === 'api' && r.failure.body.error === 'AccessTokenNotFound';
    if (r.ok || gone) this.toasts.show('ok', $localize`:@@accessToken.revoked:Token revoked`);
    else
      this.toasts.show(
        'err',
        $localize`:@@accessToken.revokeFailed:Could not revoke the token`,
        $localize`:@@accessToken.revokeFailedText:Try again.`,
      );
  }
}
