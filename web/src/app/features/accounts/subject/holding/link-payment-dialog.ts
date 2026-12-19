import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { type FieldTree, FormField, submit } from '@angular/forms/signals';

import type {
  ApiError,
  HoldingPayment,
  HoldingPaymentAmountsInvalid,
  HoldingSettings,
  LinkCandidate,
  LinkHoldingPaymentError,
  PaymentPart,
  SubjectView,
} from '../../../../api/generated';
import { dayMonth, shortDate } from '../../../../core/deposits/deposit-text';
import { signOf } from '../../../../core/entries/decimal';
import { EntriesStore } from '../../../../core/entries/entries-store';
import { dayKey } from '../../../../core/entries/entry-time';
import { EntryLookups } from '../../../../core/entries/entry-lookups';
import { serverErrors } from '../../../../core/errors/server-errors';
import { formatAmount } from '../../../../core/format/amount';
import { partKey } from '../../../../core/holdings/holding-parts';
import {
  type LinkModel,
  addsUp,
  grossFor,
  differenceFrom,
  linkBody,
  linkForm,
  linkModel,
  linkedNet,
  taxable,
} from '../../../../core/holdings/link-form';
import { paymentTypeText } from '../../../../core/holdings/holding-text';
import { HoldingsStore } from '../../../../core/holdings/holdings-store';
import type { ApiFailure } from '../../../../core/http/api-failure';
import { Wallets } from '../../../../core/wallet/wallets';
import { Amount } from '../../../../ui/amount/amount';
import { Button } from '../../../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../../../ui/dialog/dialog';
import { Field } from '../../../../ui/field/field';
import { Icon } from '../../../../ui/icon/icon';
import { debounced } from '../../../../ui/ledger-filter/debounce';
import { ErrorState, SkeletonRows } from '../../../../ui/states/states';
import { Toasts } from '../../../../ui/toast/toast';
import { addDays } from '../../../../core/holdings/instrument-items';

export interface LinkPaymentData {
  readonly subject: SubjectView;
  readonly settings: HoldingSettings;
  readonly payment: HoldingPayment;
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

/** Failures that mean the chosen entry is out of date: the candidates reload and the choice is dropped. */
const entryStale: readonly string[] = [
  'EntryVersionConflict',
  'EntryNotFound',
  'HoldingEntryLinked',
  'HoldingLinkEntryInvalid',
];

/** The days around the payment date in which inflows are offered. */
const Before = 5;
const After = 15;

/**
 * «Прив'язати операцію»: close a due part with an existing entry (an imported inflow). The candidates come closest first with
 * a search beyond the date window; the preview shows the inflow, the gross and taxes (editable) and the difference from the
 * computed net, and saving is possible when gross minus taxes equals the inflow.
 */
@Component({
  selector: 'ws-link-payment-dialog',
  imports: [Amount, Button, DialogLayout, ErrorState, Field, FormField, Icon, SkeletonRows],
  templateUrl: './link-payment-dialog.html',
})
export class LinkPaymentDialog {
  protected readonly ref = inject<DialogRef<PaymentPart>>(DialogRef);
  protected readonly data = inject<LinkPaymentData>(DIALOG_DATA);
  private readonly holdings = inject(HoldingsStore);
  private readonly entries = inject(EntriesStore);
  private readonly lookups = inject(EntryLookups);
  private readonly wallets = inject(Wallets);
  private readonly toasts = inject(Toasts);

  protected readonly asset = this.lookups.assetOf(this.data.payment.asset);
  protected readonly unit = this.asset.symbol ?? this.asset.ticker;
  protected readonly taxed = taxable(this.data.payment);
  protected readonly heading = $localize`:@@holding.linkHeading:Link an entry`;
  protected readonly subheading = this.subheadingText();
  protected readonly payoutName = this.lookups.nameOf(
    (this.data.part.payoutAccount ?? this.data.part.account) as never,
  );
  protected readonly incomeName = this.lookups.nameOf(this.data.settings.incomeAccount);
  protected readonly taxLabels = this.data.settings.taxes.map((t) => `${t.name} ${t.rate} %`);
  protected readonly searchLabel = $localize`:@@holding.linkSearchLabel:Inflows to ${this.payoutName}:account:`;
  protected readonly loadHeading = $localize`:@@holding.candidatesFailed:Could not load the entries`;

  protected readonly candidates = signal<readonly LinkCandidate[] | null>(null);
  protected readonly loadFailure = signal<ApiFailure<ApiError> | null>(null);
  protected readonly query = signal('');
  protected readonly selected = signal<LinkCandidate | null>(null);
  protected readonly problem = signal<string | null>(null);
  private asked = 0;

  protected readonly model = signal<LinkModel>({ gross: '', taxes: [] });
  protected readonly form = linkForm(this.model);
  private grossEdited = false;
  private readonly taxSum = computed(() =>
    this.model()
      .taxes.map((t) => t.amount)
      .join('|'),
  );

  protected readonly searching = computed(() => this.query().trim() !== '');
  protected readonly rangeNote = computed(() => {
    if (this.searching())
      return $localize`:@@holding.rangeSearch:Search by description or amount · newest first`;
    const from = dayMonth(addDays(this.data.payment.date, -Before));
    const to = dayMonth(addDays(this.data.payment.date, After));
    return $localize`:@@holding.range:From ${from}:from: to ${to}:to: · closest by amount and date first`;
  });

  protected readonly net = computed(() => linkedNet(this.model()));
  protected readonly matches = computed(() => {
    const c = this.selected();
    return c ? addsUp(this.model(), c.inflow) : false;
  });
  /** The inflow minus the computed net of the part: «−0,50 ₴»; null when they agree or nothing is chosen. */
  protected readonly difference = computed(() => {
    const c = this.selected();
    if (!c) return null;
    const d = differenceFrom(c.inflow, this.data.part);
    return signOf(d) === 0 ? null : d;
  });
  protected readonly grossLabel = computed(() => {
    const income = this.incomeName;
    return $localize`:@@holding.linkGross:Gross · ${income}:category:`;
  });
  protected readonly computedLine = computed(() => {
    const part = this.data.part;
    const net = formatAmount(part.net, this.asset).shown;
    if (!this.taxed || part.taxes.length === 0) return net;
    const gross = formatAmount(part.gross, this.asset).shown;
    const taxes = part.taxes.map((t) => formatAmount(t, this.asset).shown).join(' − ');
    return `${gross} − ${taxes} = ${net}`;
  });

  private readonly search = debounced(() => void this.loadCandidates());

  constructor() {
    effect(() => {
      this.taxSum();
      untracked(() => {
        const c = this.selected();
        if (!c || this.grossEdited || !this.taxed) return;
        const gross = grossFor(c.inflow, this.model().taxes);
        if (gross !== null && gross !== this.model().gross)
          this.model.update((m) => ({ ...m, gross }));
      });
    });
    void this.loadCandidates();
  }

  private subheadingText(): string {
    const name = this.data.subject.name;
    const type = paymentTypeText(this.data.payment.type).toLowerCase();
    const date = shortDate(this.data.payment.date);
    const account = this.lookups.nameOf(this.data.part.account);
    return $localize`:@@holding.linkSubheading:${name}:name: · ${type}:type: ${date}:date: · ${account}:account:`;
  }

  protected async loadCandidates(): Promise<void> {
    const turn = ++this.asked;
    this.loadFailure.set(null);
    const q = this.query().trim();
    const r = await this.holdings.candidates(
      this.data.subject.id,
      partKey(this.data.payment, this.data.part),
      q || undefined,
    );
    if (turn !== this.asked) return;
    if (r.ok) {
      this.candidates.set(r.value);
      const kept = this.selected();
      if (kept && !r.value.some((c) => c.entry === kept.entry && c.version === kept.version))
        this.select(null);
    } else this.loadFailure.set(r.failure);
  }

  protected typeSearch(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
    this.search.call();
  }

  protected select(candidate: LinkCandidate | null): void {
    this.selected.set(candidate);
    this.problem.set(null);
    this.grossEdited = false;
    if (!candidate) {
      this.model.set({ gross: '', taxes: [] });
      return;
    }
    this.model.set(
      linkModel(
        candidate.inflow,
        this.data.part,
        this.data.payment,
        this.taxed ? this.data.settings.taxes.length : 0,
      ),
    );
  }

  protected editGross(): void {
    this.grossEdited = true;
  }

  protected dateOf(candidate: LinkCandidate): string {
    return shortDate(dayKey(Date.parse(candidate.datetime), this.wallets.zone()));
  }

  protected otherSide(candidate: LinkCandidate): string {
    return candidate.accounts.map((a) => this.lookups.nameOf(a)).join(' · ');
  }

  protected formError(): string | null {
    return this.form().errors()[0]?.message ?? this.problem();
  }

  private fieldOf(field: string): FieldTree<unknown> | undefined {
    if (field === 'gross' || field === 'taxes') return this.form.gross;
    const row = /^taxes\[(\d+)\]/.exec(field);
    return row ? this.form.taxes[Number(row[1])]?.amount : undefined;
  }

  private failed(failure: ApiFailure<LinkHoldingPaymentError>) {
    const fields: Record<string, FieldTree<unknown>> = { gross: this.form.gross };
    this.model().taxes.forEach((_, i) => {
      const tax = this.form.taxes[i];
      if (tax) fields[`taxes[${i}]`] = tax.amount;
    });
    const body = failure.kind === 'api' ? failure.body : undefined;
    const invalid =
      body?.error === 'HoldingPaymentAmountsInvalid'
        ? this.fieldOf((body.details as HoldingPaymentAmountsInvalid).field)
        : undefined;
    return serverErrors(failure, {
      codes: invalid ? { HoldingPaymentAmountsInvalid: invalid } : {},
      fields,
    });
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    const chosen = this.selected();
    if (!chosen) return;
    await submit(this.form, async () => {
      if (!this.matches()) return undefined;
      const r = await this.holdings.link(
        this.data.subject.id,
        linkBody(this.model(), this.data.payment, this.data.part, chosen),
      );
      if (!r.ok) {
        const code = r.failure.kind === 'api' ? r.failure.body.error : '';
        if (stale.includes(code)) await this.entries.changed();
        if (entryStale.includes(code)) {
          this.select(null);
          this.problem.set(
            $localize`:@@holding.linkStale:The entry changed while you were choosing. The list is reloaded: choose again.`,
          );
          await this.loadCandidates();
          return undefined;
        }
        return this.failed(r.failure);
      }
      await this.entries.changed();
      this.ref.close(r.value);
      this.toasts.show('ok', $localize`:@@holding.linked:Entry linked to the payment`);
      return undefined;
    });
  }
}
