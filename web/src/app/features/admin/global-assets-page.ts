import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AdminApi, type AssetView } from '../../api/generated';
import { AssetDialog, type AssetDialogData } from '../../core/assets/asset-dialog';
import { AssetFilters } from '../../core/assets/asset-filters';
import { assetUpdate } from '../../core/assets/asset-form';
import { AssetList } from '../../core/assets/asset-list';
import { assetChip, typeLabel } from '../../core/assets/asset-types';
import { errorText } from '../../core/errors/error-text';
import { request } from '../../core/http/api-result';
import { Button } from '../../ui/button/button';
import { Chip } from '../../ui/chip/chip';
import { Dialogs } from '../../ui/dialog/dialog';
import { EntityIcon } from '../../ui/entity-icon/entity-icon';
import { Icon } from '../../ui/icon/icon';
import { Pill } from '../../ui/pill/pill';
import { Empty, ErrorState, SkeletonRows } from '../../ui/states/states';
import { Toasts } from '../../ui/toast/toast';

/** Administration → Global assets: every global asset, archived ones too, with create, edit, archive and restore. */
@Component({
  selector: 'ws-global-assets-page',
  imports: [
    AssetFilters,
    Button,
    Chip,
    Empty,
    EntityIcon,
    ErrorState,
    Icon,
    Pill,
    RouterLink,
    SkeletonRows,
  ],
  templateUrl: './global-assets-page.html',
})
export class GlobalAssetsPage {
  /** A search to start with (`?q=`), as the link from an asset's page gives. */
  readonly q = input<string | undefined>();

  private readonly api = inject(AdminApi);
  private readonly dialogs = inject(Dialogs);
  private readonly toasts = inject(Toasts);

  protected readonly list = new AssetList(
    ({ q, type, includeRetired, cursor }) =>
      request(this.api.listGlobalAssets({ q, type, includeRetired, cursor })),
    { q: '', types: [], scope: 'all', archived: true },
  );
  protected readonly busy = signal<string | null>(null);
  protected readonly isEmpty = computed(
    () => this.list.status() === 'ready' && this.list.items().length === 0 && !this.list.narrowed(),
  );
  protected readonly noResults = computed(
    () => this.list.status() === 'ready' && this.list.items().length === 0 && this.list.narrowed(),
  );
  protected readonly typeLabel = typeLabel;
  protected readonly chip = assetChip;

  constructor() {
    effect(() => {
      const q = this.q() ?? '';
      untracked(() => {
        this.list.filters.update((f) => ({ ...f, q }));
        void this.list.reload();
      });
    });
  }

  /** What follows the ticker in a row: the identifiers (the type has its own cell). */
  protected details(asset: AssetView): string {
    const ids = Object.entries(asset.identifiers).map(([key, value]) => `${key}=${value}`);
    return ids.map((id) => ` · ${id}`).join('');
  }

  protected editLabel(asset: AssetView): string {
    const ticker = asset.ticker;
    return $localize`:@@admin.editLabel:Edit ${ticker}:ticker:`;
  }

  protected archiveLabel(asset: AssetView): string {
    const ticker = asset.ticker;
    return $localize`:@@admin.archiveLabel:Archive ${ticker}:ticker:`;
  }

  protected restoreLabel(asset: AssetView): string {
    const ticker = asset.ticker;
    return $localize`:@@admin.restoreLabel:Restore ${ticker}:ticker:`;
  }

  protected add(): void {
    this.open({ mode: 'global' }).subscribe((created) => {
      if (created) void this.list.reload();
    });
  }

  protected edit(asset: AssetView): void {
    this.open({ mode: 'global', asset }).subscribe((saved) => {
      if (saved) this.list.replace(saved);
    });
  }

  protected async setActive(asset: AssetView, isActive: boolean): Promise<void> {
    this.busy.set(asset.id);
    const r = await request(this.api.updateGlobalAsset(asset.id, assetUpdate(asset, isActive)));
    this.busy.set(null);
    if (!r.ok) {
      this.toasts.show('err', errorText(r.failure).message);
      return;
    }
    this.list.replace(r.value);
    const name = r.value.name;
    this.toasts.show(
      'ok',
      isActive
        ? $localize`:@@asset.restored:Asset “${name}:name:” restored`
        : $localize`:@@asset.archivedToast:Asset “${name}:name:” archived`,
    );
  }

  protected async more(): Promise<void> {
    const failure = await this.list.more();
    if (failure) this.toasts.show('err', errorText(failure).message);
  }

  private open(data: AssetDialogData) {
    return this.dialogs.open<AssetView | undefined, AssetDialogData>(AssetDialog, data).closed;
  }
}
