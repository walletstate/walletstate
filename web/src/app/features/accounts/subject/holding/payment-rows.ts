import { NgTemplateOutlet } from '@angular/common';
import { Component, booleanAttribute, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import type { HoldingPayment, PaymentPart } from '../../../../api/generated';
import { dayMonth, shortDate } from '../../../../core/deposits/deposit-text';
import { signOf, sumAmounts } from '../../../../core/entries/decimal';
import { EntryLookups } from '../../../../core/entries/entry-lookups';
import { formatAmount } from '../../../../core/format/amount';
import {
  dueNet,
  dueParts,
  dueUnits,
  partActions,
  singleDuePart,
  singlePart,
} from '../../../../core/holdings/holding-parts';
import {
  paymentKindText,
  paymentTypeText,
  unitsNumber,
  unitsText,
} from '../../../../core/holdings/holding-text';
import { Amount } from '../../../../ui/amount/amount';
import { Button } from '../../../../ui/button/button';
import { Icon } from '../../../../ui/icon/icon';
import { PartActions, type PartHolding } from './part-actions';

/**
 * One payment of a holding's schedule as rows: a payment with one part keeps one row with that part's actions; one with
 * several parts expands into a row per holding account. `schedule` is the subject page's grid, `due` the «До запису» list
 * (the payment's date, its subject, and only the sums of the parts still due); phones get cards.
 */
@Component({
  selector: 'ws-payment-rows',
  imports: [Amount, Button, Icon, NgTemplateOutlet, RouterLink],
  templateUrl: './payment-rows.html',
})
export class PaymentRows {
  readonly payment = input.required<HoldingPayment>();
  readonly holding = input.required<PartHolding>();
  readonly layout = input<'schedule' | 'due'>('schedule');
  readonly phone = input(false, { transform: booleanAttribute });

  private readonly lookups = inject(EntryLookups);
  private readonly actions = inject(PartActions);
  private readonly toggled = signal<boolean | null>(null);

  protected readonly asset = computed(() => this.lookups.assetOf(this.payment().asset));
  protected readonly single = computed(() =>
    this.layout() === 'due' ? singleDuePart(this.payment()) : singlePart(this.payment()),
  );
  protected readonly due = computed(() => this.payment().status === 'Due');
  protected readonly dueOnly = computed(() => this.layout() === 'due');
  /** A payment with parts to close opens by default; the others stay folded until opened. */
  protected readonly open = computed(() => this.toggled() ?? this.due());
  /** «До запису» sums only the parts still due. */
  protected readonly net = computed(() =>
    this.dueOnly() ? dueNet(this.payment()) : this.payment().net,
  );
  protected readonly units = computed(() =>
    this.dueOnly() ? dueUnits(this.payment()) : this.payment().units,
  );
  protected readonly dueCount = computed(() => dueParts(this.payment()).length);
  protected readonly shownParts = computed(() =>
    this.dueOnly() ? dueParts(this.payment()) : this.payment().parts,
  );
  protected readonly muted = computed(() => this.payment().status === 'Upcoming');
  protected readonly title = computed(
    () => `${shortDate(this.payment().date)} · ${paymentTypeText(this.payment().type)}`,
  );
  protected readonly kind = computed(() => paymentKindText(this.payment().type));
  protected readonly date = computed(() => shortDate(this.payment().date));
  protected readonly unitsNumber = unitsNumber;
  protected readonly unitsText = unitsText;
  protected readonly partsOf = partActions;

  /** «82,85 ₴ / шт.» and the record date: what is known of the payment itself. */
  protected readonly note = computed(() => {
    const p = this.payment();
    const per = p.perUnit
      ? formatAmount(p.perUnit, this.asset(), { perUnit: p.type !== 'Redemption' }).shown
      : '';
    const record = p.recordDate ? dayMonth(p.recordDate) : '';
    return [
      record ? $localize`:@@holding.recordOn:record ${record}:date:` : '',
      per
        ? `${per}${p.type === 'Redemption' ? '' : ' / ' + $localize`:@@holding.perUnitShort:unit`}`
        : '',
    ]
      .filter(Boolean)
      .join(' · ');
  });

  protected toggle(): void {
    this.toggled.set(!this.open());
  }

  protected nameOf(part: PaymentPart): string {
    return this.lookups.nameOf(part.account);
  }

  protected payoutName(part: PaymentPart): string {
    return part.payoutAccount ? this.lookups.nameOf(part.payoutAccount) : '';
  }

  /** The taxes of the payment's due parts, to show «gross minus taxes» when there are any. */
  protected taxes(): string {
    return sumAmounts(
      (this.dueOnly() ? dueParts(this.payment()) : this.payment().parts).flatMap((p) => p.taxes),
    );
  }

  protected taxed(): boolean {
    return signOf(this.taxes()) > 0;
  }

  protected gross(): string {
    return sumAmounts(
      (this.dueOnly() ? dueParts(this.payment()) : this.payment().parts).map((p) => p.gross),
    );
  }

  protected record(part: PaymentPart): void {
    this.actions.record(this.holding(), this.payment(), part);
  }

  protected link(part: PaymentPart): void {
    this.actions.link(this.holding(), this.payment(), part);
  }

  protected payout(): void {
    this.actions.payout(this.holding());
  }

  protected skip(part: PaymentPart): void {
    void this.actions.skip(this.holding(), this.payment(), part);
  }

  protected reopen(part: PaymentPart): void {
    void this.actions.reopen(this.holding(), this.payment(), part);
  }
}
