import { Component, computed, inject, signal } from '@angular/core';

import { type AssetId, AssetsApi, type AssetView } from '../../api/generated';
import { AssetFilters } from '../../core/assets/asset-filters';
import { AssetList } from '../../core/assets/asset-list';
import { assetChip, typeLabel } from '../../core/assets/asset-types';
import { errorText } from '../../core/errors/error-text';
import { request } from '../../core/http/api-result';
import { WalletAssetsStore } from '../../core/wallet-assets/wallet-assets-store';
import { Button } from '../../ui/button/button';
import { Chip } from '../../ui/chip/chip';
import { EntityIcon } from '../../ui/entity-icon/entity-icon';
import { DialogLayout, DialogRef } from '../../ui/dialog/dialog';
import { Pill } from '../../ui/pill/pill';
import { Empty, ErrorState, SkeletonRows } from '../../ui/states/states';
import { Toasts } from '../../ui/toast/toast';
import { walletAssetFailureToast } from './asset-failure';

/** What the dialog closes with: «Створити свій актив» asks the page to open the custom asset dialog. */
export type CatalogueResult = 'create';

/** «Додати з каталогу»: the active global assets, each enabled in the wallet or ready to be. */
@Component({
  selector: 'ws-catalogue-dialog',
  imports: [
    AssetFilters,
    Button,
    Chip,
    DialogLayout,
    Empty,
    EntityIcon,
    ErrorState,
    Pill,
    SkeletonRows,
  ],
  template: `
    <ws-dialog i18n-heading="@@catalogue.heading" heading="Add from the catalogue" wide>
      <p class="form-note" i18n="@@catalogue.note">
        Global assets. Your own asset is created separately.
      </p>
      <ws-asset-filters [list]="list" [archivedSwitch]="false" />
      @switch (list.status()) {
        @case ('failed') {
          @if (list.failure(); as failure) {
            <ws-error-state
              i18n-heading="@@assets.loadFailed"
              heading="Could not load assets"
              [failure]="failure"
              (retry)="list.reload()"
            />
          }
        }
        @case ('ready') {
          @if (isEmpty()) {
            <ws-empty
              icon="assets"
              i18n-heading="@@catalogue.empty"
              heading="No global assets yet"
              i18n-text="@@catalogue.emptyText"
              text="Currencies and other shared assets are added by an administrator. You can create your own asset."
            />
          } @else if (noResults()) {
            <ws-empty
              i18n-heading="@@assets.noResults"
              heading="Nothing found"
              i18n-text="@@assets.noResultsText"
              text="No assets match the search and filters. Change them or reset."
            >
              <button type="button" wsButton="ghost" (click)="list.resetFilters()">
                <span i18n="@@assets.resetFilters">Reset filters</span>
              </button>
            </ws-empty>
          } @else {
            <div class="card list">
              @for (asset of list.items(); track asset.id) {
                <div class="row">
                  <ws-entity-icon [iconId]="asset.icon" size="lg" round>
                    <ws-chip asset [tone]="chip(asset).tone">{{ chip(asset).text }}</ws-chip>
                  </ws-entity-icon>
                  <div class="row-main">
                    <div class="row-title">{{ asset.name }}</div>
                    <div class="row-sub">
                      <span class="mono">{{ asset.ticker }}</span> · {{ type(asset) }}
                      @if (disabledHere(asset.id)) {
                        · <span i18n="@@catalogue.disabledHere">disabled in the wallet</span>
                      }
                    </div>
                  </div>
                  @if (enabled(asset.id)) {
                    <ws-pill tone="pos" dot i18n="@@catalogue.enabled">Enabled</ws-pill>
                  } @else {
                    <button
                      type="button"
                      wsButton="soft"
                      [attr.aria-label]="enableLabel(asset)"
                      [disabled]="busy().has(asset.id)"
                      (click)="enable(asset)"
                    >
                      <span i18n="@@catalogue.enable">Enable</span>
                    </button>
                  }
                </div>
              }
            </div>
            @if (list.next()) {
              <div class="list-more">
                <button
                  type="button"
                  wsButton="ghost"
                  [disabled]="list.loadingMore()"
                  (click)="more()"
                  i18n="@@assets.more"
                >
                  Show more
                </button>
              </div>
            }
          }
        }
        @default {
          <ws-skeleton-rows [count]="5" />
        }
      }
      <button dialogActions wsButton="ghost" type="button" (click)="ref.close('create')">
        <span i18n="@@assets.createOwn">Create your own asset</span>
      </button>
      <button dialogActions wsButton="primary" type="button" (click)="ref.close()">
        <span i18n="@@catalogue.done">Done</span>
      </button>
    </ws-dialog>
  `,
})
export class CatalogueDialog {
  protected readonly ref = inject<DialogRef<CatalogueResult>>(DialogRef);
  private readonly store = inject(WalletAssetsStore);
  private readonly api = inject(AssetsApi);
  private readonly toasts = inject(Toasts);

  /** Global assets only, active ones: no scope switch, no archived ones. */
  protected readonly list = new AssetList(
    (query) => request(this.api.listAssets({ ...query, scope: 'Global' })),
    { q: '', types: [], scope: 'all', archived: false },
  );
  protected readonly busy = signal<ReadonlySet<AssetId>>(new Set());
  protected readonly isEmpty = computed(
    () => this.list.status() === 'ready' && this.list.items().length === 0 && !this.list.narrowed(),
  );
  protected readonly noResults = computed(
    () => this.list.status() === 'ready' && this.list.items().length === 0 && this.list.narrowed(),
  );
  protected readonly chip = assetChip;
  protected readonly type = (asset: AssetView) => typeLabel(asset.type);

  constructor() {
    void this.list.reload();
  }

  protected enabled(id: AssetId): boolean {
    return this.store.of(id)?.isActive === true;
  }

  protected disabledHere(id: AssetId): boolean {
    const view = this.store.of(id);
    return view !== undefined && !view.isActive;
  }

  protected enableLabel(asset: AssetView): string {
    return $localize`:@@catalogue.enableOf:Enable ${asset.ticker}:ticker:`;
  }

  protected async enable(asset: AssetView): Promise<void> {
    this.busy.update((ids) => new Set(ids).add(asset.id));
    const r = await this.store.enable(asset.id);
    this.busy.update((ids) => {
      const next = new Set(ids);
      next.delete(asset.id);
      return next;
    });
    if (!r.ok)
      walletAssetFailureToast(
        this.toasts,
        $localize`:@@catalogue.enableFailed:Could not enable`,
        r.failure,
      );
  }

  protected async more(): Promise<void> {
    const failure = await this.list.more();
    if (failure) this.toasts.show('err', errorText(failure).message);
  }
}
