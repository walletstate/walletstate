import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { type FieldTree, FormField, submit } from '@angular/forms/signals';

import type {
  HoldingPayment,
  HoldingPaymentAmountsInvalid,
  HoldingReinvestInvalid,
  HoldingSettings,
  PaymentPart,
  RecordHoldingPaymentError,
  SubjectView,
} from '../../../../api/generated';
import { dayMonth, percentText, shortDate } from '../../../../core/deposits/deposit-text';
import { addAmounts, negateAmount, signOf } from '../../../../core/entries/decimal';
import { EntriesStore } from '../../../../core/entries/entries-store';
import { EntryLookups } from '../../../../core/entries/entry-lookups';
import { serverErrors } from '../../../../core/errors/server-errors';
import { formatAmount, scaleFor } from '../../../../core/format/amount';
import {
  type HoldingRecordModel,
  blankPayment,
  canReinvest,
  costOf,
  netOfRecord,
  paymentBody,
  pricePerUnit,
  recordForm,
  taxesForGross,
} from '../../../../core/holdings/holding-form';
import { unitsText } from '../../../../core/holdings/holding-text';
import { HoldingsStore } from '../../../../core/holdings/holdings-store';
import type { ApiFailure } from '../../../../core/http/api-failure';
import { Amount } from '../../../../ui/amount/amount';
import { Button } from '../../../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../../../ui/dialog/dialog';
import { Field, Input, Select } from '../../../../ui/field/field';
import { Icon } from '../../../../ui/icon/icon';
import { Switch } from '../../../../ui/switch/switch';
import { Toasts } from '../../../../ui/toast/toast';

export interface HoldingRecordData {
  readonly subject: SubjectView;
  readonly settings: HoldingSettings;
  readonly payment: HoldingPayment;
  /** The part to record: one holding account's share of the payment. */
  readonly part: PaymentPart;
}

/** Failures that mean the schedule is out of date: the lists reload and the message says so. */
const stale: readonly string[] = [
  'HoldingPartClosed',
  'HoldingPaymentNotFound',
  'HoldingPaymentNotDue',
  'HoldingNotHeld',
  'HoldingPayoutMissing',
];

interface Choice {
  readonly id: string;
  readonly label: string;
}

/**
 * «Записати купон», «Записати погашення», «Записати виплату» and «Записати дивіденд»: the computed amounts of a payment,
 * editable, the net to the payout account and a description; a distribution or a dividend can also be reinvested.
 */
@Component({
  selector: 'ws-holding-record-dialog',
  imports: [Amount, Button, DialogLayout, Field, FormField, Icon, Input, Select, Switch],
  templateUrl: './holding-record-dialog.html',
})
export class HoldingRecordDialog {
  protected readonly ref = inject<DialogRef<PaymentPart>>(DialogRef);
  protected readonly data = inject<HoldingRecordData>(DIALOG_DATA);
  private readonly holdings = inject(HoldingsStore);
  private readonly entries = inject(EntriesStore);
  private readonly lookups = inject(EntryLookups);
  private readonly toasts = inject(Toasts);

  protected readonly redemption = this.data.payment.type === 'Redemption';
  protected readonly per =
    this.data.payment.type === 'Distribution' || this.data.payment.type === 'Dividend';
  protected readonly reinvestable = canReinvest(this.data.payment);
  protected readonly heading = this.headingText();
  protected readonly holdingAccount = this.lookups.nameOf(this.data.part.account);
  protected readonly subheading = this.subheadingText();
  protected readonly asset = this.lookups.assetOf(this.data.payment.asset);
  protected readonly unit = this.asset.symbol ?? this.asset.ticker;
  /** The held security: a bond to write off, or the fund or stock whose units are reinvested. */
  protected readonly bond = this.lookups.assetOf(this.data.settings.asset);
  protected readonly units = unitsText(this.data.part.units);
  protected readonly unitsHeld = this.heldText();
  protected readonly grossLabel = this.grossText();
  protected readonly note = this.noteText();
  protected readonly target = this.lookups.nameOf(
    this.data.part.payoutAccount ?? this.data.part.account,
  );
  protected readonly perUnitText = this.data.payment.perUnit
    ? formatAmount(this.data.payment.perUnit, this.asset, {
        perUnit: this.data.payment.type !== 'Redemption',
      }).shown
    : null;
  protected readonly toLabel = $localize`:@@holding.toAccount:To account “${this.target}:account:”`;
  protected readonly taxLabels = this.data.settings.taxes.map(
    (t) => `${t.name} ${percentText(t.rate)}`,
  );

  protected readonly model = signal<HoldingRecordModel>(
    blankPayment(this.data.payment, this.data.part, this.data.settings, this.defaultDescription()),
  );
  protected readonly form = recordForm(this.model, scaleFor(this.bond), scaleFor(this.asset));
  protected readonly net = computed(() => netOfRecord(this.model()));
  private readonly gross = computed(() => this.model().gross);
  private readonly taxesEdited = signal(false);

  /** The accounts the units can go to: active, not system, accepting the held asset. */
  protected readonly accountChoices = computed<Choice[]>(() =>
    this.lookups
      .ordered(this.lookups.accounts())
      .filter(
        (a) =>
          a.isActive &&
          !a.role &&
          a.type === 'Asset' &&
          (!a.supportedAssets.length || a.supportedAssets.includes(this.data.settings.asset)),
      )
      .map((a) => ({ id: a.id, label: this.lookups.pathOfAccount(a) })),
  );
  protected readonly costHint = computed(() => {
    const net = this.net();
    if (net === null) return '';
    const shown = formatAmount(net, this.asset).shown;
    return $localize`:@@holding.costHint:At most ${shown}:net:`;
  });
  /** «Ціна 10,50 ₴ за одиницю. На «Mono Savings» лишиться 0,10 ₴.» once units and cost are numbers. */
  protected readonly reinvestNote = computed(() => {
    const m = this.model();
    const cost = costOf(m);
    const net = this.net();
    const units = m.units.replace(',', '.');
    if (!m.reinvest || cost === null || net === null || !/^\d+(\.\d+)?$/.test(units)) return '';
    const price = pricePerUnit(cost, units, scaleFor(this.asset) + 2);
    const left = addAmounts(net, negateAmount(cost));
    const parts: string[] = [];
    if (price !== null && signOf(units) > 0) {
      const shown = formatAmount(price, this.asset).shown;
      parts.push($localize`:@@holding.reinvestPrice:The price is ${shown}:price: per unit.`);
    }
    if (signOf(left) > 0) {
      const name = this.target;
      const rest = formatAmount(left, this.asset).shown;
      parts.push($localize`:@@holding.reinvestLeft:“${name}:account:” keeps ${rest}:rest:.`);
    }
    return parts.join(' ');
  });
  protected readonly recordNote = computed(() => {
    if (this.redemption)
      return $localize`:@@holding.redemptionRecordNote:It is recorded as an exchange: the bonds leave the accounts and the money arrives through “Conversion”. The subject goes on the bond and payment postings.`;
    if (this.model().reinvest)
      return $localize`:@@holding.reinvestRecordNote:One entry: the income and the taxes go with the subject, and the purchase of the units goes through “Conversion”, so a price appears.`;
    return $localize`:@@holding.couponRecordNote:An “Income” entry dated the payment day. The subject goes on the income and tax postings.`;
  });

  constructor() {
    let seen = this.model().gross;
    effect(() => {
      const gross = this.gross();
      if (gross === seen) return;
      seen = gross;
      if (this.taxesEdited() || this.redemption) return;
      untracked(() =>
        this.model.update((m) => ({
          ...m,
          taxes: taxesForGross(gross, this.data.settings, scaleFor(this.asset)).map((t) => ({
            amount: t.amount.replace('.', ','),
          })),
        })),
      );
    });
    let reinvesting = false;
    effect(() => {
      const on = this.model().reinvest;
      if (on === reinvesting) return;
      reinvesting = on;
      if (!on) return;
      untracked(() => {
        if (this.model().account !== '') return;
        const own = this.accountChoices().find((c) => c.id === this.data.part.account)?.id;
        const only = this.accountChoices().length === 1 ? this.accountChoices()[0]?.id : undefined;
        const account = own ?? only;
        if (account) this.model.update((m) => ({ ...m, account }));
      });
    });
  }

  private headingText(): string {
    switch (this.data.payment.type) {
      case 'Redemption':
        return $localize`:@@holding.recordRedemption:Record redemption`;
      case 'Coupon':
        return $localize`:@@holding.recordCoupon:Record coupon`;
      case 'Distribution':
        return $localize`:@@holding.recordDistribution:Record distribution`;
      case 'Dividend':
        return $localize`:@@holding.recordDividend:Record dividend`;
    }
  }

  private grossText(): string {
    switch (this.data.payment.type) {
      case 'Redemption':
        return $localize`:@@holding.redemptionAmount:Redemption amount`;
      case 'Coupon':
        return $localize`:@@holding.couponAmount:Coupon`;
      case 'Distribution':
        return $localize`:@@holding.distributionAmount:Distribution`;
      case 'Dividend':
        return $localize`:@@holding.dividendAmount:Dividend`;
    }
  }

  private noteText(): string {
    switch (this.data.payment.type) {
      case 'Redemption':
        return $localize`:@@holding.redemptionNote:Computed from the face value. If the broker paid otherwise, correct the amount. There are no taxes.`;
      case 'Coupon':
        return $localize`:@@holding.couponNote:Computed from the units held the day before and the coupon per unit. If the payment differs, correct the amounts.`;
      default:
        return $localize`:@@holding.distributionNote:Computed from the units held on the record date and the amount per unit. If the payment differs, correct the amounts.`;
    }
  }

  private subheadingText(): string {
    const name = this.data.subject.name;
    const date = shortDate(this.data.payment.date);
    const account = this.holdingAccount;
    return $localize`:@@holding.recordSubheading:${name}:name: · ${date}:date: · account ${account}:account:`;
  }

  /** «20 шт. на 9 чер»: the units of the part on the day they were counted. */
  private heldText(): string {
    const units = this.units;
    const record = this.data.payment.recordDate;
    if (this.per && record) {
      const day = dayMonth(record);
      return $localize`:@@holding.heldOnRecordShort:${units}:units: on ${day}:date:, the record date`;
    }
    return $localize`:@@holding.heldDayBefore:${units}:units: the day before`;
  }

  private defaultDescription(): string {
    const name = this.data.subject.name;
    const date = shortDate(this.data.payment.date);
    switch (this.data.payment.type) {
      case 'Redemption':
        return $localize`:@@holding.descriptionRedemption:Redemption · ${name}:name: · ${date}:date:`;
      case 'Coupon':
        return $localize`:@@holding.descriptionCoupon:Coupon · ${name}:name: · ${date}:date:`;
      case 'Distribution':
        return $localize`:@@holding.descriptionDistribution:Distribution · ${name}:name: · ${date}:date:`;
      case 'Dividend':
        return $localize`:@@holding.descriptionDividend:Dividend · ${name}:name: · ${date}:date:`;
    }
  }

  private toastText(): string {
    switch (this.data.payment.type) {
      case 'Redemption':
        return $localize`:@@holding.recordedRedemption:Redemption recorded`;
      case 'Coupon':
        return $localize`:@@holding.recordedCoupon:Coupon recorded`;
      case 'Distribution':
        return $localize`:@@holding.recordedDistribution:Distribution recorded`;
      case 'Dividend':
        return $localize`:@@holding.recordedDividend:Dividend recorded`;
    }
  }

  protected editTax(): void {
    this.taxesEdited.set(true);
  }

  protected formError(): string | null {
    return this.form().errors()[0]?.message ?? null;
  }

  /** Where a server field name (`gross`, `taxes[1]`, `reinvest.units`) lands in the form. */
  private fieldOf(field: string): FieldTree<unknown> | undefined {
    if (field === 'gross') return this.form.gross;
    if (field === 'description') return this.form.description;
    if (field === 'reinvest') return this.form.reinvest;
    if (field === 'reinvest.units') return this.form.units;
    if (field === 'reinvest.cost') return this.form.cost;
    if (field === 'reinvest.account') return this.form.account;
    const row = /^taxes\[(\d+)\]/.exec(field);
    return row ? this.form.taxes[Number(row[1])]?.amount : undefined;
  }

  private failed(failure: ApiFailure<RecordHoldingPaymentError>) {
    const fields: Record<string, FieldTree<unknown>> = {};
    for (const name of [
      'gross',
      'description',
      'reinvest',
      'reinvest.units',
      'reinvest.cost',
      'reinvest.account',
      ...this.model().taxes.map((_, i) => `taxes[${i}]`),
    ]) {
      const target = this.fieldOf(name);
      if (target) fields[name] = target;
    }
    const body = failure.kind === 'api' ? failure.body : undefined;
    const invalid =
      body?.error === 'HoldingPaymentAmountsInvalid'
        ? this.fieldOf((body.details as HoldingPaymentAmountsInvalid).field)
        : undefined;
    const reinvest =
      body?.error === 'HoldingReinvestInvalid'
        ? this.fieldOf((body.details as HoldingReinvestInvalid).field)
        : undefined;
    return serverErrors(failure, {
      codes: {
        ...(invalid ? { HoldingPaymentAmountsInvalid: invalid } : {}),
        ...(reinvest ? { HoldingReinvestInvalid: reinvest } : {}),
      },
      fields,
    });
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.form, async () => {
      const r = await this.holdings.record(
        this.data.subject.id,
        paymentBody(this.model(), this.data.payment, this.data.part.account),
      );
      if (!r.ok) {
        const code = r.failure.kind === 'api' ? r.failure.body.error : '';
        if (stale.includes(code)) await this.entries.changed();
        return this.failed(r.failure);
      }
      await this.entries.changed();
      this.ref.close(r.value);
      this.toasts.show('ok', this.toastText());
      return undefined;
    });
  }
}
