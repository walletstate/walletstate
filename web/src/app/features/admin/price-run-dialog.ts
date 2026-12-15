import { Component, computed, inject, signal } from '@angular/core';
import { FormField, form, submit, validate } from '@angular/forms/signals';

import { AdminApi, type PriceJobView, type PriceRunView, type RunBody } from '../../api/generated';
import { serverErrors } from '../../core/errors/server-errors';
import { request } from '../../core/http/api-result';
import { Button } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../ui/dialog/dialog';
import { Field, Input } from '../../ui/field/field';
import { Icon } from '../../ui/icon/icon';
import { type SegmentOption, Segmented } from '../../ui/segmented/segmented';
import { daysBefore, daysBetween, dateText, jobText } from './price-job-format';

export interface PriceRunData {
  readonly job: PriceJobView;
  /** Today in the server's market-data zone: the default date and the last one a run can cover. */
  readonly today: string;
}

type RunMode = 'one' | 'range';

interface RunModel {
  mode: RunMode;
  from: string;
  to: string;
}

/** The most days one manual run covers. */
const maxDays = 366;

/** Starts a manual run of a job: one date, or a range for jobs that take one, within the job's history. */
@Component({
  selector: 'ws-price-run-dialog',
  imports: [Button, DialogLayout, Field, FormField, Icon, Input, Segmented],
  template: `
    <form (submit)="start($event)" novalidate>
      <ws-dialog [heading]="heading">
        <div class="page-stack">
          @if (data.job.takesRange) {
            <div class="field">
              <span class="field-label" i18n="@@priceJob.runWhat">What to load</span>
              <ws-segmented
                [options]="modes"
                [value]="model().mode"
                [label]="modeLabel"
                (valueChange)="setMode($event)"
              />
            </div>
          }
          @if (todayOnly) {
            <div class="field">
              <label for="run-today" i18n="@@priceJob.runDate">Date</label>
              <input wsInput id="run-today" disabled [value]="todayText" />
              <p class="field-hint" i18n="@@priceJob.runTodayOnly">
                This source has no price history, so only today's price can be loaded.
              </p>
            </div>
          } @else if (model().mode === 'one') {
            <ws-field
              i18n-label="@@priceJob.runDate"
              label="Date"
              for="run-from"
              [hint]="earliestHint()"
              [field]="form.from"
            >
              <input
                wsInput
                id="run-from"
                type="date"
                [attr.min]="earliest()"
                [attr.max]="today"
                [formField]="form.from"
                [wsInvalid]="form.from().touched() && form.from().invalid()"
              />
            </ws-field>
          } @else {
            <div class="form-grid">
              <ws-field
                i18n-label="@@priceJob.runFrom"
                label="From"
                for="run-from"
                [field]="form.from"
              >
                <input
                  wsInput
                  id="run-from"
                  type="date"
                  [attr.min]="earliest()"
                  [attr.max]="today"
                  [formField]="form.from"
                  [wsInvalid]="form.from().touched() && form.from().invalid()"
                />
              </ws-field>
              <ws-field i18n-label="@@priceJob.runTo" label="To" for="run-to" [field]="form.to">
                <input
                  wsInput
                  id="run-to"
                  type="date"
                  [attr.min]="earliest()"
                  [attr.max]="today"
                  [formField]="form.to"
                  [wsInvalid]="form.to().touched() && form.to().invalid()"
                />
              </ws-field>
            </div>
            <p class="field-hint">{{ rangeHint() }}</p>
          }
          @if (formError(); as message) {
            <p class="form-error" role="alert"><ws-icon name="alert" [size]="16" />{{ message }}</p>
          }
        </div>
        <button
          dialogActions
          wsButton="ghost"
          type="button"
          (click)="ref.close()"
          i18n="@@common.cancel"
        >
          Cancel
        </button>
        <button
          dialogActions
          wsButton="primary"
          type="submit"
          [disabled]="form().submitting()"
          i18n="@@priceJob.run"
        >
          Run
        </button>
      </ws-dialog>
    </form>
  `,
})
export class PriceRunDialog {
  protected readonly ref = inject<DialogRef<PriceRunView>>(DialogRef);
  protected readonly data = inject<PriceRunData>(DIALOG_DATA);
  private readonly api = inject(AdminApi);

  protected readonly today = this.data.today;
  protected readonly todayOnly = this.data.job.historyDays === 0;
  protected readonly todayText = $localize`:@@priceJob.runToday:${dateText(this.today)}:date:, today`;
  protected readonly heading = $localize`:@@priceJob.runHeading:Run “${jobText(this.data.job.key).name}:name:”`;
  protected readonly modeLabel = $localize`:@@priceJob.runWhat:What to load`;
  protected readonly modes: readonly SegmentOption<RunMode>[] = [
    { value: 'one', label: $localize`:@@priceJob.runOne:One date` },
    { value: 'range', label: $localize`:@@priceJob.runRange:Range` },
  ];

  protected readonly model = signal<RunModel>({ mode: 'one', from: this.today, to: this.today });

  /** The earliest date the job reloads, or none when its history is not limited. */
  protected readonly earliest = computed(() => {
    const days = this.data.job.historyDays;
    return days ? daysBefore(this.today, days) : null;
  });
  protected readonly earliestHint = computed(() => {
    const first = this.earliest();
    return first
      ? $localize`:@@priceJob.runEarliest:The earliest date is ${dateText(first)}:date:.`
      : undefined;
  });
  protected readonly rangeHint = computed(() => {
    const first = this.earliest();
    const base = $localize`:@@priceJob.runRangeHint:Loads the price of each day of the range, up to 366 days. Prices already there for these days are updated.`;
    return first
      ? `${base} ${$localize`:@@priceJob.runEarliest:The earliest date is ${dateText(first)}:date:.`}`
      : base;
  });

  protected readonly form = form(this.model, (p) => {
    validate(p.from, ({ value }) => this.dateError(value()));
    validate(p.to, ({ value, valueOf }) => {
      if (valueOf(p.mode) !== 'range') return null;
      const message = this.dateError(value());
      if (message) return message;
      const from = valueOf(p.from);
      if (from && value() < from)
        return {
          kind: 'order',
          message: $localize`:@@priceJob.runOrder:The end date cannot be earlier than the start date.`,
        };
      if (from && daysBetween(from, value()) > maxDays)
        return {
          kind: 'span',
          message: $localize`:@@priceJob.runSpan:A run covers at most 366 days.`,
        };
      return null;
    });
  });

  private dateError(value: string): { kind: string; message: string } | null {
    if (!value)
      return { kind: 'required', message: $localize`:@@priceJob.runRequired:Enter the date.` };
    if (value > this.today)
      return {
        kind: 'future',
        message: $localize`:@@priceJob.runFuture:The date cannot be later than today.`,
      };
    const first = this.earliest();
    if (first && value < first)
      return {
        kind: 'past',
        message: $localize`:@@priceJob.runEarliest:The earliest date is ${dateText(first)}:date:.`,
      };
    return null;
  }

  protected setMode(mode: RunMode): void {
    this.model.update((m) => ({ ...m, mode }));
  }

  protected formError(): string | null {
    return this.form().errors()[0]?.message ?? null;
  }

  protected async start(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.form, async () => {
      const { mode, from, to } = this.model();
      const body: RunBody = this.todayOnly ? {} : { from, to: mode === 'one' ? from : to };
      const r = await request(this.api.startPriceRun(this.data.job.key, body));
      if (r.ok) {
        this.ref.close(r.value);
        return undefined;
      }
      return serverErrors(r.failure, {
        fields: { from: this.form.from, to: mode === 'one' ? this.form.from : this.form.to },
      });
    });
  }
}
