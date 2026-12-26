import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  ElementRef,
  booleanAttribute,
  computed,
  effect,
  input,
  model,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import type { SeriesStep, TrendShow } from '../../api/generated';
import { addAmounts, negateAmount, signOf, sumAmounts } from '../../core/entries/decimal';
import type { AmountAsset } from '../../core/format/amount';
import { Amount } from '../amount/amount';
import { Button, IconButton } from '../button/button';
import { Icon } from '../icon/icon';
import { DefaultCardHeight, DefaultWidth, measuredBox, movedMark, plotX } from './chart-support';
import { axisText, byStep, manyYears, rowText, stepName, whenText } from './chart-text';
import { barsLayout, position } from './scale';
import { spanText } from '../../core/analytics/span-text';

/** A pair of bars: what came in and what went out over the days `from`..`to`, as decimal strings. */
export interface BarPoint {
  readonly from: string;
  readonly to: string;
  /** False while the step is cut by the period or not over yet. */
  readonly complete: boolean;
  readonly income: string;
  readonly expenses: string;
  /** A short text about the point that the readout and the table show beside its dates. */
  readonly note?: string | null;
}

/**
 * Income and expenses over time as pairs of bars, with the dates and exact amounts of a marked point above the chart
 * (hover, tap, arrow keys, `Home`, `End`) and the same figures as a table. It knows nothing of the screen it is on:
 * the points, their step and the asset to format the amounts in are all it takes. Controls of the screen go into the
 * head (`chartControls`), a note under the chart into `chartFoot`.
 *
 * `framed` false is the chart of a card: no heading and no frame (the heading names the plot for a reader), the table
 * button is an icon beside the readout, and the plot is as tall as the space its container leaves it. `show` draws
 * one side alone, one bar per step with no result, or the result alone, whose table still has both sides.
 */
@Component({
  selector: 'ws-bar-chart',
  imports: [Amount, Button, Icon, IconButton, NgTemplateOutlet],
  templateUrl: './bar-chart.html',
  host: {
    '[class.card]': 'framed()',
    '[class.chart-card]': 'framed()',
    '[class.dash-chart]': '!framed()',
  },
})
export class BarChart {
  readonly heading = input.required<string>();
  readonly points = input.required<readonly BarPoint[]>();
  readonly step = input.required<SeriesStep>();
  readonly asset = input.required<AmountAsset>();
  /** The marked point's index; nothing is marked until the person points at one. */
  readonly marked = model<number | null>(null);
  /** The chart draws its own heading and frame; a card gives it neither. */
  readonly framed = input(true, { transform: booleanAttribute });
  /** Both sides as pairs of bars, one of them, or their result. */
  readonly show = input<TrendShow>('Both');

  private readonly plot = viewChild<ElementRef<HTMLElement>>('plot');
  private readonly measured = measuredBox(() => this.plot());
  private readonly pinned = signal<number | null>(null);
  /** Shows the figures as a table; the screen may hold the choice, so it stays when the data is reloaded. */
  readonly table = model(false);
  /** Nothing to draw yet or any more: the projected `[chartBlank]` takes the place of the figures, the head stays. */
  readonly blank = input(false);

  protected readonly width = computed(() => this.measured().width || DefaultWidth);
  protected readonly height = computed(() =>
    this.framed() ? (this.width() < 500 ? 220 : 260) : this.measured().height || DefaultCardHeight,
  );
  protected readonly both = computed(() => this.show() === 'Both');
  protected readonly withIncome = computed(() => this.both() || this.show() === 'Income');
  protected readonly withExpenses = computed(() => this.both() || this.show() === 'Expenses');
  protected readonly onlyResult = computed(() => this.show() === 'Result');
  /** The columns of the table: the result stands beside what it is made of. */
  protected readonly listsIncome = computed(() => this.show() !== 'Expenses');
  protected readonly listsExpenses = computed(() => this.show() !== 'Income');
  protected readonly listsResult = computed(() => this.both() || this.onlyResult());

  private readonly spans = computed(() => this.points().map((p) => ({ from: p.from, to: p.to })));
  protected readonly layout = computed(() => {
    const spans = this.spans();
    const many = manyYears(spans);
    return barsLayout(
      this.width(),
      this.height(),
      spans.map((span, i) => axisText(this.step(), span, many, i === 0)),
      this.points().map((p) => [position(p.income), position(p.expenses)] as const),
      this.marked(),
      this.show(),
    );
  });

  protected readonly name = computed(() => {
    const spans = this.spans();
    const first = spans[0];
    const last = spans[spans.length - 1];
    const range = first && last ? spanText({ from: first.from, to: last.to }) : '';
    return `${this.heading()} ${byStep(this.step())}, ${range}`;
  });

  protected readonly current = computed(() => {
    const index = this.marked();
    const point = index === null ? undefined : this.points()[index];
    if (!point) return null;
    const result = addAmounts(point.income, negateAmount(point.expenses));
    return {
      when: whenText(point),
      partial: !point.complete,
      note: point.note ?? null,
      income: point.income,
      expenses: point.expenses,
      result,
      gain: signOf(result) > 0,
    };
  });

  protected readonly rows = computed(() =>
    this.points().map((p) => {
      const result = addAmounts(p.income, negateAmount(p.expenses));
      return {
        when: rowText(this.step(), p),
        partial: !p.complete,
        note: p.note ?? null,
        income: p.income,
        expenses: p.expenses,
        result,
        gain: signOf(result) > 0,
      };
    }),
  );
  protected readonly total = computed(() => {
    const income = sumAmounts(this.points().map((p) => p.income));
    const expenses = sumAmounts(this.points().map((p) => p.expenses));
    const result = addAmounts(income, negateAmount(expenses));
    return { income, expenses, result, gain: signOf(result) > 0 };
  });
  protected readonly hasPartial = computed(() => this.points().some((p) => !p.complete));
  protected readonly stepHeading = computed(() => stepName(this.step()));
  protected readonly toggleLabel = computed(() =>
    this.table()
      ? $localize`:@@chart.showChart:Show as chart`
      : $localize`:@@chart.showTable:Show as table`,
  );

  constructor() {
    effect(() => {
      const count = this.points().length;
      untracked(() => {
        if ((this.marked() ?? -1) >= count) this.setMark(null, true);
      });
    });
  }

  protected toggleTable(): void {
    this.table.update((shown) => !shown);
  }

  protected setMark(index: number | null, pin = false): void {
    if (pin) this.pinned.set(index);
    this.marked.set(index);
  }

  protected press(event: KeyboardEvent): void {
    const next = movedMark(event.key, this.marked(), this.points().length);
    if (next === undefined) return;
    event.preventDefault();
    this.setMark(next, true);
  }

  protected focusPlot(): void {
    const count = this.points().length;
    if (this.marked() === null && count > 0) this.setMark(count - 1, true);
  }

  protected hover(event: PointerEvent): void {
    if (event.pointerType === 'touch' || this.points().length === 0) return;
    this.setMark(this.layout().at(this.at(event)));
  }

  protected leave(): void {
    this.marked.set(this.pinned());
  }

  protected tap(event: MouseEvent): void {
    if (this.points().length === 0) return;
    this.setMark(this.layout().at(this.at(event)), true);
  }

  private at(event: MouseEvent): number {
    const plot = this.plot()?.nativeElement;
    return plot ? plotX(event, plot, this.width()) : 0;
  }
}
