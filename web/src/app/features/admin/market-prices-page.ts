import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import type { AssetId, AssetView, PriceId, PriceView } from '../../api/generated';
import { assetChip, assetTypes } from '../../core/assets/asset-types';
import { dateOf, timeOf } from '../../core/entries/entry-time';
import { errorText } from '../../core/errors/error-text';
import { formatAmount } from '../../core/format/amount';
import type { CheckGroup } from '../../core/ledger-filter/check-nodes';
import { watchPhone, watchWidth } from '../../core/page/breakpoints';
import { startAfterChange } from '../../core/page/start-after-change';
import { type DeletePriceData, DeletePriceDialog } from '../../core/prices/delete-price-dialog';
import {
  type PriceChoice,
  PriceDialog,
  type PriceDialogData,
} from '../../core/prices/price-dialog';
import { type PriceAsset, priceTime } from '../../core/prices/price-line';
import { Wallets } from '../../core/wallet/wallets';
import { Button, IconButton } from '../../ui/button/button';
import { Chip } from '../../ui/chip/chip';
import { Dialogs, type DialogRef } from '../../ui/dialog/dialog';
import { EntityIcon } from '../../ui/entity-icon/entity-icon';
import { Icon } from '../../ui/icon/icon';
import { FiltersButton } from '../../ui/ledger-filter/filters-button';
import { Empty, ErrorState, SkeletonRows } from '../../ui/states/states';
import { ActiveFilters } from '../../ui/tag-filter/active-filters';
import { Toasts } from '../../ui/toast/toast';
import {
  type PriceFilter,
  isPriceFilterEmpty,
  parsePriceFilter,
  priceActiveFilters,
  priceFilterCount,
  priceFilterParams,
  withoutPriceValue,
  emptyPriceFilter,
} from './market-prices-filter';
import { MarketPricesFilter, MarketPricesSheets } from './market-prices-panel';
import { MarketPricesStore } from './market-prices-store';

interface Side {
  readonly id: AssetId;
  readonly ticker: string;
  readonly name: string;
  readonly icon: string | null;
  readonly chip: ReturnType<typeof assetChip> | null;
}

interface Row {
  readonly key: string;
  readonly id: PriceId;
  readonly price: PriceView;
  readonly date: string;
  readonly time: string;
  /** `20.11.2026 12:00`. */
  readonly when: string;
  readonly base: Side;
  readonly quote: Side;
  /** `1 $ = 41,6402 ₴`: the value written from the base. */
  readonly text: string;
  /** `41,6402 ₴`: the value in the quote asset. */
  readonly value: string;
  readonly actions: string;
}

const NoBreakSpace = '\u00a0';

/** The width of a page that has room for the filter column: the column, the gap and 880 px for tabular rows. */
const ColumnWidth = 1176;

const priceAsset = (a: AssetView): PriceAsset => ({
  id: a.id,
  type: a.type,
  ticker: a.ticker,
  symbol: a.symbol ?? null,
  scale: a.scale ?? null,
});

const choiceOf = (a: AssetView): PriceChoice => ({
  id: a.id,
  ticker: a.ticker,
  unit: a.symbol ?? a.ticker,
  name: a.name,
});

/** Administration → Market prices: the market prices of all global assets, newest first, with filters and the price dialogs. */
@Component({
  selector: 'ws-market-prices-page',
  imports: [
    ActiveFilters,
    Button,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    Chip,
    Empty,
    EntityIcon,
    ErrorState,
    FiltersButton,
    Icon,
    IconButton,
    MarketPricesFilter,
    RouterLink,
    SkeletonRows,
  ],
  providers: [MarketPricesStore],
  templateUrl: './market-prices-page.html',
})
export class MarketPricesPage {
  protected readonly store = inject(MarketPricesStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly dialogs = inject(Dialogs);
  private readonly sheets = inject(MarketPricesSheets);
  private readonly toasts = inject(Toasts);
  private readonly zone = inject(Wallets).zone;

  private readonly page = viewChild<ElementRef<HTMLElement>>('page');
  /** The filter column needs a page of 1176 px (272 px column, the gap and 880 px for tabular rows). */
  private readonly withColumn = watchWidth(() => this.page(), ColumnWidth);
  protected readonly phone = watchPhone();

  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  private readonly parsed = computed(() => parsePriceFilter(this.query()));
  /** The filter as written in the address. */
  protected readonly filter = computed(() => this.parsed().filter);
  protected readonly isOn = computed(() => !isPriceFilterEmpty(this.filter()));
  protected readonly count = computed(() => priceFilterCount(this.filter()));

  protected readonly status = computed(() => {
    const parts = [this.store.status(), this.store.assetsStatus()];
    return parts.includes('failed') ? 'failed' : parts.includes('loading') ? 'loading' : 'ready';
  });
  protected readonly failure = computed(() => this.store.failure() ?? this.store.assetsFailure());
  /** The panel as a column beside the list. */
  protected readonly column = computed(() => this.status() !== 'failed' && this.withColumn());

  /** The global assets by type, archived ones last: what the two pickers of the panel list. */
  protected readonly groups = computed<readonly CheckGroup[]>(() => {
    const assets = this.store.assets();
    return assetTypes.flatMap(({ value, label }) => {
      const nodes = assets
        .filter((a) => a.type === value)
        .sort((a, b) => Number(!a.isActive) - Number(!b.isActive))
        .map((a) => ({
          id: a.id as string,
          label: `${a.ticker} · ${a.name}`,
          ...(a.isActive ? {} : { retired: true }),
        }));
      return nodes.length ? [{ label, nodes }] : [];
    });
  });

  protected readonly chips = computed(() =>
    this.store.assetsStatus() === 'ready'
      ? priceActiveFilters(this.filter(), (id) => this.store.asset(id)?.ticker)
      : [],
  );

  protected readonly rows = computed<Row[]>(() => {
    const zone = this.zone();
    return this.store.items().map((price, i) => {
      const base = this.side(price.base);
      const quote = this.side(price.quote);
      const quoteAsset = this.store.asset(price.quote);
      const baseAsset = this.store.asset(price.base);
      const known = (a: AssetView | undefined, id: AssetId): PriceAsset =>
        a ? priceAsset(a) : { id, ticker: '…' };
      const quoteView = known(quoteAsset, price.quote);
      const baseView = known(baseAsset, price.base);
      // The value as stored, every digit: a rate is not rounded.
      const value = formatAmount(price.value, quoteView).full;
      const date = dateOf(price.at, zone);
      const when = priceTime(price.at, zone);
      const pair = `${base.ticker} → ${quote.ticker}`;
      return {
        key: price.id ?? `price-${i}`,
        id: price.id as PriceId,
        price,
        date,
        time: timeOf(price.at, zone),
        when,
        base,
        quote,
        text: `1${NoBreakSpace}${baseView.symbol ?? baseView.ticker} = ${value}`,
        value,
        actions: $localize`:@@adminPrices.actions:Actions for the price ${pair}:pair: of ${date}:date:`,
      };
    });
  });

  protected readonly isEmpty = computed(
    () => this.status() === 'ready' && this.rows().length === 0 && !this.isOn(),
  );
  protected readonly noResults = computed(
    () => this.status() === 'ready' && this.rows().length === 0 && this.isOn(),
  );

  private sheet: DialogRef<unknown> | null = null;

  constructor() {
    void this.store.loadAssets();
    effect(() => {
      if (this.parsed().invalid.length > 0) untracked(() => this.set(this.filter(), true));
    });
    effect(() => {
      const filter = this.filter();
      this.zone();
      untracked(() => void this.store.open(filter, false));
    });
    effect(() => {
      if (this.column()) untracked(() => this.closeSheet());
    });
    startAfterChange(() => this.page(), this.column, this.filter);
  }

  /** Writes the whole filter into the address; what it does not set is removed from it. */
  protected set(filter: PriceFilter, replace = false): void {
    void this.router.navigate([], {
      replaceUrl: replace,
      queryParams: priceFilterParams(filter),
      queryParamsHandling: 'merge',
    });
  }

  protected removeChip(id: string): void {
    this.set(withoutPriceValue(this.filter(), id));
  }

  protected resetFilters(): void {
    this.set(emptyPriceFilter);
  }

  protected openSheet(): void {
    this.closeSheet();
    const ref = this.sheets.open({
      filter: this.filter,
      groups: this.groups,
      change: (filter) => this.set(filter),
    });
    this.sheet = ref;
    ref.closed.subscribe(() => {
      if (this.sheet === ref) this.sheet = null;
    });
  }

  private closeSheet(): void {
    this.sheet?.close();
    this.sheet = null;
  }

  protected reload(): void {
    if (this.store.assetsStatus() === 'failed') void this.store.loadAssets();
    void this.store.open(this.filter(), true);
  }

  protected async more(): Promise<void> {
    const failure = await this.store.more();
    if (failure) this.toasts.show('err', errorText(failure).message);
  }

  /** «Додати ціну»: the dialog first asks which asset is priced. */
  protected add(): void {
    const choices = this.store
      .assets()
      .filter((a) => a.isActive)
      .map(choiceOf);
    this.dialogs.open<PriceView, PriceDialogData>(PriceDialog, {
      store: this.store,
      choices,
      market: true,
    });
  }

  /** «Змінити»: the dialog of the global asset page, seen from the price's base. */
  protected edit(row: Row): void {
    const own = this.store.asset(row.price.base);
    if (!own) return;
    const other = row.price.quote;
    const choices = this.store
      .assets()
      .filter((a) => a.id !== own.id && (a.isActive || a.id === other))
      .map(choiceOf);
    this.dialogs.open<PriceView, PriceDialogData>(PriceDialog, {
      store: this.store,
      asset: priceAsset(own),
      choices,
      price: row.price,
      market: true,
    });
  }

  protected confirmDelete(row: Row): void {
    const data: DeletePriceData = { text: row.text, at: row.when };
    this.dialogs.open<boolean, DeletePriceData>(DeletePriceDialog, data).closed.subscribe((yes) => {
      if (yes) void this.remove(row.id);
    });
  }

  private async remove(id: PriceId): Promise<void> {
    const r = await this.store.remove(id);
    if (r.ok) this.toasts.show('ok', $localize`:@@price.deleted:Price deleted`);
    else this.toasts.show('err', errorText(r.failure).message);
  }

  private side(id: AssetId): Side {
    const a = this.store.asset(id);
    return a
      ? { id, ticker: a.ticker, name: a.name, icon: a.icon ?? null, chip: assetChip(a) }
      : { id, ticker: '…', name: '…', icon: null, chip: null };
  }
}
