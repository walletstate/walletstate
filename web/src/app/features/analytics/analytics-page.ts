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
  type DaySpan,
  type FolderKind,
  type SeriesStep,
} from '../../api/generated';
import { SessionStore } from '../../core/auth/session';
import { EntriesStore } from '../../core/entries/entries-store';
import { EntryLookups } from '../../core/entries/entry-lookups';
import { signOf } from '../../core/entries/decimal';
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
import { CurrencySelect, StepSelect } from './chart-controls';
import { currencyOptions } from '../../core/analytics/currency-options';
import { type UnpricedItem, flowUnpriced } from '../../core/analytics/unpriced';
import { ChartUnpriced } from '../../ui/chart/chart-unpriced';
import { SeriesLoader } from './series-loader';
import { ViewRoute } from './view-route';
import { stepsFor } from '../../core/analytics/series-points';
import { type CurrencyChoice, type Grouping, currencyOf } from '../../core/analytics/view-address';
import { errorText } from '../../core/errors/error-text';
import { spanText, oneYear } from '../../core/analytics/span-text';
import { groupSumQuery, sumQuery } from '../../core/analytics/sum-links';
import {
  type Cell,
  type GroupedRow,
  type SummaryFigure,
  type TreeRow,
  groupedView,
  percentText,
  totalsView,
} from '../../core/analytics/totals-view';
import { SubjectsStore } from '../../core/subjects/subjects-store';
import { GroupedStore, type GroupedGrouping } from './grouped-store';
import { Segmented, type SegmentOption } from '../../ui/segmented/segmented';
import type { CheckNode } from '../../core/ledger-filter/check-nodes';

type CompareMode = 'previous' | 'dates' | 'none';

type FlowQuery = Parameters<AnalyticsApi['getIncomeExpenses']>[0];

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
  /** A row of sums that belong to no account or subject: no links. */
  readonly loose?: boolean;
}

interface ShownSide {
  readonly title: string;
  /** The heading of the first column: category, account or subject. */
  readonly nameHeading: string;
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
    Segmented,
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
  private readonly grouped = inject(GroupedStore);
  private readonly subjects = inject(SubjectsStore);
  protected readonly screen = inject(LedgerScreen);
  /** The filter the page works with: the address with «Цей місяць» where it holds no period. */
  protected readonly filter = this.screen.shown;

  private readonly page = viewChild<ElementRef<HTMLElement>>('page');
  /** The filter column needs a page of 1176 px (272 px column, the gap and 880 px for tabular rows). */
  protected readonly withColumn = watchWidth(() => this.page(), 1176);

  protected readonly compare = this.compareRoute.compare;

  protected readonly choice = this.viewRoute.currency;
  protected readonly stepChoice = this.viewRoute.step;
  protected readonly grouping = this.viewRoute.grouping;
  protected readonly groupings: readonly SegmentOption<Grouping>[] = [
    { value: 'categories', label: $localize`:@@analytics.groupCategories:Categories` },
    { value: 'accounts', label: $localize`:@@analytics.groupAccounts:Accounts` },
    { value: 'subjects', label: $localize`:@@analytics.groupSubjects:Subjects` },
  ];
  protected readonly groupLabel = $localize`:@@analytics.groupBy:Group by`;
  /** The grouping asked from the server besides the categories, which always load for the summary and the chart. */
  private readonly groupedOf = computed<GroupedGrouping | null>(() => {
    const grouping = this.grouping();
    return grouping === 'categories' ? null : grouping;
  });
  protected readonly reporting = this.wallets.displayAsset;
  /** The asset the sums are converted into; null shows each asset on its own. */
  protected readonly currency = computed(() => currencyOf(this.choice(), this.reporting()));
  protected readonly currencies = computed(() =>
    currencyOptions(this.walletAssets.active(), this.reporting()),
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

  /** The answer of the chosen grouping, when it is the one asked for and has arrived. */
  private readonly groupedTotals = computed(() => {
    const grouping = this.groupedOf();
    const answer = this.grouped.totals();
    return grouping !== null && answer?.grouping === grouping ? answer : null;
  });

  /** The state of the tables by account or by subject; the categories have the state of the page. */
  protected readonly tablesStatus = computed<'loading' | 'ready' | 'failed'>(() => {
    if (this.groupedOf() === null) return 'ready';
    if (this.groupedTotals()) return 'ready';
    return this.grouped.asked() === this.groupedOf() && this.grouped.status() === 'failed'
      ? 'failed'
      : 'loading';
  });
  protected readonly tablesFailure = computed(() => this.grouped.failure());

  private readonly groupedItems = computed(() => {
    const trees = this.ledgerLookups.trees();
    if (this.groupedOf() === 'accounts') {
      const nodes = (trees.accounts ?? []).flatMap((g) => g.nodes);
      const icons = new Map(this.lookups.accounts().map((a) => [a.id as string, a.icon ?? null]));
      return { nodes, icons };
    }
    const nodes = (trees.subjects ?? []).flatMap((g) => g.nodes);
    const icons = new Map(
      this.ledgerLookups.subjectList().map((x) => [x.id as string, x.icon ?? null]),
    );
    return { nodes, icons };
  });

  private readonly groupedView = computed(() => {
    const answer = this.groupedTotals();
    if (!answer) return null;
    const rows: GroupedRow[] =
      answer.grouping === 'accounts'
        ? answer.value.rows.map((r) => ({
            key: r.account ?? null,
            source: r.source === 'Account' ? 'item' : r.source === 'Several' ? 'several' : 'none',
            type: r.type === 'Income' ? 'Income' : 'Expense',
            asset: r.asset,
            amount: r.amount,
            comparedAmount: r.comparedAmount,
          }))
        : answer.value.rows.map((r) => ({
            key: r.subject ?? null,
            source: r.subject ? 'item' : 'none',
            type: r.type === 'Income' ? 'Income' : 'Expense',
            asset: r.asset,
            amount: r.amount,
            comparedAmount: r.comparedAmount,
          }));
    const items = this.groupedItems();
    return groupedView({
      rows,
      nodes: items.nodes as readonly CheckNode[],
      icons: items.icons,
      assetOrder: this.assetOrder(),
      compared: !!answer.value.compared,
    });
  });

  /** No rows to show in the chosen grouping: by account or subject the tables decide, even when the categories net to zero. */
  protected readonly empty = computed(() =>
    this.grouping() === 'categories'
      ? (this.view()?.empty ?? false)
      : (this.groupedView()?.empty ?? false),
  );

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
    const grouping = this.grouping();
    const view = this.view();
    const answer = this.groupedView();
    const source =
      grouping === 'categories' ? this.totals() : (this.groupedTotals()?.value ?? null);
    if (!source) return [];
    const folderKind = (id: string): FolderKind | undefined =>
      this.ledgerLookups.names().folder(id)?.kind;
    const period = this.periodText();
    const comparedSpan: DaySpan | null = source.compared ?? null;
    const comparedText = this.comparedText();
    const filter = this.filter();
    const currency = this.currency();
    type Link = (asset: AssetId, span: DaySpan | null, converted: boolean) => LedgerQuery;
    const shownCell = (cell: Cell, link: Link | null, name: string): ShownCell => {
      const unit = this.lookups.assetOf(cell.asset);
      const text = (amount: string) => formatAmount(amount, unit).shown;
      const zero = signOf(cell.amount) === 0;
      const wasZero = cell.was === null || signOf(cell.was) === 0;
      const converted = currency !== null && cell.asset === currency;
      const unpriced = currency !== null && cell.asset !== currency;
      const linkName = (amount: string, span: string) =>
        grouping === 'accounts'
          ? $localize`:@@analytics.sumLinkAccount:Entries of the account ${name}:account:: ${text(amount)}:amount:, ${span}:period:`
          : grouping === 'subjects'
            ? $localize`:@@analytics.sumLinkSubject:Entries of the subject ${name}:subject:: ${text(amount)}:amount:, ${span}:period:`
            : $localize`:@@analytics.sumLink:Entries of ${name}:category:: ${text(amount)}:amount:, ${span}:period:`;
      return {
        ...cell,
        unit,
        zero,
        wasZero,
        change: percentText(cell.percent),
        link: link && !zero ? link(cell.asset, null, converted) : null,
        linkName: linkName(cell.amount, period),
        wasLink:
          link && !wasZero && comparedSpan ? link(cell.asset, comparedSpan, converted) : null,
        wasLinkName: cell.was === null ? '' : linkName(cell.was, comparedText),
        unpriced,
      };
    };
    const linkOf = (row: TreeRow): Link | null => {
      if (row.folder) return null;
      if (grouping === 'categories')
        return (asset, span, converted) =>
          sumQuery(filter, folderKind, row.id as AccountId, asset, span, converted);
      return (asset, span, converted) =>
        groupSumQuery(filter, folderKind, grouping, row.id, asset, span, converted);
    };
    const side = (
      title: string,
      icon: IconName,
      data: {
        rows: readonly TreeRow[];
        total: readonly Cell[];
        loose?: readonly { kind: 'several' | 'none'; cells: readonly Cell[] }[];
      },
    ): ShownSide => ({
      title,
      nameHeading:
        grouping === 'accounts'
          ? $localize`:@@analytics.account:Account`
          : grouping === 'subjects'
            ? $localize`:@@analytics.subject:Subject`
            : $localize`:@@analytics.category:Category`,
      icon,
      rows: [
        ...data.rows.map((row) => {
          const link = linkOf(row);
          return { ...row, cells: row.cells.map((c) => shownCell(c, link, row.label)) };
        }),
        ...(data.loose ?? []).map((row): ShownRow => ({
          id: `loose-${row.kind}`,
          label: this.looseLabel(grouping, row.kind),
          folder: false,
          retired: false,
          depth: 0,
          icon: null,
          ancestors: [],
          loose: true,
          cells: row.cells.map((c) => shownCell(c, null, '')),
        })),
      ],
      total: data.total.map((c) => shownCell(c, null, '')),
    });
    const expenses = $localize`:@@analytics.expenses:Expenses`;
    const income = $localize`:@@analytics.income:Income`;
    const itemIcon: IconName = grouping === 'accounts' ? 'card' : 'target';
    const sides =
      grouping === 'categories'
        ? view
          ? [side(expenses, 'cart', view.expenses), side(income, 'upload', view.income)]
          : []
        : answer
          ? [side(expenses, itemIcon, answer.expenses), side(income, itemIcon, answer.income)]
          : [];
    return sides.filter((s) => s.rows.length > 0);
  });

  private looseLabel(grouping: Grouping, kind: 'several' | 'none'): string {
    if (kind === 'several') return $localize`:@@analytics.severalAccounts:Several accounts`;
    return grouping === 'accounts'
      ? $localize`:@@analytics.noAccount:No account`
      : $localize`:@@analytics.noSubject:No subject`;
  }

  /** The folders of the tables: only with some can they be collapsed. */
  private readonly folderIds = computed(() => [
    ...new Set(this.sides().flatMap((side) => side.rows.filter((r) => r.folder).map((r) => r.id))),
  ]);
  protected readonly hasFolders = computed(() => this.folderIds().length > 0);
  /** Every folder is collapsed: «Розгорнути все» is offered instead of «Згорнути все». */
  protected readonly allCollapsed = computed(() => {
    const collapsed = this.collapsed();
    return this.folderIds().every((id) => collapsed.has(id));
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
    for (const id of this.groupedView()?.unknown ?? []) missing.add(`g${id}`);
    return [...missing].sort().join(',');
  });
  /** The unknown set the lookups were last reloaded for: a reload happens once for each, never in a loop. */
  private reloadedFor = '';

  /** Equal queries are one: changing only the grouping in the address must not ask the totals again. */
  private readonly query = computed<TotalsQuery>(
    () => {
      const currency = this.currency();
      return {
        ...ledgerFilterQuery(this.filter()),
        ...compareQuery(this.datesPicked() ? { kind: 'none' } : this.compare()),
        ...(currency ? { in: currency } : {}),
      };
    },
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );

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
  protected readonly unpricedFlows = computed<readonly UnpricedItem[]>(() =>
    flowUnpriced(this.series()?.points ?? [], (id) => this.lookups.assetOf(id)),
  );
  protected readonly showTable = signal(false);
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
      const grouping = this.groupedOf();
      const query = this.query();
      this.entries.written();
      untracked(() => this.grouped.enter(wallet, grouping, query));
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
          void this.subjects.reload();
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

  protected pickGrouping(grouping: Grouping): void {
    if (grouping !== this.grouping()) this.viewRoute.setGrouping(grouping);
  }

  /** Only the folders of the tables on screen: what is collapsed in another grouping stays so. */
  protected collapseAll(): void {
    this.collapsed.update((set) => new Set([...set, ...this.folderIds()]));
  }

  protected expandAll(): void {
    const shown = new Set(this.folderIds());
    this.collapsed.update((set) => new Set([...set].filter((id) => !shown.has(id))));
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

  protected retryTables(): void {
    void this.grouped.retry();
  }
}
