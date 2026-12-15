import {
  booleanAttribute,
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from '@angular/core';
import type { FormValueControl } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';

import type { AssetId, WalletAssetView } from '../../../api/generated';
import { assetChip } from '../../../core/assets/asset-types';
import { SessionStore } from '../../../core/auth/session';
import { FOLDER_KIND, FoldersStore } from '../../../core/folders/folders-store';
import {
  type WalletAssetGroup,
  groupWalletAssets,
} from '../../../core/wallet-assets/wallet-asset-groups';
import { walletAssetName } from '../../../core/wallet-assets/wallet-asset-order';
import { WalletAssetsStore } from '../../../core/wallet-assets/wallet-assets-store';
import { Chip } from '../../../ui/chip/chip';
import { Icon } from '../../../ui/icon/icon';

/** An asset in the picker: what a chip shows. */
export interface PickedAsset {
  readonly id: AssetId;
  readonly ticker: string;
  readonly name: string;
}

const matches = (w: WalletAssetView, text: string): boolean =>
  [w.asset.ticker, w.asset.name, w.displayName ?? ''].some((t) => t.toLowerCase().includes(text));

/**
 * Supported assets as an ordered list of chips picked from the wallet's enabled assets (grouped by their folders, in the
 * wallet's order, by their wallet names). The first chip is the default in forms; the order is changed with the arrows
 * on a chip (or Alt + arrow keys), an empty list means any asset.
 */
@Component({
  selector: 'ws-asset-picker',
  imports: [Chip, Icon, RouterLink],
  providers: [{ provide: FOLDER_KIND, useValue: 'Assets' }, FoldersStore],
  template: `
    <div class="tag-input">
      @for (asset of value(); track asset.id; let i = $index) {
        <span
          class="tag"
          tabindex="0"
          (keydown.alt.arrowleft)="move(i, -1, $event)"
          (keydown.alt.arrowright)="move(i, 1, $event)"
        >
          <b class="mono">{{ i + 1 }}</b>{{ asset.ticker }}
          @if (asset.name) {
            · {{ asset.name }}
          }
          @if (i > 0) {
            <button
              type="button"
              class="tag-remove"
              [attr.aria-label]="earlier(asset)"
              (click)="move(i, -1)"
            >
              ‹
            </button>
          }
          @if (i < value().length - 1) {
            <button
              type="button"
              class="tag-remove"
              [attr.aria-label]="later(asset)"
              (click)="move(i, 1)"
            >
              ›
            </button>
          }
          <button
            type="button"
            class="tag-remove"
            [attr.aria-label]="removeLabel(asset)"
            (click)="removeAt(i)"
          >
            ×
          </button>
        </span>
      }
      <input
        [attr.id]="inputId()"
        [value]="draft()"
        [disabled]="disabled()"
        [attr.aria-label]="label()"
        [attr.placeholder]="value().length === 0 ? anyPlaceholder : null"
        [attr.aria-expanded]="menuOpen()"
        autocomplete="off"
        (input)="search($any($event.target).value)"
        (focus)="focused.set(true)"
        (blur)="focused.set(false)"
        (keydown.enter)="pickFirst($event)"
        (keydown.escape)="closeMenu($event)"
      />
    </div>
    @if (menuOpen()) {
      <div
        class="menu"
        role="listbox"
        [attr.aria-label]="resultsLabel"
        (mousedown)="$event.preventDefault()"
      >
        @for (group of groups(); track group.key) {
          @if (group.label; as folder) {
            <div class="menu-label">{{ folder }}</div>
          } @else {
            <div class="menu-label" i18n="@@account.topLevel">Top level</div>
          }
          @for (w of group.items; track w.asset.id) {
            <button
              type="button"
              class="menu-item"
              role="option"
              [attr.aria-selected]="false"
              (click)="pick(w)"
            >
              <ws-chip asset size="sm" [tone]="chip(w).tone">{{ w.asset.ticker }}</ws-chip>{{
                shownName(w)
              }}
            </button>
          }
        }
        @if (groups().length === 0) {
          <div class="menu-label" i18n="@@picker.none">No matching assets in the wallet</div>
        }
        <div class="menu-sep" role="separator"></div>
        <a class="menu-item" routerLink="/assets">
          <ws-icon name="assets" [size]="16" />
          <span i18n="@@picker.walletAssets">Missing one? Wallet assets</span>
        </a>
      </div>
    }
  `,
})
export class AssetPicker implements FormValueControl<readonly PickedAsset[]> {
  readonly value = model<readonly PickedAsset[]>([]);
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly label = input.required<string>();
  readonly inputId = input<string>();

  private readonly store = inject(WalletAssetsStore);
  private readonly folders = inject(FoldersStore);
  private readonly session = inject(SessionStore);
  protected readonly draft = signal('');
  protected readonly focused = signal(false);
  protected readonly anyPlaceholder = $localize`:@@picker.any:Any — search to limit`;
  protected readonly resultsLabel = $localize`:@@picker.results:Matching assets`;
  protected readonly chip = (w: WalletAssetView) => assetChip(w.asset);
  protected readonly shownName = walletAssetName;

  /** The enabled assets not yet picked that match the search text, grouped by folder: folders in tree order, the top level last. */
  protected readonly groups = computed<readonly WalletAssetGroup[]>(() => {
    const text = this.draft().trim().toLowerCase();
    const chosen = new Set(this.value().map((a) => a.id));
    const free = this.store
      .active()
      .filter(
        (w) => w.asset.isActive && !chosen.has(w.asset.id) && (text === '' || matches(w, text)),
      );
    return groupWalletAssets(this.folders.tree(), free);
  });
  protected readonly menuOpen = computed(
    () => !this.disabled() && (this.focused() || this.draft() !== ''),
  );

  constructor() {
    effect(() => {
      const wallet = this.session.session()?.walletId ?? null;
      untracked(() => {
        this.folders.enter(wallet);
        this.store.enter(wallet);
      });
    });
  }

  protected earlier(asset: PickedAsset): string {
    return $localize`:@@picker.earlierOf:Move ${asset.ticker}:ticker: earlier`;
  }

  protected later(asset: PickedAsset): string {
    return $localize`:@@picker.laterOf:Move ${asset.ticker}:ticker: later`;
  }

  protected removeLabel(asset: PickedAsset): string {
    return $localize`:@@picker.removeOf:Remove ${asset.ticker}:ticker:`;
  }

  protected search(text: string): void {
    this.draft.set(text);
  }

  protected closeMenu(event: Event): void {
    if (!this.menuOpen()) return;
    event.stopPropagation();
    this.draft.set('');
    this.focused.set(false);
  }

  protected pick(w: WalletAssetView): void {
    if (this.value().some((a) => a.id === w.asset.id)) return;
    this.value.update((list) => [
      ...list,
      { id: w.asset.id, ticker: w.asset.ticker, name: walletAssetName(w) },
    ]);
    this.draft.set('');
  }

  protected pickFirst(event: Event): void {
    event.preventDefault();
    const first = this.groups()[0]?.items[0];
    if (first) this.pick(first);
  }

  protected removeAt(index: number): void {
    this.value.update((list) => list.filter((_, i) => i !== index));
  }

  protected move(index: number, step: -1 | 1, event?: Event): void {
    event?.preventDefault();
    const list = [...this.value()];
    const other = index + step;
    const a = list[index];
    const b = list[other];
    if (!a || !b) return;
    list[index] = b;
    list[other] = a;
    this.value.set(list);
  }
}
