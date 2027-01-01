import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
  viewChildren,
} from '@angular/core';
import { FormField, applyWhen, form, submit, validate } from '@angular/forms/signals';

import type {
  AllocationGrouping,
  Card,
  CardGrouping,
  CardSide,
  RatioShow,
  SeriesStep,
  SubjectView,
  TopView,
  TrendShow,
} from '../../api/generated';
import { currencyOptions, stepOptions } from '../../core/analytics/currency-options';
import { periodDays } from '../../core/analytics/period-span';
import { stepsFor } from '../../core/analytics/series-points';
import { dayKey } from '../../core/entries/entry-time';
import { periodName, periodText } from '../../core/ledger-filter/ledger-chips';
import { accountName } from '../../core/entries/entry-lookups';
import { ruleText } from '../../core/errors/rule-text';
import {
  type CheckGroup,
  type CheckLeaf,
  checkNodes,
  withoutEmptyFolders,
} from '../../core/ledger-filter/check-nodes';
import { Button } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../ui/dialog/dialog';
import { Field, Input, Select } from '../../ui/field/field';
import { Icon } from '../../ui/icon/icon';
import { missingValues, withoutValue } from '../../core/ledger-filter/ledger-chips';
import type { LedgerDimension, LedgerFilter } from '../../core/ledger-filter/ledger-filter';
import { type CheckSelection, CheckTree } from '../../ui/ledger-filter/check-tree';
import { LedgerFilterPanel } from '../../ui/ledger-filter/ledger-filter';
import { PeriodChoice, type PeriodValue } from '../../ui/ledger-filter/period-choice';
import { Segmented } from '../../ui/segmented/segmented';
import { ActiveFilters } from '../../ui/tag-filter/active-filters';
import { CardData } from './card-data';
import {
  type EditorModel,
  cardOf,
  defaultPeriod,
  editorModel,
  goalProblem,
  hasFilter,
  isChart,
  MaxGoal,
  needsOneCurrency,
  newSize,
  requiresPeriod,
  retitled,
  sumFilter,
  switchType,
  trendPanelFilter,
  withFilter,
  withSet,
  withSumFilter,
  withTrendFilter,
  withView,
} from './card-editor-model';
import { CardFrame } from './card-frame';
import { allocationGroupings } from './cards/allocation/allocation';
import { narrowingText } from './cards/filter';
import {
  leavesOwnOut,
  narrowedBySubjects,
  onlyBySubjects,
  ratioSumName,
} from './cards/ratio/ratio';
import { type RatioSet, ratioSets } from './cards/ratio/sets';
import { cardKinds, cardTypes } from './cards/card-kinds';
import {
  type CardType,
  MaxChosen,
  MaxCurrencies,
  MaxHeight,
  MaxLimit,
  MaxRows,
  MaxSlices,
  MinLimit,
  PaymentDays,
  Widths,
} from './cards/card-model';

export const MaxTitleLength = 64;

type Sum = 'part' | 'whole';

/** `card` null adds a new one of `type`. */
export interface CardEditorData {
  readonly card: Card | null;
  readonly type: CardType;
}

/** Adds or sets up a card: its type, the settings of that type, title and size, beside a live preview (closes with the card). */
@Component({
  selector: 'ws-card-editor',
  imports: [
    ActiveFilters,
    Button,
    CardFrame,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    CheckTree,
    DialogLayout,
    Field,
    FormField,
    Icon,
    Input,
    LedgerFilterPanel,
    NgTemplateOutlet,
    PeriodChoice,
    Segmented,
    Select,
  ],
  templateUrl: './card-editor.html',
})
export class CardEditor {
  protected readonly ref = inject<DialogRef<Card>>(DialogRef);
  private readonly input = inject<CardEditorData>(DIALOG_DATA);
  protected readonly data = inject(CardData);
  private readonly original = this.input.card;

  protected readonly kinds = cardTypes.map((t) => cardKinds[t]);
  protected readonly widths = Widths;
  protected readonly heights = Array.from({ length: MaxHeight }, (_, i) => i + 1);
  protected readonly maxChosen = MaxChosen;
  protected readonly maxCurrencies = MaxCurrencies;
  protected readonly rowChoices = Array.from(
    { length: MaxRows - MinLimit + 1 },
    (_, i) => MinLimit + i,
  );
  protected readonly heading = this.input.card
    ? $localize`:@@dash.editHeading:Set up the card`
    : $localize`:@@dash.addHeading:New card`;

  protected readonly model = signal<EditorModel>(
    editorModel(this.input.card, this.input.type, this.data.reporting()),
  );
  protected readonly limits = computed(() => {
    const max = this.model().view === 'Pie' ? MaxSlices : MaxLimit;
    return Array.from({ length: max - MinLimit + 1 }, (_, i) => MinLimit + i);
  });
  protected readonly form = form(this.model, (p) => {
    const short = ({ value }: { value: () => string }) =>
      value().trim().length > MaxTitleLength
        ? { kind: 'maxLength', message: ruleText({ kind: 'maxLength', maxLength: MaxTitleLength }) }
        : null;
    validate(p.title, short);
    applyWhen(
      p,
      ({ value }) => value().type === 'Ratio',
      (ratio) => {
        validate(ratio.partName, short);
        validate(ratio.wholeName, short);
        validate(ratio.goalPercent, ({ value, valueOf }) =>
          valueOf(ratio.goalKind) ? goalError(value()) : null,
        );
      },
    );
  });

  /** The card as the controls describe it now, drawn full width as the preview. */
  protected readonly preview = computed<Card>(() => ({
    ...cardOf(this.model(), this.original),
    width: 12,
  }));

  protected readonly groups = computed<readonly CheckGroup[]>(() => {
    const leaves: CheckLeaf[] = this.data.lookups
      .accounts()
      .filter((a) => !a.role && a.type !== 'Income' && a.type !== 'Expense')
      .map((a) => ({
        id: a.id,
        label: accountName(a),
        folder: a.folder,
        idx: a.idx,
        retired: !a.isActive,
      }));
    return [{ label: null, nodes: checkNodes(this.data.tree(), leaves) }];
  });

  /** The wallet's assets a card can be valued in, in the wallet's order. */
  protected readonly currencies = computed(() =>
    this.data.walletAssets
      .active()
      .filter((w) => w.asset.isActive)
      .map((w) => ({
        id: w.asset.id as string,
        ticker: w.asset.ticker,
        name: w.displayName ?? w.asset.name,
      })),
  );
  protected readonly leftToAdd = computed(() =>
    this.currencies().filter((c) => !this.model().currencies.includes(c.id)),
  );
  protected readonly accountsLabel = $localize`:@@dash.accounts:Accounts`;
  protected readonly searchLabel = $localize`:@@dash.searchAccount:Search for an account`;
  protected readonly typeLabel = $localize`:@@dash.cardType:Card type`;
  protected readonly pricesHint = $localize`:@@dash.pricesHint:Without manual prices and prices from exchanges. A global asset without a market price is valued by own prices, and the card names it.`;

  protected readonly viewLabel = $localize`:@@dash.view:View`;
  protected readonly views: readonly { value: TopView; label: string }[] = [
    { value: 'Bars', label: $localize`:@@dash.viewBars:List` },
    { value: 'Pie', label: $localize`:@@dash.viewPie:Pie chart` },
  ];
  protected readonly sideLabel = $localize`:@@dash.side:What to count`;
  protected readonly sides: readonly { value: CardSide; label: string }[] = [
    { value: 'Expenses', label: $localize`:@@dash.sideExpenses:Expenses` },
    { value: 'Income', label: $localize`:@@dash.sideIncome:Income` },
  ];
  protected readonly daysLabel = $localize`:@@dash.days:How many days ahead`;
  protected readonly days: readonly { value: string; label: string }[] = PaymentDays.map((d) => ({
    value: String(d),
    label: String(d),
  }));
  protected readonly subjectsLabel = $localize`:@@dash.subjects:Deposits and securities`;
  protected readonly searchSubjectLabel = $localize`:@@dash.searchSubject:Search for a subject`;
  /** Folders with their categories are drawn only as rings. */
  protected readonly groupings = computed<readonly { value: CardGrouping; label: string }[]>(() => [
    { value: 'Categories', label: $localize`:@@dash.groupCategories:By categories` },
    { value: 'Folders', label: $localize`:@@dash.groupFolders:By folders` },
    ...(this.model().view === 'Pie'
      ? [
          {
            value: 'FoldersAndCategories' as const,
            label: $localize`:@@dash.groupFoldersCategories:By folders and categories`,
          },
        ]
      : []),
  ]);
  protected readonly twoLevels = computed(() => this.model().groupBy === 'FoldersAndCategories');
  protected readonly twoLevelsHint = $localize`:@@dash.twoLevelsHint:The inner ring is the folders, the outer one the categories in each of them.`;
  protected readonly foldersLimitHint = $localize`:@@dash.foldersLimitHint:The number of folders. A folder shows up to 5 categories, each at least 2 % of the whole.`;

  protected readonly allocationGroupings = allocationGroupings;
  protected readonly isAllocation = computed(() => this.model().type === 'Allocation');
  protected readonly allocationHint = computed(
    () => allocationGroupings.find((g) => g.value === this.model().allocationBy)?.hint ?? '',
  );
  protected readonly newestHint = $localize`:@@dash.alloc.allPricesHint:The newest price from any source.`;
  protected readonly oneCurrency = computed(() => needsOneCurrency(this.model().type));

  protected readonly filtered = computed(() => hasFilter(this.model().type));
  protected readonly isTop = computed(() => this.model().type === 'TopCategories');
  protected readonly isFlow = computed(() => this.model().type === 'IncomeExpenses');
  protected readonly isFlowsTrend = computed(() => this.model().type === 'IncomeExpensesTrend');
  protected readonly isMoneyFlow = computed(() => this.model().type === 'MoneyFlow');
  protected readonly flowGroupings: readonly { value: CardGrouping; label: string }[] = [
    { value: 'Folders', label: $localize`:@@dash.groupFolders:By folders` },
    { value: 'Categories', label: $localize`:@@dash.flow.noFolders:Without folders` },
  ];
  protected readonly flowLimits = Array.from(
    { length: MaxLimit - MinLimit + 1 },
    (_, i) => MinLimit + i,
  );
  protected readonly isRatio = computed(() => this.model().type === 'Ratio');
  protected readonly ratioSets = ratioSets;
  protected readonly setsLabel = $localize`:@@dash.ratio.sets:Ready sets`;
  protected readonly sums = ['part', 'whole'] as const;
  /** The sums whose sections are unfolded. */
  protected readonly openSums = signal<Readonly<Record<Sum, boolean>>>({
    part: true,
    whole: false,
  });
  /** A section that was folded keeps its panel, with what is typed in it and not applied. */
  protected readonly foldedSums = signal<Readonly<Record<Sum, boolean>>>({
    part: false,
    whole: false,
  });
  /** Asks the panel of the first sum to open its «Об'єкти». */
  protected readonly revealed = signal<{ dimension: 'subjects'; turn: number } | null>(null);
  protected readonly sumDimensions: readonly LedgerDimension[] = [
    'search',
    'kind',
    'accounts',
    'categories',
    'assets',
    'subjects',
    'tags',
    'amount',
  ];
  protected readonly sumTexts: Record<Sum, { title: string; show: string; panel: string }> = {
    part: {
      title: $localize`:@@dash.ratio.firstSum:First sum`,
      show: $localize`:@@dash.ratio.firstShow:What to count in the first sum`,
      panel: $localize`:@@dash.ratio.firstFilters:Filters: first sum`,
    },
    whole: {
      title: $localize`:@@dash.ratio.secondSum:Second sum, the percentage is of it`,
      show: $localize`:@@dash.ratio.secondShow:What to count in the second sum`,
      panel: $localize`:@@dash.ratio.secondFilters:Filters: second sum`,
    },
  };
  private readonly sideShows: readonly { value: RatioShow; label: string }[] = [
    { value: 'Income', label: $localize`:@@dash.sideIncome:Income` },
    { value: 'Expenses', label: $localize`:@@dash.sideExpenses:Expenses` },
  ];
  protected readonly sumShows: Record<Sum, readonly { value: RatioShow; label: string }[]> = {
    part: [...this.sideShows, { value: 'Result', label: $localize`:@@chart.result:Result` }],
    whole: this.sideShows,
  };

  protected readonly sumViews = computed(() => {
    const m = this.model();
    const names = this.data.ledger.names();
    const ready = this.ledgerReady();
    const view = (sum: Sum) => {
      const filter = sumFilter(m, sum);
      const show = sum === 'part' ? m.partShow : m.wholeShow;
      const name = sum === 'part' ? m.partName : m.wholeName;
      const narrowing = ready ? narrowingText(filter, names) : null;
      return {
        filter,
        show,
        head: [ratioSumName(show, name), ...(narrowing ? [narrowing] : [])].join(' · '),
        defaultName: ratioSumName(show, ''),
        missing: ready ? missingValues(filter, names) : [],
        note: this.sideNote(show, filter),
      };
    };
    return { part: view('part'), whole: view('whole') };
  });

  /** Leaving out the expenses of the first sum's subjects is offered only where it has an effect. */
  protected readonly canLeaveOwn = computed(() => {
    const m = this.model();
    return (
      this.ledgerReady() &&
      leavesOwnOut(
        m.partShow,
        m.wholeShow,
        { part: m.filter, whole: m.wholeFilter },
        this.data.ledger.names(),
      )
    );
  });
  /** Whether the first sum surely has those expenses subtracted, which the hint of the checkbox says. */
  protected readonly ownSubtracted = computed(
    () => this.canLeaveOwn() && onlyBySubjects(this.model().filter, this.data.ledger.names()),
  );
  /** The set of the coverage counts the whole wallet until the subjects of the income are chosen. */
  protected readonly asksSubjects = computed(() => {
    const m = this.model();
    return (
      this.ledgerReady() &&
      m.partShow === 'Result' &&
      m.withoutOwn &&
      !narrowedBySubjects(m.filter, this.data.ledger.names())
    );
  });

  /** What the chosen categories of a sum leave it without. */
  private sideNote(
    show: RatioShow,
    filter: LedgerFilter,
  ): 'noExpenses' | 'noIncome' | 'onlyIncome' | 'onlyExpenses' | null {
    const found = this.kindsOf(filter);
    const income = found.includes('Income');
    const expenses = found.includes('Expense');
    if (income === expenses) return null;
    if (show === 'Result') return income ? 'noExpenses' : 'noIncome';
    if (show === 'Income') return expenses ? 'onlyExpenses' : null;
    return income ? 'onlyIncome' : null;
  }

  /** Which of the income and expense categories the filter names; they decide what a flow leaves out. */
  protected readonly flowSides = computed(() => {
    if (!this.isMoneyFlow()) return null;
    const found = this.categoryKinds();
    const income = found.includes('Income');
    const expenses = found.includes('Expense');
    return income && expenses ? 'Both' : income ? 'Income' : expenses ? 'Expenses' : null;
  });
  protected readonly isNetWorthTrend = computed(() => this.model().type === 'NetWorthTrend');
  protected readonly isEntries = computed(() => this.model().type === 'Entries');
  protected readonly isPayments = computed(() => this.model().type === 'UpcomingPayments');
  protected readonly usesAccounts = computed(
    () =>
      this.model().type === 'NetWorth' ||
      this.model().type === 'Balances' ||
      this.model().type === 'Allocation',
  );
  /** «Чиста вартість у часі» offers only the period and the accounts of the filter panel. */
  protected readonly trendDimensions: readonly LedgerDimension[] = ['period', 'accounts'];
  /** What the panel shows: the model's filter, or for the line of net worth its period with its accounts. */
  protected readonly panelFilter = computed(() =>
    this.isNetWorthTrend() ? trendPanelFilter(this.model()) : this.model().filter,
  );
  protected readonly showLabel = $localize`:@@dash.show:Show`;
  protected readonly shows: readonly { value: TrendShow; label: string }[] = [
    { value: 'Both', label: $localize`:@@dash.showBoth:Income and expenses` },
    { value: 'Expenses', label: $localize`:@@dash.sideExpenses:Expenses` },
    { value: 'Income', label: $localize`:@@dash.sideIncome:Income` },
    { value: 'Result', label: $localize`:@@chart.result:Result` },
  ];
  /** The kinds of the filter's categories and folders. */
  private readonly categoryKinds = computed(() => this.kindsOf(this.model().filter));

  private kindsOf({ categories, folders }: LedgerFilter) {
    const names = this.data.ledger.names();
    const types = new Map(this.data.lookups.accounts().map((a) => [a.id as string, a.type]));
    return [
      ...categories.map((id) => types.get(id)),
      ...folders.map((id) => names.folder(id)?.kind),
    ];
  }
  /** The only side the chosen categories have while the result is shown: it lacks the other one. */
  protected readonly resultOfOneSide = computed(() => {
    const m = this.model();
    if (!this.isFlowsTrend() || m.show !== 'Result') return null;
    const found = this.categoryKinds();
    const income = found.includes('Income');
    const expenses = found.includes('Expense');
    return income === expenses ? null : income ? 'Income' : 'Expenses';
  });
  /** The wallet's currencies a sum or a chart can be in, as the screens of «Аналітика» name them. */
  protected readonly currencyChoices = computed(() =>
    currencyOptions(this.data.walletAssets.active(), this.data.reporting()),
  );
  /** The currency the select shows: a chart without one follows the reporting currency. */
  protected readonly shownCurrency = computed(() => {
    const chosen = this.model().sumsCurrency;
    if (chosen) return chosen;
    return this.oneCurrency() ? (this.data.reporting() ?? '') : 'own';
  });
  /** The saved currency of the card when the wallet no longer offers it: shown as an option of its own. */
  protected readonly unlistedCurrency = computed(() => {
    const id = this.model().sumsCurrency;
    if (!id || this.data.walletAssets.status() !== 'ready') return null;
    if (this.currencyChoices().some((o) => o.id === id)) return null;
    const known = this.data.walletAssets.of(id as never);
    return {
      id,
      label: known ? known.asset.ticker : $localize`:@@dash.currencyUnavailable:unavailable`,
    };
  });
  /** The period the notice about an unreadable filter names. */
  protected readonly defaultPeriodName = computed(() =>
    periodName(defaultPeriod(this.model().type)),
  );
  /** A card with a period can keep it; «Операції» once one is chosen. */
  protected readonly canKeepPeriod = computed(() => {
    const { type, filter } = this.model();
    return (
      requiresPeriod(type) || (type === 'Entries' && !!(filter.period || filter.from || filter.to))
    );
  });
  protected readonly keepLabel = computed(() =>
    isChart(this.model().type)
      ? $localize`:@@dash.keepPeriodAndStep:Keep its own period and step`
      : $localize`:@@dash.keepPeriod:Keep its own period`,
  );
  protected readonly keepHint = computed(() => {
    const { type, filter } = this.model();
    const has = filter.period || filter.from || filter.to;
    const period = periodText(
      has ? filter : { ...filter, period: defaultPeriod(type) },
    ).toLocaleLowerCase();
    return $localize`:@@dash.keepPeriodHint:The card will show ${period}:period: even when another period is chosen for the dashboard.`;
  });
  /** The days of the period the chart would cover now, for the steps that fit it. */
  protected readonly stepChoices = computed(() => {
    const m = this.model();
    const f = m.filter;
    const today = dayKey(Date.now(), this.data.zone());
    const span = periodDays(
      f.period || f.from || f.to ? f : { ...f, period: defaultPeriod(m.type) },
      today,
    );
    // An open end is today in the wallet's zone.
    const days = span.from && !span.to ? { ...span, to: today } : span;
    return stepOptions(stepsFor(days), m.step ? (m.step as SeriesStep) : null);
  });

  /** The deposits and holdings with their folders, and what was chosen before that is neither any more. */
  protected readonly subjectGroups = computed<readonly CheckGroup[]>(() => {
    const m = this.model();
    const chosen = new Set(m.subjects);
    const found = new Map<string, SubjectView>();
    for (const d of this.data.deposits.active()) found.set(d.subject.id, d.subject);
    for (const h of this.data.holdings.active()) found.set(h.subject.id, h.subject);
    for (const s of this.data.ledger.subjectList()) if (chosen.has(s.id)) found.set(s.id, s);
    const leaves: CheckLeaf[] = [...found.values()].map((s) => ({
      id: s.id,
      label: s.name,
      folder: s.folder,
      idx: s.idx,
      retired: !s.isActive,
    }));
    const nodes = checkNodes(this.data.ledger.subjectTree(), leaves);
    return [{ label: null, nodes: withoutEmptyFolders(nodes, new Set(m.subjectFolders)) }];
  });
  /** The panel names things with the lookups of the ledger filter, so it waits for them. */
  protected readonly ledgerReady = computed(() => this.data.ledger.status() === 'ready');
  protected readonly trees = this.data.ledger.trees;
  /** The default period of the card's type is not a filter it was given. */
  protected readonly quietPeriod = computed(() => {
    const f = this.model().filter;
    return (
      requiresPeriod(this.model().type) &&
      f.period === defaultPeriod(this.model().type) &&
      !f.from &&
      !f.to
    );
  });

  protected readonly missing = computed(() =>
    this.ledgerReady() ? missingValues(this.panelFilter(), this.data.ledger.names()) : [],
  );
  private readonly panels = viewChildren(LedgerFilterPanel);
  private readonly period = viewChild(PeriodChoice);
  /** A date or an amount range of the filter is not valid: the card is not saved meanwhile. */
  protected readonly rangeInvalid = computed(
    () =>
      (this.filtered() || this.isNetWorthTrend()) &&
      (this.panels().some((p) => p.invalid()) || !!this.period()?.invalid()),
  );
  protected readonly refused = signal(false);
  private readonly sizeChosen = signal(false);

  protected readonly kindName = computed(() => cardKinds[this.model().type].name);
  protected readonly isNetWorth = computed(() => this.model().type === 'NetWorth');

  constructor() {
    effect(() => {
      if (this.filtered() || this.isPayments() || this.isNetWorthTrend())
        untracked(() => this.data.ensureLedger());
    });
  }

  protected setType(type: CardType): void {
    // A panel drawn again must not open a section and take the focus by an old request.
    this.revealed.set(null);
    const names = this.data.ledger.names();
    this.model.update((m) => {
      const next = switchType(
        m,
        type,
        (id) => {
          const folder = names.folder(id);
          return !folder || folder.kind === 'Accounts';
        },
        this.data.reporting(),
      );
      return this.sized(retitled(next, !this.original));
    });
  }

  /** A new card follows the size of its type and view until a width or a height is chosen. */
  private sized(m: EditorModel): EditorModel {
    return !this.original && !this.sizeChosen() ? { ...m, ...newSize(m) } : m;
  }

  protected chooseSize(): void {
    this.sizeChosen.set(true);
  }

  protected removeMissing(chipId?: string): void {
    this.model.update((m) => {
      const ids = chipId ? [chipId] : this.missing().map((c) => c.id);
      const filter = ids.reduce(withoutValue, this.panelFilter());
      return m.type === 'NetWorthTrend' ? withTrendFilter(m, filter) : { ...m, filter };
    });
  }

  protected setFilter(filter: LedgerFilter): void {
    this.model.update((m) =>
      m.type === 'NetWorthTrend' ? withTrendFilter(m, filter) : withFilter(m, filter),
    );
  }

  protected chooseSet(set: RatioSet): void {
    this.model.update((m) => withSet(m, set));
  }

  protected setPeriod(value: PeriodValue): void {
    this.model.update((m) => ({ ...m, filter: { ...m.filter, ...value }, periodAdded: false }));
  }

  protected toggleSum(sum: Sum): void {
    this.foldedSums.update((folded) => ({ ...folded, [sum]: true }));
    this.openSums.update((open) => ({ ...open, [sum]: !open[sum] }));
  }

  protected setSumShow(sum: Sum, show: RatioShow): void {
    this.model.update((m) =>
      sum === 'part' ? { ...m, partShow: show } : { ...m, wholeShow: show as CardSide },
    );
  }

  protected setSumFilter(sum: Sum, filter: LedgerFilter): void {
    this.model.update((m) => withSumFilter(m, sum, filter));
  }

  protected removeSumMissing(sum: Sum, chipId?: string): void {
    const ids = chipId ? [chipId] : this.sumViews()[sum].missing.map((c) => c.id);
    this.setSumFilter(sum, ids.reduce(withoutValue, sumFilter(this.model(), sum)));
  }

  protected setWithoutOwn(withoutOwn: boolean): void {
    this.model.update((m) => ({ ...m, withoutOwn }));
  }

  protected askSubjects(): void {
    this.openSums.update((open) => ({ ...open, part: true }));
    this.revealed.update((r) => ({ dimension: 'subjects', turn: (r?.turn ?? 0) + 1 }));
  }

  protected setOwnPeriod(ownPeriod: boolean): void {
    this.model.update((m) => ({ ...m, ownPeriod }));
  }

  protected setShow(show: TrendShow): void {
    this.model.update((m) => ({ ...m, show }));
  }

  protected pickCurrency(value: string): void {
    this.model.update((m) => ({
      ...m,
      // A chart or a split asked for the reporting currency follows it, so it saves none.
      sumsCurrency:
        value === 'own' || (needsOneCurrency(m.type) && value === this.data.reporting())
          ? ''
          : value,
      own: value === 'own',
    }));
  }

  protected setDays(days: string): void {
    this.model.update((m) => ({ ...m, days }));
  }

  protected chooseSubjects(selection: CheckSelection): void {
    this.model.update((m) => ({
      ...m,
      subjects: selection.items,
      subjectFolders: selection.folders,
    }));
  }

  protected setView(view: TopView): void {
    this.model.update((m) => this.sized(withView(m, view)));
  }

  protected setAllocationBy(value: string): void {
    this.model.update((m) => ({ ...m, allocationBy: value as AllocationGrouping }));
  }

  protected setSide(side: CardSide): void {
    this.model.update((m) => ({ ...m, side }));
  }

  protected setGrouping(groupBy: CardGrouping): void {
    this.model.update((m) => this.sized({ ...m, groupBy }));
  }

  protected choose(selection: CheckSelection): void {
    this.model.update((m) => ({ ...m, accounts: selection.items, folders: selection.folders }));
  }

  protected tickerOf(id: string): string {
    return this.data.assetOf(id as never).ticker;
  }

  protected addCurrency(id: string): void {
    this.model.update((m) =>
      m.currencies.length >= MaxCurrencies || m.currencies.includes(id)
        ? m
        : { ...m, currencies: [...m.currencies, id] },
    );
  }

  protected removeCurrency(id: string): void {
    this.model.update((m) => ({ ...m, currencies: m.currencies.filter((c) => c !== id) }));
  }

  protected removeLabel(id: string): string {
    const ticker = this.tickerOf(id);
    return $localize`:@@dash.removeCurrency:Remove ${ticker}:ticker:`;
  }

  protected widthText(width: number): string {
    return $localize`:@@dash.widthOption:${width}:width: of 12`;
  }

  protected async done(event: Event): Promise<void> {
    event.preventDefault();
    // A folded section would keep its error out of sight.
    if (this.isRatio()) this.openInvalidSums();
    this.refused.set(this.rangeInvalid());
    if (this.refused()) return;
    await submit(this.form, () => {
      this.ref.close(cardOf(this.model(), this.original));
      return Promise.resolve(undefined);
    });
  }

  private openInvalidSums(): void {
    const ranges = this.panels()
      .filter((p) => p.invalid())
      .map((p) => p.label());
    this.openSums.update((open) => ({
      part:
        open.part || this.form.partName().invalid() || ranges.includes(this.sumTexts.part.panel),
      whole:
        open.whole || this.form.wholeName().invalid() || ranges.includes(this.sumTexts.whole.panel),
    }));
  }
}

function goalError(percent: string) {
  const problem = goalProblem(percent);
  if (!problem) return null;
  const message = ruleText(
    problem === 'required'
      ? { kind: 'required' }
      : problem === 'pattern'
        ? { kind: 'pattern', format: 'percent' }
        : problem === 'min'
          ? { kind: 'min', min: 1 }
          : { kind: 'max', max: MaxGoal },
  );
  return { kind: 'goal', message };
}
