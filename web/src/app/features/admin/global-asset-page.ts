import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AdminApi, type ApiError, type AssetId, type AssetView } from '../../api/generated';
import { AssetDialog, type AssetDialogData } from '../../core/assets/asset-dialog';
import { assetChip, toAssetId, typeLabel } from '../../core/assets/asset-types';
import { BondTermsCard } from '../../core/bonds/bond-terms-card';
import { DistributionsCard } from '../../core/distributions/distributions-card';
import type { ApiFailure } from '../../core/http/api-failure';
import { request } from '../../core/http/api-result';
import { PageTitle } from '../../core/page/page-title';
import { PriceCard } from '../../core/prices/price-card';
import { Button } from '../../ui/button/button';
import { Chip } from '../../ui/chip/chip';
import { EntityIcon } from '../../ui/entity-icon/entity-icon';
import { Dialogs } from '../../ui/dialog/dialog';
import { Icon } from '../../ui/icon/icon';
import { Pill } from '../../ui/pill/pill';
import { ErrorState, SkeletonRows } from '../../ui/states/states';

/** Administration → a global asset: its fields and its market prices. */
@Component({
  selector: 'ws-global-asset-page',
  imports: [
    BondTermsCard,
    Button,
    Chip,
    DistributionsCard,
    EntityIcon,
    ErrorState,
    Icon,
    Pill,
    PriceCard,
    RouterLink,
    SkeletonRows,
  ],
  templateUrl: './global-asset-page.html',
})
export class GlobalAssetPage {
  readonly assetId = input.required<AssetId, string>({ transform: toAssetId });

  private readonly api = inject(AdminApi);
  private readonly dialogs = inject(Dialogs);
  private readonly pageTitle = inject(PageTitle);

  protected readonly asset = signal<AssetView | null>(null);
  /** Every global asset (archived ones too): the other side of a market price is one of them. */
  protected readonly all = signal<readonly AssetView[]>([]);
  protected readonly failure = signal<ApiFailure<ApiError> | null>(null);
  protected readonly others = computed(() => this.all().filter((a) => a.id !== this.assetId()));

  protected readonly typeLabel = typeLabel;
  protected readonly chip = assetChip;

  constructor() {
    effect(() => {
      const id = this.assetId();
      untracked(() => void this.load(id));
    });
  }

  protected identifiers(asset: AssetView): { key: string; value: string }[] {
    return Object.entries(asset.identifiers).map(([key, value]) => ({ key, value }));
  }

  /** The administration has no endpoint for one global asset, so the list is read through to find it. */
  protected async load(id: AssetId = this.assetId()): Promise<void> {
    this.asset.set(null);
    this.failure.set(null);
    const found: AssetView[] = [];
    let cursor: string | undefined;
    do {
      const r = await request(
        this.api.listGlobalAssets({ includeRetired: true, ...(cursor ? { cursor } : {}) }),
      );
      if (id !== this.assetId()) return;
      if (!r.ok) {
        this.failure.set(r.failure);
        return;
      }
      found.push(...r.value.items);
      cursor = r.value.next ?? undefined;
    } while (cursor);
    this.all.set(found);
    const asset = found.find((a) => a.id === id);
    if (asset) this.show(asset);
    else this.failure.set({ kind: 'unknown', status: 404, requestId: null });
  }

  protected edit(asset: AssetView): void {
    this.dialogs
      .open<AssetView | undefined, AssetDialogData>(AssetDialog, { mode: 'global', asset })
      .closed.subscribe((saved) => {
        if (!saved) return;
        this.all.update((l) => l.map((a) => (a.id === saved.id ? saved : a)));
        this.show(saved);
      });
  }

  private show(asset: AssetView): void {
    this.asset.set(asset);
    this.pageTitle.set(asset.name);
  }
}
