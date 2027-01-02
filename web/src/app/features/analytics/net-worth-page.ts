import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { AnalyticsApi, type AssetId, type SeriesStep } from '../../api/generated';
import { type OwnPriced, ownPricedItems } from '../../core/analytics/own-priced';
import { stepsFor } from '../../core/analytics/series-points';
import { type UnpricedItem, pointUnpriced } from '../../core/analytics/unpriced';
import { spanText } from '../../core/analytics/span-text';
import {
  type CurrencyChoice,
  currencyDefault,
  currencyOf,
} from '../../core/analytics/view-address';
import { EntriesStore } from '../../core/entries/entries-store';
import { EntryLookups } from '../../core/entries/entry-lookups';
import { dayKey } from '../../core/entries/entry-time';
import { errorText } from '../../core/errors/error-text';
import { ledgerFilterQuery } from '../../core/ledger-filter/ledger-filter';
import { LedgerFilterRoute } from '../../core/ledger-filter/ledger-filter-route';
import { LedgerLookups } from '../../core/ledger-filter/ledger-lookups';
import { Wallets } from '../../core/wallet/wallets';
import { WalletAssetsStore } from '../../core/wallet-assets/wallet-assets-store';
import { Amount } from '../../ui/amount/amount';
import { Button } from '../../ui/button/button';
import { shortDate } from '../../ui/chart/chart-text';
import { ChartUnpriced } from '../../ui/chart/chart-unpriced';
import { LineChart, type LinePoint } from '../../ui/chart/line-chart';
import { lineSummary } from '../../ui/chart/line-summary';
import { OwnPricedNote } from '../../ui/chart/own-priced-note';
import { FiltersButton } from '../../ui/ledger-filter/filters-button';
import { LedgerFilterPanel } from '../../ui/ledger-filter/ledger-filter';
import {
  LedgerDefaultPeriod,
  LedgerScope,
  LedgerScreen,
} from '../../ui/ledger-filter/ledger-screen';
import { ErrorState, SkeletonRows } from '../../ui/states/states';
import { ActiveFilters } from '../../ui/tag-filter/active-filters';
import { AnalyticsTabs } from './analytics-tabs';
import { CurrencySelect, PricesSelect, StepSelect } from './chart-controls';
import { SeriesLoader } from './series-loader';
import { ViewRoute } from './view-route';
import { AnalyticsScreen } from './analytics-screen';

type NetQuery = Parameters<AnalyticsApi['getNetWorth']>[0];

/** «Чиста вартість»: the net worth of the chosen accounts over time, in one currency, by all or market prices. */
@Component({
  selector: 'ws-net-worth-page',
  imports: [
    ActiveFilters,
    Amount,
    AnalyticsTabs,
    Button,
    ChartUnpriced,
    CurrencySelect,
    ErrorState,
    FiltersButton,
    LedgerFilterPanel,
    LineChart,
    OwnPricedNote,
    PricesSelect,
    SkeletonRows,
    StepSelect,
  ],
  providers: [
    LedgerFilterRoute,
    LedgerScreen,
    AnalyticsScreen,
    ViewRoute,
    { provide: LedgerDefaultPeriod, useValue: 'this-year' },
    { provide: LedgerScope, useValue: ['period', 'accounts'] },
  ],
  templateUrl: './net-worth-page.html',
})
export class NetWorthPage {
  private readonly lookups = inject(EntryLookups);
  private readonly walletAssets = inject(WalletAssetsStore);
  private readonly ledgerLookups = inject(LedgerLookups);
  private readonly entries = inject(EntriesStore);
  private readonly wallets = inject(Wallets);
  private readonly api = inject(AnalyticsApi);
  private readonly viewRoute = inject(ViewRoute);
  protected readonly screen = inject(LedgerScreen);
  private readonly shared = inject(AnalyticsScreen);

  private readonly page = viewChild<ElementRef<HTMLElement>>('page');
  protected readonly column = this.shared.filterColumn(() => this.page());

  protected readonly choice = this.viewRoute.currency;
  protected readonly stepChoice = this.viewRoute.step;
  protected readonly reporting = this.shared.reporting;
  protected readonly market = this.viewRoute.market;
  /** One line needs one currency: «Кожна окремо» of the other tab reads as the reporting currency here. */
  protected readonly currency = computed(() =>
    currencyOf(this.choice().kind === 'own' ? currencyDefault : this.choice(), this.reporting()),
  );
  protected readonly currencies = this.shared.currencies;

  protected readonly lookupStatus = this.shared.status;
  protected readonly lookupFailure = this.shared.failure;
  protected readonly chips = this.shared.chips;

  /** Accounts or folders were chosen and the wallet has none of them any more. */
  protected readonly gone = computed(() => {
    if (this.lookupStatus() !== 'ready') return false;
    const { accounts, folders } = this.screen.scoped();
    if (accounts.length + folders.length === 0) return false;
    const names = this.ledgerLookups.names();
    const index = this.lookups.index();
    return (
      !accounts.some((id) => index.has(id as never)) &&
      !folders.some((id) => names.folder(id)?.kind === 'Accounts')
    );
  });

  private readonly loader = new SeriesLoader((query: NetQuery) => this.api.getNetWorth(query));
  protected readonly loaderStatus = this.loader.status;
  protected readonly series = this.loader.data;
  private readonly query = computed<NetQuery | null>(() => {
    const currency = this.currency();
    if (!currency || this.gone() || !this.shared.showFilters()) return null;
    const step = this.stepChoice();
    return {
      ...ledgerFilterQuery(this.screen.scoped()),
      ...(step ? { step } : {}),
      in: currency,
      ...(this.market() ? { prices: 'market' } : {}),
    };
  });
  protected readonly failure = computed(() => {
    const failure = this.loader.failure();
    return failure ? errorText(failure) : null;
  });

  protected readonly points = computed<readonly LinePoint[]>(() => this.series()?.points ?? []);
  protected readonly step = computed<SeriesStep>(() => this.series()?.step ?? 'month');
  protected readonly asset = computed(() =>
    this.lookups.assetOf(this.series()?.asset ?? ('' as AssetId)),
  );
  protected readonly stepsOffered = computed(() => stepsFor(this.series()?.period ?? null));
  protected readonly periodText = computed(() => {
    const period = this.series()?.period;
    return period ? spanText(period) : '';
  });

  protected readonly marked = signal<number | null>(null);

  protected readonly showTable = signal(false);

  /** The chosen period starts after today. */
  private readonly notStarted = computed(() => {
    const { from, period } = this.screen.scoped();
    return period === null && from !== null && from > dayKey(Date.now(), this.wallets.zone());
  });

  protected readonly state = computed<
    'currency' | 'gone' | 'loading' | 'failed' | 'notStarted' | 'empty' | 'ready'
  >(() => {
    if (this.gone()) return 'gone';
    if (this.currency() === null) return 'currency';
    switch (this.loaderStatus()) {
      case 'failed':
        return 'failed';
      case 'ready':
        if (this.points().length > 0) return 'ready';
        return this.notStarted() ? 'notStarted' : 'empty';
      default:
        return 'loading';
    }
  });

  /** The last value, and its change since the opening one as an amount and in whole percent. */
  protected readonly summary = computed(() => lineSummary(this.series()));

  /** The point the lines under the chart are of: the marked one, the last one at first. */
  private readonly markedPoint = computed(() => {
    const points = this.series()?.points ?? [];
    return points[this.marked() ?? points.length - 1];
  });
  private readonly markedDate = computed(() => {
    const point = this.markedPoint();
    return point ? shortDate(point.to) : '';
  });

  protected readonly ownPriced = computed<readonly OwnPriced[]>(() =>
    ownPricedItems(this.markedPoint()?.ownPriced ?? [], (id) => {
      const known = this.walletAssets.of(id);
      return known ? (known.displayName ?? known.asset.name) : id;
    }),
  );
  protected readonly ownPricedLabel = computed(() => {
    const date = this.markedDate();
    return $localize`:@@analytics.ownPricedOn:By own prices on ${date}:date::`;
  });
  protected readonly marketQualifier = $localize`:@@analytics.byMarket:at market prices`;

  /** What has no price at the marked point, the last one at first. */
  protected readonly unpriced = computed<readonly UnpricedItem[]>(() =>
    pointUnpriced(this.markedPoint(), (id) => this.lookups.assetOf(id)),
  );
  protected readonly unpricedLabel = computed(() => {
    const date = this.markedDate();
    return $localize`:@@analytics.unpricedOn:Not counted on ${date}:date::`;
  });

  constructor() {
    effect(() => {
      const wallet = this.shared.wallet();
      const query = this.query();
      this.entries.written();
      untracked(() => {
        this.loader.enter(wallet, query);
        this.marked.set(null);
      });
    });
  }

  protected pickCurrency(choice: CurrencyChoice): void {
    this.viewRoute.setCurrency(choice);
  }

  protected pickPrices(market: boolean): void {
    this.viewRoute.setMarket(market);
  }

  protected pickStep(step: SeriesStep | null): void {
    this.viewRoute.setStep(step);
  }

  /** The chosen accounts and folders are dropped from the filter; every account counts again. */
  protected showAllAccounts(): void {
    this.screen.set({ ...this.screen.panel(), accounts: [], folders: [] });
  }

  protected retry(): void {
    void this.loader.retry();
  }

  protected reload(): void {
    this.shared.reload();
  }
}
