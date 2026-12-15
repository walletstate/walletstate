import { booleanAttribute, Component, computed, input } from '@angular/core';

import { type AmountAsset, formatAmount } from '../../core/format/amount';

/** An amount by the design-system rules; full precision on hover and focus when digits are hidden. */
@Component({
  selector: 'ws-amount',
  template: '{{ sign() }}{{ formatted().shown }}',
  host: {
    class: 'amount',
    '[class.amount-neg]': 'direction() && formatted().negative',
    '[class.amount-pos]': 'direction() && !formatted().negative',
    '[attr.data-full]': 'hidden() ? formatted().full : null',
    '[attr.tabindex]': 'hidden() ? 0 : null',
    '[attr.title]': 'hidden() ? formatted().full : null',
  },
})
export class Amount {
  /** Decimal string as the API returns it. */
  readonly value = input.required<string>();
  readonly asset = input.required<AmountAsset>();
  /** A plus sign before a positive amount, where the direction of a change is the point (postings, registers). */
  readonly plus = input(false, { transform: booleanAttribute });
  /** Colour by sign where the direction is the point (lists of postings, totals). */
  readonly direction = input(false, { transform: booleanAttribute });
  /** False for a value the app computed (worth, folder sum, net worth): it has no hidden digits to show on demand. */
  readonly exact = input(true, { transform: booleanAttribute });

  /** An amount per unit (a distribution, a coupon): every stored digit, none hidden. */
  readonly perUnit = input(false, { transform: booleanAttribute });

  protected readonly formatted = computed(() =>
    formatAmount(this.value(), this.asset(), { perUnit: this.perUnit() }),
  );
  protected readonly sign = computed(() =>
    this.plus() && !this.formatted().negative && !/^[-+]?0*\.?0*$/.test(this.value().trim())
      ? '+'
      : '',
  );
  protected readonly hidden = computed(
    () => this.exact() && this.formatted().full !== this.formatted().shown,
  );
}
