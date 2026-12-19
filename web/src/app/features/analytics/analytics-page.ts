import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';

import {
  AnalyticsApi,
  type AccountId,
  type AssetId,
  type FolderKind,
  type SeriesStep,
} from '../../api/generated';
import { SessionStore } from '../../core/auth/session';
import { EntriesStore } from '../../core/entries/entries-store';
import { EntryLookups } from '../../core/entries/entry-lookups';
import { signOf, sumAmounts } from '../../core/entries/decimal';
import { type AmountAsset, formatAmount } from '../../core/format/amount';
import { itemIds } from '../../core/ledger-filter/check-nodes';
import {
  type LedgerQuery,
  isIsoDate,
  ledgerFilterQuery,
} from '../../core/ledger-filter/ledger-filter';
import { LedgerFilterRoute } from '../../core/ledger-filter/ledger-filter-route';
import { LedgerLookups } from '../../core/ledger-filter/ledger-lookups';
import { watchWidth } from '../../core/page/breakpoints';
import { Wallets } from '../../core/wallet/wallets';
import { WalletAssetsStore } from '../../core/wallet-assets/wallet-assets-store';
import { Amount } from '../../ui/amount/amount';
import { BarChart, type BarPoint } from '../../ui/chart/bar-chart';
import { Button } from '../../ui/button/button';
import { EntityIcon } from '../../ui/entity-icon/entity-icon';
import { Input, Select } from '../../ui/field/field';
import { Icon } from '../../ui/icon/icon';
import type { IconName } from '../../ui/icon/icons';
import { FiltersButton } from '../../ui/ledger-filter/filters-button';
import { LedgerFilterPanel } from '../../ui/ledger-filter/ledger-filter';
import { LedgerDefaultPeriod, LedgerScreen } from '../../ui/ledger-filter/ledger-screen';
import { Pill } from '../../ui/pill/pill';
import { Empty, ErrorState, SkeletonRows } from '../../ui/states/states';
import { ActiveFilters } from '../../ui/tag-filter/active-filters';
import { AnalyticsStore, type TotalsQuery } from './analytics-store';
import { type Compare, compareQuery } from '../../core/analytics/compare';
import { CompareRoute } from './compare-route';
import { AnalyticsTabs } from './analytics-tabs';
import {
  ChartUnpriced,
  CurrencySelect,
  type CurrencyOption,
  StepSelect,
  type UnpricedItem,
} from './chart-controls';
import { SeriesLoader } from './series-loader';
import { ViewRoute } from './view-route';
import { stepsFor } from '../../core/analytics/series-points';
import { type CurrencyChoice, currencyOf } from '../../core/analytics/view-address';
import { errorText } from '../../core/errors/error-text';
import { spanText, oneYear } from '../../core/analytics/span-text';
import { sumQuery } from '../../core/analytics/sum-links';
import {
  type Cell,
  type SummaryFigure,
  type TreeRow,
  percentText,
  totalsView,
} from '../../core/analytics/totals-view';

type CompareMode = 'previous' | 'dates' | 'none';

type FlowQuery = Parameters<AnalyticsApi['getIncomeExpenses']>[0];

const sideNote = (side: 'income' | 'expenses'): string =>
  side === 'income'
    ? $localize`:@@analytics.unpriced.income:(income)`
    : $localize`:@@analytics.unpriced.expenses:(expenses)`;

/** A sum of a row as the page shows it: the figures and where each leads. */
export interface ShownCell extends Cell {
  readonly unit: AmountAsset;
  readonly zero: boolean;
  readonly wasZero: boolean;
  readonly change: string;
  /** The entries behind the sum; null for folders, totals and zero sums. */
  readonly link: LedgerQuery | null;
  readonly linkName: string;
  readonly wasLink: LedgerQuery | null;
  readonly wasLinkName: string;
  /** A sum in an asset other than the chosen currency: it has no price and is not in the sums of that currency. */
  readonly unpriced: boolean;
}

export interface ShownRow extends Omit<TreeRow, 'cells'> {
  readonly cells: readonly ShownCell[];
}

interface ShownSide {
  readonly title: string;
  readonly icon: IconName;
  readonly rows: readonly ShownRow[];
  readonly total: readonly ShownCell[];
}

interface ShownFigure {
  readonly amount: string;
  readonly was: string | null;
  readonly positive: boolean;
  readonly negative: boolean;
}

interface ShownSummary {
  readonly asset: AssetId;
  readonly ticker: string;
  readonly unit: AmountAsset;
  readonly income: ShownFigure;
  readonly expenses: ShownFigure;
  readonly result: ShownFigure;
}

/** «Аналітика»: the sums of income and expenses by category over a period, next to a comparison period. */
@Component({
  selector: 'ws-analytics-page',
  imports: [
    ActiveFilters,
    Amount,
    AnalyticsTabs,
    BarChart,
    Button,
    ChartUnpriced,
    CurrencySelect,
    Empty,
    EntityIcon,
    ErrorState,
    FiltersButton,
    Icon,
    Input,
    LedgerFilterPanel,
    NgTemplateOutlet,
    Pill,
    RouterLink,
    Select,
    SkeletonRows,
    StepSelect,
  ],
  providers: [
    LedgerFilterRoute,
    LedgerScreen,
    CompareRoute,
    ViewRoute,
    { provide: LedgerDefaultPeriod, useValue: 'this-month' },
  ],
  templateUrl: './analytics-page.html',
})
export class AnalyticsPage {
  private readonly store = inject(AnalyticsStore);
  private readonly lookups = inject(EntryLookups);
  private readonly walletAssets = inject(WalletAssetsStore);
  private readonly ledgerLookups = inject(LedgerLookups);
  private readonly entries = inject(EntriesStore);
  private readonly session = inject(SessionStore);
  private readonly compareRoute = inject(CompareRoute);
  private readonly viewRoute = inject(ViewRoute);
  private readonly wallets = inject(Wallets);
  private readonly api = inject(AnalyticsApi);
  protected readonly screen = inject(LedgerScreen);
  /** The filter the page works with: the address with «Цей місяць» where it holds no period. */
  protected readonly filter = this.screen.shown;

  private readonly page = viewChild<ElementRef<HTMLElement>>('page');
  /** The filter column needs a page of 1176 px (272 px column, the gap and 880 px for tabular rows). */
  protected readonly withColumn = watchWidth(() => this.page(), 1176);

  protected readonly compare = this.compareRoute.compare;

  protected readonly choice = this.viewRoute.currency;
  protected readonly stepChoice = this.viewRoute.step;
  protected readonly reporting = this.wallets.displayAsset;
  /** The asset the sums are converted into; null shows each asset on its own. */
  protected readonly currency = computed(() => currencyOf(this.choice(), this.reporting()));
  protected readonly currencies = computed<readonly CurrencyOption[]>(() =>
    this.walletAssets
      .active()
      .filter((w) => w.asset.isActive)
      .map((w) => ({
        id: w.asset.id,
        label: w.asset.symbol ? `${w.asset.ticker}, ${w.asset.symbol}` : w.asset.ticker,
      })),
  );
  protected readonly reportingTicker = computed(() => {
    const id = this.reporting();
    return id ? this.lookups.assetOf(id).ticker : '';
  });
  /** «Свої дати» is chosen and the two dates are not both typed yet: no comparison is asked for meanwhile. */
  private readonly datesPicked = linkedSignal<unknown, boolean>({
    source: () => [this.screen.filter(), this.compareRoute.compare()],
    computation: () => false,
  });
  protected readonly mode = computed<CompareMode>(() =>
    this.compare().kind === 'dates' || this.datesPicked() ? 'dates' : this.compare().kind,
  );
  /** What is typed in the two date fields: the compared dates of the address, else nothing. */
  protected readonly draft = linkedSignal(() => {
    const compare = this.compare();
    return compare.kind === 'dates' ? { from: compare.from, to: compare.to } : { from: '', to: '' };
  });
  /** Both dates are typed and the start is after the end. */
  protected readonly outOfOrder = computed(() => {
    const { from, to } = this.draft();
    return isIsoDate(from) && isIsoDate(to) && from > to;
  });

  protected readonly totals = this.store.totals;
  protected readonly comparedOn = computed(() => !!this.totals()?.compared);
  /** The comparison was «Попередній період» and the period has none (it is open at an end). */
  protected readonly noPrevious = computed(
    () => this.compare().kind === 'previous' && !!this.totals() && !this.totals()?.compared,
  );

  protected readonly status = computed(() => {
    const parts = [this.lookups.status(), this.walletAssets.status(), this.ledgerLookups.status()];
    if (parts.includes('failed')) return 'failed';
    if (parts.includes('loading')) return 'loading';
    return this.store.status();
  });
  protected readonly failure = computed(
    () =>
      this.lookups.failure() ??
      this.walletAssets.failure() ??
      this.ledgerLookups.failure() ??
      this.store.failure(),
  );
  /** The toolbar, chips and panel wait for the lookups they name things with; a failed total keeps them. */
  protected readonly showFilters = computed(
    () =>
      this.lookups.status() === 'ready' &&
      this.walletAssets.status() === 'ready' &&
      this.ledgerLookups.status() === 'ready',
  );
  protected readonly column = computed(() => this.showFilters() && this.withColumn());
  protected readonly chips = computed(() => (this.showFilters() ? this.screen.chips() : []));

  protected readonly periodText = computed(() => {
    const totals = this.totals();
    return totals ? spanText(totals.period) : '';
  });
  protected readonly comparedText = computed(() => {
    const compared = this.totals()?.compared;
    return compared ? spanText(compared) : '';
  });
  private readonly sameYear = computed(() => {
    const totals = this.totals();
    return oneYear(totals?.period, totals?.compared);
  });
  protected readonly periodHeading = computed(() => {
    const totals = this.totals();
    return totals ? spanText(totals.period, !this.sameYear()) : '';
  });
  protected readonly comparedHeading = computed(() => {
    const compared = this.totals()?.compared;
    return compared ? spanText(compared, !this.sameYear()) : '';
  });

  private readonly collapsed = signal<ReadonlySet<string>>(new Set());

  private readonly assetOrder = computed(
    () => itemIds(this.ledgerLookups.trees().assets?.flatMap((g) => g.nodes) ?? []) as AssetId[],
  );

  private readonly view = computed(() => {
    const totals = this.totals();
    if (!totals) return null;
    const trees = this.lookups.trees();
    return totalsView({
      rows: totals.rows,
      accounts: this.lookups.index(),
      trees: { Income: trees.Income, Expense: trees.Expense },
      assetOrder: this.assetOrder(),
      compared: !!totals.compared,
    });
  });

  protected readonly empty = computed(() => this.view()?.empty ?? false);

  protected readonly summary = computed<readonly ShownSummary[]>(() => {
    const unit = (asset: AssetId) => this.lookups.assetOf(asset);
    const figure = (f: SummaryFigure): ShownFigure => ({
      ...f,
      positive: signOf(f.amount) > 0,
      negative: signOf(f.amount) < 0,
    });
    const currency = this.currency();
    return (this.view()?.summary ?? [])
      .filter((row) => currency === null || row.asset === currency)
      .map((row) => ({
        asset: row.asset,
        ticker: unit(row.asset).ticker,
        unit: unit(row.asset),
        income: figure(row.income),
        expenses: figure(row.expenses),
        result: figure(row.result),
      }));
  });

  protected readonly sides = computed<readonly ShownSide[]>(() => {
    const view = this.view();
    const totals = this.totals();
    if (!view || !totals) return [];
    const folderKind = (id: string): FolderKind | undefined =>
      this.ledgerLookups.names().folder(id)?.kind;
    const period = this.periodText();
    const comparedSpan = totals.compared ?? null;
    const comparedText = this.comparedText();
    const filter = this.filter();
    const currency = this.currency();
    const shownCell = (cell: Cell, category: string | null, name: string): ShownCell => {
      const unit = this.lookups.assetOf(cell.asset);
      const text = (amount: string) => formatAmount(amount, unit).shown;
      const zero = signOf(cell.amount) === 0;
      const wasZero = cell.was === null || signOf(cell.was) === 0;
      const converted = currency !== null && cell.asset === currency;
      const unpriced = currency !== null && cell.asset !== currency;
      const linkName = (amount: string, span: string) =>
        $localize`:@@analytics.sumLink:Entries of ${name}:category:: ${text(amount)}:amount:, ${span}:period:`;
      return {
        ...cell,
        unit,
        zero,
        wasZero,
        change: percentText(cell.percent),
        link:
          category && !zero
            ? sumQuery(filter, folderKind, category as AccountId, cell.asset, null, converted)
            : null,
        linkName: linkName(cell.amount, period),
        wasLink:
          category && !wasZero && comparedSpan
            ? sumQuery(
                filter,
                folderKind,
                category as AccountId,
                cell.asset,
                comparedSpan,
                converted,
              )
            : null,
        wasLinkName: cell.was === null ? '' : linkName(cell.was, comparedText),
        unpriced,
      };
    };
    const side = (
      title: string,
      icon: IconName,
      data: { rows: readonly TreeRow[]; total: readonly Cell[] },
    ): ShownSide => ({
      title,
      icon,
      rows: data.rows.map((row) => ({
        ...row,
        cells: row.cells.map((c) => shownCell(c, row.folder ? null : row.id, row.label)),
      })),
      total: data.total.map((c) => shownCell(c, null, '')),
    });
    return [
      side($localize`:@@analytics.expenses:Expenses`, 'cart', view.expenses),
      side($localize`:@@analytics.income:Income`, 'upload', view.income),
    ].filter((s) => s.rows.length > 0);
  });

  /** The rows of a side that are not inside a collapsed folder. */
  protected readonly visible = computed(() => {
    const collapsed = this.collapsed();
    return this.sides().map((side) => ({
      ...side,
      rows: side.rows.filter((r) => !r.ancestors.some((id) => collapsed.has(id))),
    }));
  });

  /** The categories and assets of the answer the loaded lookups do not know, as a key; empty when all are known. */
  private readonly unknown = computed(() => {
    const totals = this.totals();
    if (!totals || this.status() !== 'ready') return '';
    const accounts = this.lookups.index();
    const missing = new Set<string>();
    for (const row of totals.rows) {
      if (!accounts.has(row.category)) missing.add(`c${row.category}`);
      if (!this.walletAssets.of(row.asset)) missing.add(`a${row.asset}`);
    }
    return [...missing].sort().join(',');
  });
  /** The unknown set the lookups were last reloaded for: a reload happens once for each, never in a loop. */
  private reloadedFor = '';

  private readonly query = computed<TotalsQuery>(() => {
    const currency = this.currency();
    return {
      ...ledgerFilterQuery(this.filter()),
      ...compareQuery(this.datesPicked() ? { kind: 'none' } : this.compare()),
      ...(currency ? { in: currency } : {}),
    };
  });

  private readonly flows = new SeriesLoader((query: FlowQuery) =>
    this.api.getIncomeExpenses(query),
  );
  protected readonly flowStatus = this.flows.status;
  protected readonly series = this.flows.data;
  private readonly flowQuery = computed<FlowQuery | null>(() => {
    const currency = this.currency();
    if (!currency) return null;
    const step = this.stepChoice();
    return { ...ledgerFilterQuery(this.filter()), ...(step ? { step } : {}), in: currency };
  });
  protected readonly flowFailure = computed(() => {
    const failure = this.flows.failure();
    return failure ? errorText(failure) : null;
  });

  protected readonly flowPoints = computed<readonly BarPoint[]>(() => this.series()?.points ?? []);
  protected readonly flowStep = computed<SeriesStep>(() => this.series()?.step ?? 'month');
  protected readonly flowAsset = computed(() =>
    this.lookups.assetOf(this.series()?.asset ?? ('' as AssetId)),
  );
  /** The steps that do not give too many points for the period the series or the totals say. */
  protected readonly stepsOffered = computed(() =>
    stepsFor(this.series()?.period ?? this.totals()?.period ?? null),
  );
  /** What the points have no price for, per asset; income and expenses are told apart where both are there. */
  protected readonly unpricedFlows = computed<readonly UnpricedItem[]>(() => {
    const points = this.series()?.points ?? [];
    const assets = [...new Set(points.flatMap((p) => p.unconverted.map((u) => u.asset)))];
    const sum = (asset: AssetId, side: 'income' | 'expenses') =>
      sumAmounts(
        points.flatMap((p) => p.unconverted.filter((u) => u.asset === asset).map((u) => u[side])),
      );
    return assets.flatMap((id) => {
      const unit = this.lookups.assetOf(id);
      const sides = (['expenses', 'income'] as const)
        .map((side) => ({ side, amount: sum(id, side) }))
        .filter((s) => signOf(s.amount) !== 0);
      return sides.map(({ side, amount }) => ({
        id,
        unit,
        amount,
        note: sides.length > 1 ? sideNote(side) : null,
      }));
    });
  });
  protected readonly chartState = computed<'currency' | 'loading' | 'failed' | 'empty' | 'ready'>(
    () => {
      if (this.currency() === null) return 'currency';
      switch (this.flowStatus()) {
        case 'failed':
          return 'failed';
        case 'ready':
          return this.flowPoints().length === 0 ? 'empty' : 'ready';
        default:
          return 'loading';
      }
    },
  );
  protected readonly unpricedLabel = $localize`:@@analytics.unpriced:Not counted:`;

  constructor() {
    effect(() => {
      const wallet = this.session.session()?.walletId ?? null;
      const query = this.query();
      this.entries.written();
      untracked(() => this.store.enter(wallet, query));
    });
    effect(() => {
      const wallet = this.session.session()?.walletId ?? null;
      const query = this.flowQuery();
      this.entries.written();
      untracked(() => this.flows.enter(wallet, query));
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
        this.collapsed.set(new Set());
      });
    });
    effect(() => {
      if (this.column()) this.screen.closeSheet();
    });
    effect(() => {
      const unknown = this.unknown();
      if (unknown === '') this.reloadedFor = '';
      else if (unknown !== this.reloadedFor) {
        this.reloadedFor = unknown;
        untracked(() => {
          void this.lookups.reload();
          void this.walletAssets.reload();
          void this.ledgerLookups.reload();
        });
      }
    });
  }

  protected isCollapsed(id: string): boolean {
    return this.collapsed().has(id);
  }

  protected toggle(id: string): void {
    this.collapsed.update((set) => {
      const next = new Set(set);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  protected caretLabel(row: ShownRow): string {
    const name = row.label;
    return this.isCollapsed(row.id)
      ? $localize`:@@analytics.expand:Expand ${name}:name:`
      : $localize`:@@analytics.collapse:Collapse ${name}:name:`;
  }

  protected pickMode(mode: string): void {
    if (mode === 'dates') {
      const compared = this.totals()?.compared;
      const dates: Compare | null =
        compared?.from && compared.to
          ? { kind: 'dates', from: compared.from, to: compared.to }
          : null;
      this.datesPicked.set(dates === null);
      if (dates) this.compareRoute.set(dates);
      return;
    }
    this.datesPicked.set(false);
    this.compareRoute.set({ kind: mode === 'none' ? 'none' : 'previous' });
  }

  protected setDate(which: 'from' | 'to', value: string): void {
    const draft = { ...this.draft(), [which]: value };
    this.draft.set(draft);
    const { from, to } = draft;
    if (!isIsoDate(from) || !isIsoDate(to)) return;
    if (from <= to) this.compareRoute.set({ kind: 'dates', from, to });
  }

  protected pickCurrency(choice: CurrencyChoice): void {
    this.viewRoute.setCurrency(choice);
  }

  protected pickStep(step: SeriesStep | null): void {
    this.viewRoute.setStep(step);
  }

  protected retryChart(): void {
    void this.flows.retry();
  }

  protected reload(): void {
    void this.lookups.load();
    void this.walletAssets.load();
    void this.ledgerLookups.reload();
    void this.store.retry();
  }
}
