import { Component, computed, effect, input, untracked } from '@angular/core';
import { type FieldTree, FormField } from '@angular/forms/signals';

import { netOf, taxesFor } from '../../../core/deposits/accrual-form';
import { percentText } from '../../../core/deposits/deposit-text';
import { type AmountAsset, scaleFor } from '../../../core/format/amount';
import { Amount } from '../../../ui/amount/amount';
import { Field } from '../../../ui/field/field';

/**
 * The gross of a payment, one amount per tax and the net that reaches the account. The taxes follow the gross by
 * their rates until the person types one of them.
 */
@Component({
  selector: 'ws-received-amounts',
  imports: [Amount, Field, FormField],
  host: { style: 'display: contents' },
  template: `
    <ws-field [label]="label()" for="record-gross" [hint]="hint()" [field]="gross()">
      <div class="amount-field" [class.is-error]="gross()().touched() && gross()().invalid()">
        <input
          class="amount-input"
          id="record-gross"
          inputmode="decimal"
          autocomplete="off"
          placeholder="0,00"
          [formField]="gross()"
        />
        <span class="mono">{{ unit() }}</span>
      </div>
    </ws-field>
    @if (taxes().length) {
      <div class="form-grid">
        @for (tax of taxes(); track $index; let i = $index) {
          <ws-field [label]="taxLabels()[i] ?? ''" [for]="'record-tax-' + i" [field]="tax.amount">
            <div
              class="amount-field"
              [class.is-error]="tax.amount().touched() && tax.amount().invalid()"
            >
              <input
                class="amount-input"
                inputmode="decimal"
                autocomplete="off"
                [id]="'record-tax-' + i"
                [formField]="tax.amount"
                (input)="taxesEdited = true"
              />
              <span class="mono">{{ unit() }}</span>
            </div>
          </ws-field>
        }
      </div>
    }
    <div class="net-box" role="status">
      <span class="form-note">{{ toLabel() }}</span>
      @if (net(); as value) {
        <ws-amount plus class="amt-pos net-figure" [value]="value" [asset]="asset()" />
      } @else {
        <span class="amt-muted net-figure">—</span>
      }
    </div>
  `,
})
export class ReceivedAmounts {
  readonly gross = input.required<FieldTree<string>>();
  readonly taxes = input.required<FieldTree<{ amount: string }[]>>();
  /** The taxes the payment carries, in the order of the amounts; none for a payment without taxes. */
  readonly rates = input.required<readonly { readonly name: string; readonly rate: string }[]>();
  readonly label = input.required<string>();
  readonly hint = input.required<string>();
  readonly asset = input.required<AmountAsset>();
  /** The account the net goes to. */
  readonly account = input.required<string>();

  protected readonly unit = computed(() => this.asset().symbol ?? this.asset().ticker);
  protected readonly taxLabels = computed(() =>
    this.rates().map((t) => `${t.name} ${percentText(t.rate)}`),
  );
  protected readonly toLabel = computed(() => {
    const account = this.account();
    return $localize`:@@deposit.toAccount:To account “${account}:account:”`;
  });
  protected readonly net = computed(() =>
    netOf({ gross: this.gross()().value(), taxes: this.taxes()().value() }),
  );
  protected taxesEdited = false;

  constructor() {
    let seen: string | undefined;
    effect(() => {
      const gross = this.gross()().value();
      const changed = seen !== undefined && gross !== seen;
      seen = gross;
      if (!changed || this.taxesEdited) return;
      untracked(() =>
        this.taxes()().value.set(
          taxesFor(gross, { taxes: this.rates() }, scaleFor(this.asset())).map((t) => ({
            amount: t.amount.replace('.', ','),
          })),
        ),
      );
    });
  }
}
