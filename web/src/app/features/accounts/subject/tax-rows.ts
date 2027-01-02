import { Component, computed, input } from '@angular/core';
import { type FieldTree, FormField } from '@angular/forms/signals';

import { MaxTaxes, type TaxModel } from '../../../core/deposits/deposit-form';
import type { AccountChoice } from '../../../core/entries/entry-lookups';
import { Button, IconButton } from '../../../ui/button/button';
import { Input, Select } from '../../../ui/field/field';
import { Icon } from '../../../ui/icon/icon';

/** The taxes withheld from a payment: a name, a rate and an expense category each. Hints go inside the element. */
@Component({
  selector: 'ws-tax-rows',
  imports: [Button, FormField, Icon, IconButton, Input, Select],
  host: { style: 'display: contents' },
  template: `
    <fieldset class="pair-rows">
      <legend i18n="@@deposit.taxes">Taxes withheld</legend>
      @if (rows().length) {
        <div class="tax-row grid-head" aria-hidden="true">
          <span i18n="@@deposit.taxName">Name</span>
          <span i18n="@@deposit.taxRate">Rate, %</span>
          <span i18n="@@deposit.taxCategory">Expense category</span>
          <span></span>
        </div>
      }
      @for (tax of rows(); track tax; let i = $index) {
        <div class="tax-row">
          <div class="field">
            <input
              wsInput
              autocomplete="off"
              [attr.aria-label]="label('name', i + 1)"
              [formField]="tax.name"
              [wsInvalid]="tax.name().touched() && tax.name().invalid()"
            />
            @if (tax.name().touched() && tax.name().errors()[0]; as e) {
              <span class="field-error" role="alert">{{ e.message }}</span>
            }
          </div>
          <div class="field">
            <input
              wsInput
              inputmode="decimal"
              autocomplete="off"
              [attr.aria-label]="label('rate', i + 1)"
              [formField]="tax.rate"
              [wsInvalid]="tax.rate().touched() && tax.rate().invalid()"
            />
            @if (tax.rate().touched() && tax.rate().errors()[0]; as e) {
              <span class="field-error" role="alert">{{ e.message }}</span>
            }
          </div>
          <div class="field">
            <select
              wsSelect
              [attr.aria-label]="label('account', i + 1)"
              [formField]="tax.account"
              [wsInvalid]="tax.account().touched() && tax.account().invalid()"
            >
              <option value="" i18n="@@subject.choose">Choose…</option>
              @for (o of categories(); track o.id) {
                <option [value]="o.id">{{ o.label }}</option>
              }
            </select>
            @if (tax.account().touched() && tax.account().errors()[0]; as e) {
              <span class="field-error" role="alert">{{ e.message }}</span>
            }
          </div>
          <button type="button" wsIconButton [label]="label('remove', i + 1)" (click)="remove(i)">
            <ws-icon name="x" [size]="16" />
          </button>
        </div>
      }
      @if (!full()) {
        <button type="button" wsButton="ghost" size="sm" (click)="add()">
          <ws-icon name="plus" [size]="14" [stroke]="2" />
          <span i18n="@@deposit.addTax">Tax</span>
        </button>
      }
      <ng-content />
    </fieldset>
  `,
})
export class TaxRows {
  readonly rows = input.required<FieldTree<TaxModel[]>>();
  readonly categories = input.required<readonly AccountChoice[]>();

  protected readonly full = computed(() => this.rows().length >= MaxTaxes);

  protected add(): void {
    if (!this.full())
      this.rows()().value.update((rows) => [...rows, { name: '', rate: '', account: '' }]);
  }

  protected remove(index: number): void {
    this.rows()().value.update((rows) => rows.filter((_, i) => i !== index));
  }

  protected label(kind: 'name' | 'rate' | 'account' | 'remove', n: number): string {
    switch (kind) {
      case 'name':
        return $localize`:@@deposit.taxNameN:Tax ${n}:n: name`;
      case 'rate':
        return $localize`:@@deposit.taxRateN:Tax ${n}:n: rate`;
      case 'account':
        return $localize`:@@deposit.taxCategoryN:Tax ${n}:n: category`;
      case 'remove':
        return $localize`:@@deposit.taxRemoveN:Remove tax ${n}:n:`;
    }
  }
}
