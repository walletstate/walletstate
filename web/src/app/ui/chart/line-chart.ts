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

import type { SeriesStep } from '../../api/generated';
import { spanText } from '../../core/analytics/span-text';
import type { AmountAsset } from '../../core/format/amount';
import { Amount } from '../amount/amount';
import { Button, IconButton } from '../button/button';
import { Icon } from '../icon/icon';
import { DefaultCardHeight, DefaultWidth, measuredBox, movedMark, plotX } from './chart-support';
import { axisText, byStep, manyYears, rowText, stepName, whenText } from './chart-text';
import { lineLayout, position } from './scale';

/** The value at the end of the days `from`..`to`, as a decimal string. */
export interface LinePoint {
  readonly from: string;
  readonly to: string;
  /** False while the step is cut by the period or not over yet. */
  readonly complete: boolean;
  readonly total: string;
  /** Short texts about the point that the readout and the table show beside its dates. */
  readonly notes?: readonly string[];
}

/**
 * A value over time as a line with its area: one point at the end of each step, standing at the step's label, and the
 * opening value (before the first step) at the start edge. Marking, keyboard, readout and table work as in
 * `ws-bar-chart`; a summary of the line goes into `chartValue`, controls into `chartControls`, a note into `chartFoot`.
 * `framed` false is the chart of a card, as in `ws-bar-chart`.
 */
@Component({
  selector: 'ws-line-chart',
  imports: [Amount, Button, Icon, IconButton, NgTemplateOutlet],
  templateUrl: './line-chart.html',
  host: {
    '[class.card]': 'framed()',
    '[class.chart-card]': 'framed()',
    '[class.dash-chart]': '!framed()',
  },
})
export class LineChart {
  readonly heading = input.required<string>();
  readonly points = input.required<readonly LinePoint[]>();
  /** The value before the first step, when it is known. */
  readonly opening = input<string | null>(null);
  readonly step = input.required<SeriesStep>();
  readonly asset = input.required<AmountAsset>();
  /** What the accessible name of the plot adds, such as the prices the figures are by. */
  readonly qualifier = input('');
  /** The marked point's index; nothing is marked until the person points at one. */
  readonly marked = model<number | null>(null);
  /** The chart draws its own heading and frame; a card gives it neither. */
  readonly framed = input(true, { transform: booleanAttribute });

  private readonly plot = viewChild<ElementRef<HTMLElement>>('plot');
  private readonly measured = measuredBox(() => this.plot());
  private readonly pinned = signal<number | null>(null);
  /** Shows the figures as a table; the screen may hold the choice, so it stays when the data is reloaded. */
  readonly table = model(false);
  /** Nothing to draw yet or any more: the projected `[chartBlank]` takes the place of the figures, the head stays. */
  readonly blank = input(false);

  protected readonly width = computed(() => this.measured().width || DefaultWidth);
  protected readonly height = computed(() =>
    this.framed() ? (this.width() < 500 ? 240 : 320) : this.measured().height || DefaultCardHeight,
  );

  private readonly spans = computed(() => this.points().map((p) => ({ from: p.from, to: p.to })));
  protected readonly layout = computed(() => {
    const spans = this.spans();
    const many = manyYears(spans);
    const opening = this.opening();
    return lineLayout(
      this.width(),
      this.height(),
      spans.map((span, i) => axisText(this.step(), span, many, i === 0)),
      opening === null ? null : position(opening),
      this.points().map((p) => position(p.total)),
      this.marked(),
    );
  });

  protected readonly name = computed(() => {
    const spans = this.spans();
    const first = spans[0];
    const last = spans[spans.length - 1];
    const range = first && last ? spanText({ from: first.from, to: last.to }) : '';
    const what = [this.heading(), byStep(this.step()), this.qualifier()].filter(Boolean).join(' ');
    return `${what}, ${range}`;
  });

  protected readonly current = computed(() => {
    const index = this.marked();
    const point = index === null ? undefined : this.points()[index];
    return point
      ? {
          when: whenText({ from: point.to, to: point.to }),
          partial: !point.complete,
          notes: point.notes ?? [],
          total: point.total,
        }
      : null;
  });
  protected readonly rows = computed(() =>
    this.points().map((p) => ({
      when: rowText(this.step(), p),
      partial: !p.complete,
      notes: p.notes ?? [],
      total: p.total,
    })),
  );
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
