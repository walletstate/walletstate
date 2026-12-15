import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { type FieldTree, FormField, submit } from '@angular/forms/signals';

import type {
  DepositAccrualAmountsInvalid,
  DepositTerms,
  RecordDepositAccrualError,
  SchedulePeriod,
  SubjectView,
} from '../../../../api/generated';
import {
  type AccrualModel,
  accrualBody,
  accrualForm,
  blankAccrual,
  netOf,
  taxesFor,
} from '../../../../core/deposits/accrual-form';
import { percentText, periodText } from '../../../../core/deposits/deposit-text';
import { DepositsStore } from '../../../../core/deposits/deposits-store';
import { EntriesStore } from '../../../../core/entries/entries-store';
import { EntryLookups } from '../../../../core/entries/entry-lookups';
import { serverErrors } from '../../../../core/errors/server-errors';
import type { ApiFailure } from '../../../../core/http/api-failure';
import { scaleFor } from '../../../../core/format/amount';
import { Amount } from '../../../../ui/amount/amount';
import { Button } from '../../../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../../../ui/dialog/dialog';
import { Field, Input } from '../../../../ui/field/field';
import { Icon } from '../../../../ui/icon/icon';
import { Toasts } from '../../../../ui/toast/toast';

export interface RecordDialogData {
  readonly subject: SubjectView;
  readonly terms: DepositTerms;
  readonly period: SchedulePeriod;
}

/** Failures that mean the schedule is out of date: the lists reload and the message says so. */
const stale: readonly string[] = ['DepositAccrualRecorded', 'DepositPeriodNotFound'];

/** «Записати нарахування»: the computed gross and taxes of a period, editable, the net and the entry's description. */
@Component({
  selector: 'ws-record-dialog',
  imports: [Amount, Button, DialogLayout, Field, FormField, Icon, Input],
  templateUrl: './record-dialog.html',
})
export class RecordDialog {
  protected readonly ref = inject<DialogRef<SchedulePeriod>>(DialogRef);
  protected readonly data = inject<RecordDialogData>(DIALOG_DATA);
  private readonly deposits = inject(DepositsStore);
  private readonly entries = inject(EntriesStore);
  private readonly lookups = inject(EntryLookups);
  private readonly toasts = inject(Toasts);

  protected readonly heading = $localize`:@@deposit.recordHeading:Record accrual`;
  protected readonly subheading = `${this.data.subject.name} · ${periodText(this.data.period)}`;
  protected readonly asset = this.lookups.assetOf(this.data.terms.asset);
  protected readonly unit = this.asset.symbol ?? this.asset.ticker;
  protected readonly noRate =
    this.data.period.gross === null || this.data.period.gross === undefined;
  protected readonly note = this.noRate
    ? $localize`:@@deposit.noRateNote:No rate covers this period, so the amount is not computed. Enter what the bank accrued.`
    : $localize`:@@deposit.computedNote:Computed from the rate and the daily balance. If the bank accrued otherwise, correct the amounts.`;
  protected readonly target = this.lookups.nameOf(
    (this.data.terms.interestTo === 'Payout'
      ? this.data.terms.payoutAccount
      : this.data.terms.account) as never,
  );
  protected readonly toLabel = $localize`:@@deposit.toAccount:To account “${this.target}:account:”`;
  protected readonly requiredHint = $localize`:@@deposit.grossRequired:Required when there is no rate.`;
  protected readonly incomeHint = $localize`:@@deposit.grossFrom:From the income category.`;
  protected readonly taxLabels = this.data.terms.taxes.map(
    (t) => `${t.name} ${percentText(t.rate)}`,
  );

  protected readonly model = signal<AccrualModel>(
    blankAccrual(this.data.period, this.data.terms, this.defaultDescription()),
  );
  protected readonly form = accrualForm(this.model);
  protected readonly net = computed(() => netOf(this.model()));
  private readonly gross = computed(() => this.model().gross);
  private readonly taxesEdited = signal(false);

  constructor() {
    let seen = this.model().gross;
    effect(() => {
      const gross = this.gross();
      if (gross === seen) return;
      seen = gross;
      if (this.taxesEdited()) return;
      untracked(() =>
        this.model.update((m) => ({
          ...m,
          taxes: taxesFor(gross, this.data.terms, scaleFor(this.asset)).map((t) => ({
            amount: t.amount.replace('.', ','),
          })),
        })),
      );
    });
  }

  private defaultDescription(): string {
    const to = this.data.period.to;
    const [y, m] = to.split('-').map(Number);
    const month = new Intl.DateTimeFormat('uk-UA', {
      timeZone: 'UTC',
      month: 'long',
      year: 'numeric',
    })
      .format(Date.UTC(y ?? 0, (m ?? 1) - 1, 1))
      .replace(/\s*р\.?$/, '');
    const name = this.data.subject.name;
    return $localize`:@@deposit.description:Interest · ${name}:name: · ${month}:month:`;
  }

  protected editTax(): void {
    this.taxesEdited.set(true);
  }

  protected formError(): string | null {
    return this.form().errors()[0]?.message ?? null;
  }

  /** Where a server field name (`gross`, `taxes[1]`) lands in the form. */
  private fieldOf(field: string): FieldTree<unknown> | undefined {
    if (field === 'gross') return this.form.gross;
    if (field === 'description') return this.form.description;
    const row = /^taxes\[(\d+)\]/.exec(field);
    return row ? this.form.taxes[Number(row[1])]?.amount : undefined;
  }

  private failed(failure: ApiFailure<RecordDepositAccrualError>) {
    const fields: Record<string, FieldTree<unknown>> = {};
    for (const name of [
      'gross',
      'description',
      ...this.model().taxes.map((_, i) => `taxes[${i}]`),
    ]) {
      const target = this.fieldOf(name);
      if (target) fields[name] = target;
    }
    const invalid =
      failure.kind === 'api' && failure.body.error === 'DepositAccrualAmountsInvalid'
        ? this.fieldOf((failure.body.details as DepositAccrualAmountsInvalid).field)
        : undefined;
    return serverErrors(failure, {
      codes: {
        DepositRateMissing: this.form.gross,
        ...(invalid ? { DepositAccrualAmountsInvalid: invalid } : {}),
      },
      fields,
    });
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.form, async () => {
      const r = await this.deposits.record(
        this.data.subject.id,
        accrualBody(this.model(), this.data.period.to),
      );
      if (!r.ok) {
        const code = r.failure.kind === 'api' ? r.failure.body.error : '';
        if (stale.includes(code)) await this.entries.changed();
        return this.failed(r.failure);
      }
      await this.entries.changed();
      this.ref.close(r.value);
      this.toasts.show('ok', $localize`:@@deposit.recorded:Accrual recorded`);
      return undefined;
    });
  }
}
