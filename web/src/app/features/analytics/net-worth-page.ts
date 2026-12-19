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
import { dayBefore, stepsFor } from '../../core/analytics/series-points';
import { spanText } from '../../core/analytics/span-text';
import { percentText } from '../../core/analytics/totals-view';
import {
  type CurrencyChoice,
  currencyDefault,
  currencyOf,
} from '../../core/analytics/view-address';
import { SessionStore } from '../../core/auth/session';
import { addAmounts, negateAmount, percentChange } from '../../core/entries/decimal';
import { EntriesStore } from '../../core/entries/entries-store';
import { EntryLookups } from '../../core/entries/entry-lookups';
import { dayKey } from '../../core/entries/entry-time';
import { errorText } from '../../core/errors/error-text';
import { ledgerFilterQuery } from '../../core/ledger-filter/ledger-filter';
import { LedgerFilterRoute } from '../../core/ledger-filter/ledger-filter-route';
import { LedgerLookups } from '../../core/ledger-filter/ledger-lookups';
import { watchWidth } from '../../core/page/breakpoints';
import { Wallets } from '../../core/wallet/wallets';
import { WalletAssetsStore } from '../../core/wallet-assets/wallet-assets-store';
import { Amount } from '../../ui/amount/amount';
import { Button } from '../../ui/button/button';
import { shortDate } from '../../ui/chart/chart-text';
import { LineChart, type LinePoint } from '../../ui/chart/line-chart';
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
import {
  ChartUnpriced,
  CurrencySelect,
  currencyOptions,
  StepSelect,
  type UnpricedItem,
} from './chart-controls';
import { SeriesLoader } from './series-loader';
import { ViewRoute } from './view-route';

type NetQuery = Parameters<AnalyticsApi['getNetWorth']>[0];

/** «Чиста вартість»: the net worth of the chosen accounts over time, in one currency. */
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
    SkeletonRows,
    StepSelect,
  ],
  providers: [
    LedgerFilterRoute,
    LedgerScreen,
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
  private readonly session = inject(SessionStore);
  private readonly wallets = inject(Wallets);
  private readonly api = inject(AnalyticsApi);
  private readonly viewRoute = inject(ViewRoute);
  protected readonly screen = inject(LedgerScreen);

  private readonly page = viewChild<ElementRef<HTMLElement>>('page');
  /** The filter column needs a page of 1176 px, as in «Доходи й витрати». */
  protected readonly withColumn = watchWidth(() => this.page(), 1176);

  protected readonly choice = this.viewRoute.currency;
  protected readonly stepChoice = this.viewRoute.step;
  protected readonly reporting = this.wallets.displayAsset;
  /** One line needs one currency: «Кожна окремо» of the other tab reads as the reporting currency here. */
  protected readonly currency = computed(() =>
    currencyOf(this.choice().kind === 'own' ? currencyDefault : this.choice(), this.reporting()),
  );
  protected readonly currencies = computed(() =>
    currencyOptions(this.walletAssets.active(), this.reporting()),
  );
  protected readonly reportingTicker = computed(() => {
    const id = this.reporting();
    return id ? this.lookups.assetOf(id).ticker : '';
  });

  protected readonly lookupStatus = computed(() => {
    const parts = [this.lookups.status(), this.walletAssets.status(), this.ledgerLookups.status()];
    if (parts.includes('failed')) return 'failed';
    if (parts.includes('loading')) return 'loading';
    return 'ready';
  });
  protected readonly lookupFailure = computed(
    () => this.lookups.failure() ?? this.walletAssets.failure() ?? this.ledgerLookups.failure(),
  );
  protected readonly showFilters = computed(() => this.lookupStatus() === 'ready');
  protected readonly column = computed(() => this.showFilters() && this.withColumn());
  protected readonly chips = computed(() => (this.showFilters() ? this.screen.chips() : []));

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
    if (!currency || this.gone() || !this.showFilters()) return null;
    const step = this.stepChoice();
    return { ...ledgerFilterQuery(this.screen.scoped()), ...(step ? { step } : {}), in: currency };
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
  protected readonly summary = computed(() => {
    const last = this.points().at(-1);
    const series = this.series();
    if (!last || !series) return null;
    const opening = series.opening?.total ?? null;
    const from = series.period?.from;
    if (opening === null || !from) return { total: last.total, change: null };
    const change = addAmounts(last.total, negateAmount(opening));
    return {
      total: last.total,
      change: {
        amount: change,
        percent: percentText(percentChange(last.total, opening)),
        since: shortDate(dayBefore(from)),
      },
    };
  });

  /** What has no price at the marked point, the last one at first. */
  protected readonly unpriced = computed<readonly UnpricedItem[]>(() => {
    const points = this.series()?.points ?? [];
    const point = points[this.marked() ?? points.length - 1];
    return (point?.unconverted ?? []).map((u) => ({
      id: u.asset,
      unit: this.lookups.assetOf(u.asset),
      amount: u.amount,
      note: null,
    }));
  });
  protected readonly unpricedLabel = computed(() => {
    const points = this.series()?.points ?? [];
    const point = points[this.marked() ?? points.length - 1];
    const date = point ? shortDate(point.to) : '';
    return $localize`:@@analytics.unpricedOn:Not counted on ${date}:date::`;
  });

  constructor() {
    effect(() => {
      const wallet = this.session.session()?.walletId ?? null;
      const query = this.query();
      this.entries.written();
      untracked(() => {
        this.loader.enter(wallet, query);
        this.marked.set(null);
      });
    });
    effect(() => {
      const choice = this.choice();
      if (
        choice.kind === 'asset' &&
        this.walletAssets.status() === 'ready' &&
        !this.currencies().some((c) => c.id === choice.asset)
      )
        untracked(() => this.viewRoute.dropCurrency());
    });
    effect(() => {
      const wallet = this.session.session()?.walletId ?? null;
      untracked(() => {
        this.lookups.enter(wallet);
        this.walletAssets.enter(wallet);
        this.ledgerLookups.enter(wallet);
      });
    });
    effect(() => {
      if (this.column()) this.screen.closeSheet();
    });
  }

  protected pickCurrency(choice: CurrencyChoice): void {
    this.viewRoute.setCurrency(choice);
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
    void this.lookups.load();
    void this.walletAssets.load();
    void this.ledgerLookups.reload();
  }
}
