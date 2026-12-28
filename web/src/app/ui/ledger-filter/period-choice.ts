import { Component, computed, input, linkedSignal, output, signal } from '@angular/core';

import { periodName } from '../../core/ledger-filter/ledger-chips';
import { type PeriodPreset, PeriodPresets } from '../../core/ledger-filter/ledger-filter';
import { Input } from '../field/field';

let nextId = 0;

/** The period the panel holds: a preset, or a range of `YYYY-MM-DD` dates open at either end, or none. */
export interface PeriodValue {
  readonly period: PeriodPreset | null;
  readonly from: string | null;
  readonly to: string | null;
}

/**
 * «Період»: the presets and «Свій період», which opens two date fields. A range whose start is after its end is not
 * reported; the field says so.
 */
@Component({
  selector: 'ws-period-choice',
  imports: [Input],
  template: `
    <div
      class="period-choice"
      role="group"
      i18n-aria-label="@@ledgerFilter.section.period"
      aria-label="Period"
    >
      @if (noneLabel(); as none) {
        <button
          type="button"
          class="period-opt"
          [attr.aria-pressed]="period() === null && !custom()"
          (click)="pickNone()"
        >
          {{ none }}
        </button>
      }
      @for (preset of presets; track preset) {
        <button
          type="button"
          class="period-opt"
          [attr.aria-pressed]="period() === preset"
          (click)="pick(preset)"
        >
          {{ name(preset) }}
        </button>
      }
      <button
        type="button"
        class="period-opt"
        [attr.aria-pressed]="custom()"
        (click)="pickCustom()"
        i18n="@@ledgerFilter.period.custom"
      >
        Custom period
      </button>
    </div>
    @if (custom()) {
      <div class="period-dates">
        <div class="field">
          <label class="form-note" [for]="fromId" i18n="@@ledgerFilter.period.from">From</label>
          <input
            [id]="fromId"
            wsInput
            type="date"
            [wsInvalid]="outOfOrder()"
            [value]="from() ?? ''"
            (change)="setFrom($any($event.target).value)"
          />
        </div>
        <div class="field">
          <label class="form-note" [for]="toId" i18n="@@ledgerFilter.period.to">To</label>
          <input
            [id]="toId"
            wsInput
            type="date"
            [wsInvalid]="outOfOrder()"
            [value]="to() ?? ''"
            (change)="setTo($any($event.target).value)"
          />
        </div>
      </div>
      @if (outOfOrder()) {
        <span class="field-error" role="alert" i18n="@@ledgerFilter.period.order"
          >The start is after the end</span
        >
      }
    }
  `,
  host: { style: 'display: contents' },
})
export class PeriodChoice {
  readonly period = input<PeriodPreset | null>(null);
  readonly from = input<string | null>(null);
  readonly to = input<string | null>(null);
  /** A first option that chooses no period, where a screen offers one. */
  readonly noneLabel = input<string | null>(null);
  readonly changed = output<PeriodValue>();

  private readonly uid = nextId++;
  protected readonly fromId = `period-from-${this.uid}`;
  protected readonly toId = `period-to-${this.uid}`;
  protected readonly presets = PeriodPresets;
  /** «Свій період» was picked and no range is typed yet. */
  private readonly picked = signal(false);
  protected readonly outOfOrder = linkedSignal<unknown, boolean>({
    source: () => [this.period(), this.from(), this.to()],
    computation: () => false,
  });
  /** The typed start is after the end; it is not reported then. */
  readonly invalid = this.outOfOrder.asReadonly();
  protected readonly custom = computed(
    () => this.period() === null && (this.picked() || this.from() !== null || this.to() !== null),
  );

  protected name(preset: PeriodPreset): string {
    return periodName(preset);
  }

  protected pick(period: PeriodPreset): void {
    this.picked.set(false);
    this.outOfOrder.set(false);
    this.changed.emit({ period, from: null, to: null });
  }

  /** Forgets «Custom period» picked with no date typed yet. */
  clear(): void {
    this.picked.set(false);
    this.outOfOrder.set(false);
  }

  protected pickNone(): void {
    this.clear();
    this.changed.emit({ period: null, from: null, to: null });
  }

  protected pickCustom(): void {
    if (this.custom()) return;
    this.picked.set(true);
    this.changed.emit({ period: null, from: null, to: null });
  }

  protected setFrom(value: string): void {
    this.range(value || null, this.to());
  }

  protected setTo(value: string): void {
    this.range(this.from(), value || null);
  }

  private range(from: string | null, to: string | null): void {
    const wrong = from !== null && to !== null && from > to;
    this.outOfOrder.set(wrong);
    if (!wrong) this.changed.emit({ period: null, from, to });
  }
}
