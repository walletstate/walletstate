import { Component, input, linkedSignal, output } from '@angular/core';

import { addAmounts, negateAmount, signOf, toInput } from '../../core/entries/decimal';
import { readAmountBound } from '../../core/ledger-filter/ledger-filter';
import { Input } from '../field/field';
import { debounced } from './debounce';

let nextId = 0;

/** The bounds of the amount (absolute, per posting) as decimal strings; either may be open. */
export interface AmountBounds {
  readonly min: string | null;
  readonly max: string | null;
}

/**
 * «Сума»: «від» and «до». Typing applies 300 ms after it stops (or at once on leaving the field); a value that is no
 * amount, or a «від» above the «до», is not reported and the fields say so.
 */
@Component({
  selector: 'ws-amount-range',
  imports: [Input],
  template: `
    <div class="amount-range">
      <div class="field">
        <label class="form-note" [for]="minId" i18n="@@ledgerFilter.amount.min">from</label>
        <input
          [id]="minId"
          wsInput
          class="mono"
          inputmode="decimal"
          autocomplete="off"
          i18n-aria-label="@@ledgerFilter.amount.minLabel"
          aria-label="Amount from"
          [wsInvalid]="wrong()"
          [attr.aria-invalid]="wrong()"
          [value]="minText()"
          (input)="typeMin($any($event.target).value)"
          (change)="commit.flush()"
        />
      </div>
      <div class="field">
        <label class="form-note" [for]="maxId" i18n="@@ledgerFilter.amount.max">to</label>
        <input
          [id]="maxId"
          wsInput
          class="mono"
          inputmode="decimal"
          autocomplete="off"
          i18n-aria-label="@@ledgerFilter.amount.maxLabel"
          aria-label="Amount to"
          [wsInvalid]="wrong()"
          [attr.aria-invalid]="wrong()"
          [value]="maxText()"
          (input)="typeMax($any($event.target).value)"
          (change)="commit.flush()"
        />
      </div>
    </div>
    @if (wrong()) {
      <span class="field-error" role="alert" i18n="@@ledgerFilter.amount.invalid"
        >Enter an amount; «from» must not be above «to»</span
      >
    }
  `,
  host: { style: 'display: contents' },
})
export class AmountRange {
  readonly min = input<string | null>(null);
  readonly max = input<string | null>(null);
  readonly changed = output<AmountBounds>();

  private readonly uid = nextId++;
  protected readonly minId = `amount-min-${this.uid}`;
  protected readonly maxId = `amount-max-${this.uid}`;
  protected readonly minText = this.typed(() => this.min());
  protected readonly maxText = this.typed(() => this.max());
  protected readonly wrong = linkedSignal<unknown, boolean>({
    source: () => [this.min(), this.max()],
    computation: () => false,
  });
  /** What is typed is no amount, or «from» is above «to»; it is not reported then. */
  readonly invalid = this.wrong.asReadonly();
  protected readonly commit = debounced(() => this.apply());

  protected typeMin(text: string): void {
    this.minText.set(text);
    this.commit.call();
  }

  protected typeMax(text: string): void {
    this.maxText.set(text);
    this.commit.call();
  }

  private apply(): void {
    const min = this.bound(this.minText());
    const max = this.bound(this.maxText());
    const wrong =
      min === undefined ||
      max === undefined ||
      (min !== null && max !== null && signOf(addAmounts(min, negateAmount(max))) > 0);
    this.wrong.set(wrong);
    if (!wrong) this.changed.emit({ min, max });
  }

  /** The text of a field: what was typed while it still reads as the bound, else the bound as it is written. */
  private typed(bound: () => string | null) {
    return linkedSignal<string | null, string>({
      source: bound,
      computation: (value, previous) =>
        previous && this.bound(previous.value) === value ? previous.value : toInput(value ?? ''),
    });
  }

  /** The typed bound: `null` when empty, `undefined` when it is no amount. A trailing separator is still being typed. */
  private bound(text: string): string | null | undefined {
    const typed = text.trim().replace(/[.,]$/, '');
    if (typed === '') return null;
    return readAmountBound(typed) ?? undefined;
  }
}
