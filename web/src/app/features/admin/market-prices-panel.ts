import {
  Component,
  Injectable,
  type Signal,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';

import type { CheckGroup } from '../../core/ledger-filter/check-nodes';
import { PhoneWidth } from '../../core/page/breakpoints';
import { Button, IconButton } from '../../ui/button/button';
import { DIALOG_DATA, DialogRef, Dialogs } from '../../ui/dialog/dialog';
import { Input } from '../../ui/field/field';
import { OwnScroll } from '../../ui/own-scroll/own-scroll';
import { Icon } from '../../ui/icon/icon';
import { CheckTree } from '../../ui/ledger-filter/check-tree';
import { FilterSection } from '../../ui/ledger-filter/filter-section';
import { SideSheetWidth } from '../../ui/ledger-filter/filter-sheet';
import { MaxIds } from '../../core/ledger-filter/ledger-filter';
import {
  type PriceFilter,
  emptyPriceFilter,
  isPriceFilterEmpty,
  priceFilterCount,
} from './market-prices-filter';

/** The global assets as the two trees of the panel show them: grouped by type, archived ones last and marked. */
export type PriceAssetGroups = readonly CheckGroup[];

let nextId = 0;

/**
 * The filter panel of the market prices: «Дата» (two date fields), «З активів» and «В активи» (searchable check lists
 * of the global assets). Every change is reported at once as a whole new filter; the page writes it into its address.
 * A page places it as a column or in a sheet.
 */
@Component({
  selector: 'ws-market-prices-filter',
  imports: [Button, CheckTree, FilterSection, Input, OwnScroll],
  template: `
    <aside
      wsOwnScroll
      class="filter-panel"
      i18n-aria-label="@@ledgerFilter.title"
      aria-label="Filters"
    >
      @if (head()) {
        <div class="filter-panel-head">
          <h2 i18n="@@ledgerFilter.title">Filters</h2>
          @if (count() > 0) {
            <button
              type="button"
              wsButton="ghost"
              size="sm"
              i18n="@@ledgerFilter.reset"
              (click)="reset()"
            >
              Reset
            </button>
          }
        </div>
      }
      <ws-filter-section
        i18n-heading="@@adminPrices.section.date"
        heading="Date"
        startOpen
        [count]="dateCount()"
      >
        <div class="period-dates">
          <div class="field">
            <label class="form-note" [for]="fromId" i18n="@@adminPrices.dateFrom">Date from</label>
            <input
              [id]="fromId"
              wsInput
              type="date"
              [wsInvalid]="outOfOrder()"
              [value]="filter().from ?? ''"
              (change)="setFrom($any($event.target).value)"
            />
          </div>
          <div class="field">
            <label class="form-note" [for]="toId" i18n="@@adminPrices.dateTo">Date to</label>
            <input
              [id]="toId"
              wsInput
              type="date"
              [wsInvalid]="outOfOrder()"
              [value]="filter().to ?? ''"
              (change)="setTo($any($event.target).value)"
            />
          </div>
        </div>
        @if (outOfOrder()) {
          <span class="field-error" role="alert" i18n="@@ledgerFilter.period.order"
            >The start is after the end</span
          >
        }
      </ws-filter-section>
      <ws-filter-section
        i18n-heading="@@adminPrices.section.bases"
        heading="From assets"
        startOpen
        [count]="filter().bases.length"
      >
        <ws-check-tree
          i18n-label="@@adminPrices.section.bases"
          label="From assets"
          i18n-searchLabel="@@ledgerFilter.search.asset"
          searchLabel="Search for an asset"
          [groups]="groups()"
          [checkedItems]="filter().bases"
          [itemsFull]="filter().bases.length >= maxIds"
          (changed)="setBases($event.items)"
        />
      </ws-filter-section>
      <ws-filter-section
        i18n-heading="@@adminPrices.section.quotes"
        heading="To assets"
        [startOpen]="filter().quotes.length > 0"
        [count]="filter().quotes.length"
      >
        <ws-check-tree
          i18n-label="@@adminPrices.section.quotes"
          label="To assets"
          i18n-searchLabel="@@ledgerFilter.search.asset"
          searchLabel="Search for an asset"
          [groups]="groups()"
          [checkedItems]="filter().quotes"
          [itemsFull]="filter().quotes.length >= maxIds"
          (changed)="setQuotes($event.items)"
        />
      </ws-filter-section>
    </aside>
  `,
  host: { style: 'display: contents' },
})
export class MarketPricesFilter {
  readonly filter = input.required<PriceFilter>();
  readonly groups = input.required<PriceAssetGroups>();
  /** The panel's own heading with «Скинути»; a sheet has its own. */
  readonly head = input(true);
  readonly filterChange = output<PriceFilter>();

  private readonly uid = nextId++;
  protected readonly fromId = `price-from-${this.uid}`;
  protected readonly toId = `price-to-${this.uid}`;
  protected readonly maxIds = MaxIds;
  protected readonly outOfOrder = signal(false);
  protected readonly count = computed(() => priceFilterCount(this.filter()));
  protected readonly dateCount = computed(() => (this.filter().from || this.filter().to ? 1 : 0));

  protected reset(): void {
    this.outOfOrder.set(false);
    this.filterChange.emit(emptyPriceFilter);
  }

  protected setFrom(value: string): void {
    this.range(value || null, this.filter().to);
  }

  protected setTo(value: string): void {
    this.range(this.filter().from, value || null);
  }

  protected setBases(bases: readonly string[]): void {
    this.filterChange.emit({ ...this.filter(), bases });
  }

  protected setQuotes(quotes: readonly string[]): void {
    this.filterChange.emit({ ...this.filter(), quotes });
  }

  /** A range whose start is after its end is not reported; the field says so. */
  private range(from: string | null, to: string | null): void {
    const wrong = from !== null && to !== null && from > to;
    this.outOfOrder.set(wrong);
    if (!wrong) this.filterChange.emit({ ...this.filter(), from, to });
  }
}

export interface MarketPricesSheetData {
  readonly filter: Signal<PriceFilter>;
  readonly groups: Signal<PriceAssetGroups>;
  /** Whether it is a bottom sheet (the phone) or a side sheet. */
  readonly bottom: boolean;
  /** Every change applies at once: the page writes it into its address. */
  readonly change: (filter: PriceFilter) => void;
}

/** The panel in a sheet, as the ledger filter's: «Показати ціни» closes it, «Скинути» clears the filters. */
@Component({
  selector: 'ws-market-prices-sheet',
  imports: [Button, Icon, IconButton, MarketPricesFilter],
  template: `
    @if (data.bottom) {
      <span class="sheet-grab" aria-hidden="true"></span>
    }
    <div class="filter-panel-head">
      <h2 i18n="@@ledgerFilter.title">Filters</h2>
      <span class="topbar-spacer"></span>
      @if (!empty()) {
        <button
          type="button"
          wsButton="ghost"
          size="sm"
          i18n="@@ledgerFilter.reset"
          (click)="data.change(none)"
        >
          Reset
        </button>
      }
      @if (!data.bottom) {
        <button
          type="button"
          wsIconButton
          i18n-label="@@ledgerFilter.close"
          label="Close"
          (click)="ref.close()"
        >
          <ws-icon name="x" />
        </button>
      }
    </div>
    <div class="filter-sheet-scroll">
      <ws-market-prices-filter
        [head]="false"
        [filter]="data.filter()"
        [groups]="data.groups()"
        (filterChange)="data.change($event)"
      />
    </div>
    <div class="filter-sheet-foot">
      <button
        type="button"
        wsButton="primary"
        [size]="data.bottom ? 'lg' : 'md'"
        i18n="@@adminPrices.showPrices"
        (click)="ref.close()"
      >
        Show prices
      </button>
    </div>
  `,
  host: {
    class: 'filter-sheet',
    '[class.filter-sheet-bottom]': 'data.bottom',
    '[class.filter-sheet-side]': '!data.bottom',
  },
})
export class MarketPricesSheet {
  protected readonly ref = inject<DialogRef<unknown>>(DialogRef);
  protected readonly data = inject<MarketPricesSheetData>(DIALOG_DATA);
  protected readonly none = emptyPriceFilter;
  protected readonly empty = computed(() => isPriceFilterEmpty(this.data.filter()));
}

/** Opens the filter sheet of the page: bottom on the phone, side otherwise. */
@Injectable({ providedIn: 'root' })
export class MarketPricesSheets {
  private readonly dialogs = inject(Dialogs);

  open(data: Omit<MarketPricesSheetData, 'bottom'>): DialogRef<unknown> {
    const bottom = typeof matchMedia === 'function' && matchMedia(PhoneWidth).matches;
    const label = $localize`:@@ledgerFilter.title:Filters`;
    return this.dialogs.open<unknown, MarketPricesSheetData>(
      MarketPricesSheet,
      { ...data, bottom },
      bottom
        ? { sheet: true, label, autoFocus: 'dialog' }
        : { side: SideSheetWidth, label, autoFocus: 'dialog' },
    );
  }
}
