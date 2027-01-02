import {
  Component,
  type WritableSignal,
  computed,
  inject,
  input,
  model,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { type FieldTree, FormField } from '@angular/forms/signals';

import type { CardSide, RatioShow } from '../../api/generated';
import { missingValues, withoutValue } from '../../core/ledger-filter/ledger-chips';
import type { LedgerDimension, LedgerFilter } from '../../core/ledger-filter/ledger-filter';
import { Button } from '../../ui/button/button';
import { Field, Input, Select } from '../../ui/field/field';
import { Icon } from '../../ui/icon/icon';
import { LedgerFilterPanel } from '../../ui/ledger-filter/ledger-filter';
import { PeriodChoice, type PeriodValue } from '../../ui/ledger-filter/period-choice';
import { Segmented } from '../../ui/segmented/segmented';
import { ActiveFilters } from '../../ui/tag-filter/active-filters';
import { CardData } from './card-data';
import { type EditorModel, sumFilter, withSet, withSumFilter } from './card-editor-model';
import { narrowingText } from './cards/filter';
import {
  leavesOwnOut,
  narrowedBySubjects,
  onlyBySubjects,
  ratioSumName,
} from './cards/ratio/ratio';
import { type RatioSet, ratioSets } from './cards/ratio/sets';
import { categorySides } from './category-sides';

type Sum = 'part' | 'whole';
export type SumFlags = Readonly<Record<Sum, boolean>>;

/** The settings of «Співвідношення»: the ready sets, the period, the two sums and the goal; the currency is projected. */
@Component({
  selector: 'ws-card-ratio-fields',
  imports: [
    ActiveFilters,
    Button,
    Field,
    FormField,
    Icon,
    Input,
    LedgerFilterPanel,
    PeriodChoice,
    Segmented,
    Select,
  ],
  templateUrl: './card-ratio-fields.html',
  host: { style: 'display: contents' },
})
export class CardRatioFields {
  private readonly data = inject(CardData);

  /** The editor's own model, so what is typed and what is chosen here change one value. */
  readonly editor = input.required<WritableSignal<EditorModel>>();
  protected readonly model = computed(() => this.editor()());
  readonly form = input.required<FieldTree<EditorModel>>();
  /** The sums whose sections are unfolded. */
  readonly openSums = model.required<SumFlags>();
  /** A section that was folded keeps its panel, with what is typed in it and not applied. */
  readonly foldedSums = model.required<SumFlags>();
  /** The card was not saved because of a range of dates or amounts. */
  readonly refused = input(false);

  /** Asks the panel of the first sum to open its «Об'єкти». */
  protected readonly revealed = signal<{ dimension: 'subjects'; turn: number } | null>(null);
  protected readonly ledgerReady = computed(() => this.data.ledger.status() === 'ready');
  protected readonly trees = this.data.ledger.trees;
  private readonly panels = viewChildren(LedgerFilterPanel);
  private readonly period = viewChild(PeriodChoice);
  readonly rangeInvalid = computed(
    () => this.panels().some((p) => p.invalid()) || !!this.period()?.invalid(),
  );

  protected readonly ratioSets = ratioSets;
  protected readonly setsLabel = $localize`:@@dash.ratio.sets:Ready sets`;
  protected readonly sums = ['part', 'whole'] as const;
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
    const { income, expenses } = categorySides(filter, this.data);
    if (income === expenses) return null;
    if (show === 'Result') return income ? 'noExpenses' : 'noIncome';
    if (show === 'Income') return expenses ? 'onlyExpenses' : null;
    return income ? 'onlyIncome' : null;
  }

  protected chooseSet(set: RatioSet): void {
    this.editor().update((m) => withSet(m, set));
  }

  protected setPeriod(value: PeriodValue): void {
    this.editor().update((m) => ({ ...m, filter: { ...m.filter, ...value }, periodAdded: false }));
  }

  protected toggleSum(sum: Sum): void {
    this.foldedSums.update((folded) => ({ ...folded, [sum]: true }));
    this.openSums.update((open) => ({ ...open, [sum]: !open[sum] }));
  }

  protected setSumShow(sum: Sum, show: RatioShow): void {
    this.editor().update((m) =>
      sum === 'part' ? { ...m, partShow: show } : { ...m, wholeShow: show as CardSide },
    );
  }

  protected setSumFilter(sum: Sum, filter: LedgerFilter): void {
    this.editor().update((m) => withSumFilter(m, sum, filter));
  }

  protected removeSumMissing(sum: Sum, chipId?: string): void {
    const ids = chipId ? [chipId] : this.sumViews()[sum].missing.map((c) => c.id);
    this.setSumFilter(sum, ids.reduce(withoutValue, sumFilter(this.model(), sum)));
  }

  protected setWithoutOwn(withoutOwn: boolean): void {
    this.editor().update((m) => ({ ...m, withoutOwn }));
  }

  protected askSubjects(): void {
    this.openSums.update((open) => ({ ...open, part: true }));
    this.revealed.update((r) => ({ dimension: 'subjects', turn: (r?.turn ?? 0) + 1 }));
  }

  /** A folded section would keep its error out of sight. */
  openInvalid(): void {
    const form = this.form();
    const ranges = this.panels()
      .filter((p) => p.invalid())
      .map((p) => p.label());
    this.openSums.update((open) => ({
      part: open.part || form.partName().invalid() || ranges.includes(this.sumTexts.part.panel),
      whole: open.whole || form.wholeName().invalid() || ranges.includes(this.sumTexts.whole.panel),
    }));
  }
}
