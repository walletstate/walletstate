import {
  Component,
  DestroyRef,
  booleanAttribute,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';

import { Icon } from '../../ui/icon/icon';
import { Segmented, type SegmentOption } from '../../ui/segmented/segmented';
import { type AssetList, type ScopeFilter } from './asset-list';
import { assetTypes } from './asset-types';

const searchDelayMs = 250;

/** Search, scope, archived switch and type pills of an asset list; the page's own actions go at the end of the bar. */
@Component({
  selector: 'ws-asset-filters',
  imports: [Icon, Segmented],
  template: `
    <div class="toolbar">
      <div class="toolbar-filters">
        <div class="search-box">
          <ws-icon name="search" [size]="16" />
          <label class="visually-hidden" for="asset-search" i18n="@@assets.searchLabel">
            Search assets
          </label>
          <input
            class="input"
            id="asset-search"
            type="search"
            i18n-placeholder="@@assets.searchPlaceholder"
            placeholder="Ticker, name or identifier"
            [value]="draft()"
            (input)="search($event)"
          />
        </div>
        @if (scopes()) {
          <ws-segmented
            [options]="scopeOptions"
            [value]="list().filters().scope"
            (valueChange)="list().filter({ scope: $event })"
            [label]="scopeLabel"
          />
        }
        @if (archivedSwitch()) {
          <label class="row-check" for="asset-archived">
            <button
              id="asset-archived"
              type="button"
              role="switch"
              class="switch"
              [class.on]="list().filters().archived"
              [attr.aria-checked]="list().filters().archived"
              [attr.aria-label]="archivedLabel"
              (click)="list().filter({ archived: !list().filters().archived })"
            ></button>
            <span i18n="@@assets.showArchived">Show archived</span>
          </label>
        }
      </div>
      <div class="toolbar-actions"><ng-content /></div>
    </div>
    <div
      class="pill-group"
      role="group"
      i18n-aria-label="@@assets.typeGroup"
      aria-label="Asset type"
    >
      <button
        type="button"
        class="pill pill-filter"
        [attr.aria-pressed]="list().filters().types.length === 0"
        (click)="list().toggleType(null)"
        i18n="@@assets.allTypes"
      >
        All types
      </button>
      @for (t of types; track t.value) {
        <button
          type="button"
          class="pill pill-filter"
          [attr.aria-pressed]="list().filters().types.includes(t.value)"
          (click)="list().toggleType(t.value)"
        >
          {{ t.label }}
        </button>
      }
    </div>
  `,
  host: { class: 'page-stack' },
})
export class AssetFilters {
  readonly list = input.required<AssetList>();
  /** Offer «All / Global / Own»; the admin page lists global assets only. */
  readonly scopes = input(false, { transform: booleanAttribute });
  /** Offer «Show archived»; the catalogue dialog of the wallet lists active assets only. */
  readonly archivedSwitch = input(true, { transform: booleanAttribute });

  protected readonly types = assetTypes;
  protected readonly draft = signal('');
  protected readonly scopeLabel = $localize`:@@assets.scopeLabel:Which assets to show`;
  protected readonly archivedLabel = $localize`:@@assets.showArchived:Show archived`;
  protected readonly scopeOptions: readonly SegmentOption<ScopeFilter>[] = [
    { value: 'all', label: $localize`:@@assets.scopeAll:All` },
    { value: 'Global', label: $localize`:@@assets.scopeGlobal:Global` },
    { value: 'Wallet', label: $localize`:@@assets.scopeOwn:Own` },
  ];

  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
    // Reset filters and a restored list show their search text.
    effect(() => this.draft.set(this.list().filters().q));
  }

  protected search(event: Event): void {
    const text = (event.target as HTMLInputElement).value;
    this.draft.set(text);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.list().filter({ q: text }), searchDelayMs);
  }
}
