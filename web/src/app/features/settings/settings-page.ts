import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormField, form, readonly, required, submit } from '@angular/forms/signals';
import { firstValueFrom } from 'rxjs';

import type { ApiError, AssetId } from '../../api/generated';
import { SessionStore } from '../../core/auth/session';
import { errorText } from '../../core/errors/error-text';
import { serverErrors } from '../../core/errors/server-errors';
import { FoldersStore } from '../../core/folders/folders-store';
import type { ApiFailure } from '../../core/http/api-failure';
import { groupWalletAssets } from '../../core/wallet-assets/wallet-asset-groups';
import { walletAssetName } from '../../core/wallet-assets/wallet-asset-order';
import { WalletAssetsStore } from '../../core/wallet-assets/wallet-assets-store';
import { utcOffset } from '../../core/wallet/zone-offset';
import { Zones } from '../../core/wallet/zones';
import { Wallets } from '../../core/wallet/wallets';
import { Button } from '../../ui/button/button';
import { Dialogs } from '../../ui/dialog/dialog';
import { Field, Input, Select } from '../../ui/field/field';
import { Icon } from '../../ui/icon/icon';
import { ErrorState, SkeletonRows } from '../../ui/states/states';
import { Toasts } from '../../ui/toast/toast';
import { ZonePicker } from '../../ui/zone-picker/zone-picker';
import { InviteDialog } from './invite-dialog';
import { ZoneChangeDialog, type ZoneChangeData } from './zone-change-dialog';

interface ReportingGroup {
  readonly key: string;
  readonly label: string | null;
  readonly items: readonly { readonly id: AssetId; readonly label: string }[];
}

/** «Налаштування»: the current wallet's name, time zone and reporting currency, saved together. */
@Component({
  selector: 'ws-settings-page',
  imports: [Button, ErrorState, Field, FormField, Icon, Input, Select, SkeletonRows, ZonePicker],
  templateUrl: './settings-page.html',
})
export class SettingsPage {
  protected readonly wallets = inject(Wallets);
  private readonly zonesSource = inject(Zones);
  private readonly session = inject(SessionStore);
  private readonly folders = inject(FoldersStore);
  private readonly assets = inject(WalletAssetsStore);
  private readonly dialogs = inject(Dialogs);
  private readonly toasts = inject(Toasts);

  /** Only the wallet's Owner renames it; for everyone else «Назва» is read-only. */
  protected readonly isOwner = computed(() => this.wallets.current()?.role === 'Owner');
  protected readonly model = signal({ name: '', zone: '', displayAsset: '' });
  protected readonly form = form(this.model, (p) => {
    required(p.name, { message: $localize`:@@wallet.nameRequired:Enter a wallet name.` });
    readonly(p.name, () => !this.isOwner());
  });
  protected readonly inviting = signal(false);
  /** The refusal of a rename by a member, shown above the actions (the name field is read-only then, so it cannot carry it). */
  protected readonly notice = signal<string | null>(null);

  private readonly zoneList = signal<readonly string[] | null>(null);
  private readonly zonesFailure = signal<ApiFailure<ApiError> | null>(null);

  protected readonly ownerOnlyHint = $localize`:@@settings.nameOwnerOnly:Only the wallet's Owner can rename it.`;
  protected readonly notSelected = $localize`:@@walletAsset.reportingNone:Not selected`;
  protected readonly topLevel = $localize`:@@account.topLevel:Top level`;

  /** The supported zones, with the wallet's own first in case the list does not hold it. */
  protected readonly zones = computed(() => {
    const list = this.zoneList() ?? [];
    const own = this.wallets.zone();
    return list.includes(own) ? list : [own, ...list];
  });

  protected readonly status = computed(() => {
    if (
      this.assets.status() === 'failed' ||
      this.folders.status() === 'failed' ||
      this.zonesFailure() !== null
    )
      return 'failed';
    return this.assets.status() === 'ready' &&
      this.folders.status() === 'ready' &&
      this.zoneList() !== null
      ? 'ready'
      : 'loading';
  });
  protected readonly failure = computed<ApiFailure<ApiError> | null>(
    () => this.folders.failure() ?? this.assets.failure() ?? this.zonesFailure(),
  );

  /** The enabled assets of the active catalogue, folders first and the top level last; the saved currency stays a choice even when retired. */
  protected readonly choices = computed<readonly ReportingGroup[]>(() => {
    const saved = this.wallets.displayAsset();
    const list = this.assets.active().filter((w) => w.asset.isActive || w.asset.id === saved);
    return groupWalletAssets(this.folders.tree(), list).map((g) => ({
      key: g.key,
      label: g.label,
      items: g.items.map((w) => ({
        id: w.asset.id,
        label: `${w.asset.ticker} · ${walletAssetName(w)}`,
      })),
    }));
  });

  /** What the wallet holds now, in the form's shape. */
  private readonly saved = computed(() => ({
    name: this.wallets.current()?.name ?? '',
    zone: this.wallets.zone(),
    displayAsset: this.wallets.displayAsset() ?? '',
  }));
  protected readonly changed = computed(() => {
    const m = this.model();
    const s = this.saved();
    return m.name.trim() !== s.name || m.zone !== s.zone || m.displayAsset !== s.displayAsset;
  });

  constructor() {
    // A computed, so a session that changes only in its user does not reset the edits.
    const walletId = computed(() => this.session.session()?.walletId ?? null);
    effect(() => {
      const wallet = walletId();
      untracked(() => {
        this.notice.set(null);
        this.folders.enter(wallet);
        this.assets.enter(wallet);
        this.model.set(this.saved());
        void this.loadZones();
      });
    });
  }

  protected reload(): void {
    void this.folders.load();
    void this.assets.load();
    void this.loadZones();
  }

  protected offsetOf(zone: string): string {
    return utcOffset(zone);
  }

  protected formError(): string | null {
    return (
      this.form()
        .errors()
        .find((e) => !e.fieldTree)?.message ?? null
    );
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    this.notice.set(null);
    await submit(this.form, async () => {
      const m = this.model();
      const from = this.wallets.zone();
      if (m.zone !== from && !(await this.confirmZone(from, m.zone))) return undefined;
      const r = await this.wallets.update(
        m.name.trim(),
        m.zone,
        (m.displayAsset || null) as AssetId | null,
      );
      if (!r.ok) {
        if (r.failure.kind === 'api' && r.failure.body.error === 'NotWalletOwner') {
          await this.takeCurrentValues();
          this.notice.set(errorText(r.failure).message);
          return undefined;
        }
        return serverErrors(r.failure, {
          fields: { name: this.form.name, zone: this.form.zone },
          codes: { DisplayAssetNotEnabled: this.form.displayAsset },
        });
      }
      this.model.set(this.saved());
      this.toasts.show(
        'ok',
        $localize`:@@settings.saved:Settings saved`,
        $localize`:@@account.quoted:“${r.value.name}:name:”`,
      );
      return undefined;
    });
  }

  /**
   * The form held a name that was not the wallet's (somebody renamed it): read the wallet again and take its current
   * values for every field the member had not edited, keeping only the real edits. Nothing changes when the read fails.
   */
  private async takeCurrentValues(): Promise<void> {
    const before = this.saved();
    if (!(await this.wallets.refresh())) return;
    const now = this.saved();
    this.model.update((m) => ({
      name: now.name,
      zone: m.zone === before.zone ? now.zone : m.zone,
      displayAsset: m.displayAsset === before.displayAsset ? now.displayAsset : m.displayAsset,
    }));
  }

  /** Creates an invitation and shows its code; the code is not kept anywhere after the dialog closes. */
  protected async invite(): Promise<void> {
    if (this.inviting()) return;
    this.inviting.set(true);
    const r = await this.wallets.invite();
    this.inviting.set(false);
    if (!r.ok) {
      this.toasts.show('err', errorText(r.failure).message);
      return;
    }
    this.dialogs.open(InviteDialog, r.value);
  }

  private async confirmZone(from: string, to: string): Promise<boolean> {
    const data: ZoneChangeData = {
      from,
      fromOffset: utcOffset(from),
      to,
      toOffset: utcOffset(to),
    };
    const ref = this.dialogs.open<boolean, ZoneChangeData>(ZoneChangeDialog, data);
    return (await firstValueFrom(ref.closed, { defaultValue: false })) === true;
  }

  private async loadZones(): Promise<void> {
    this.zonesFailure.set(null);
    const r = await this.zonesSource.load();
    if (r.ok) this.zoneList.set(r.value.zones);
    else this.zonesFailure.set(r.failure);
  }
}
