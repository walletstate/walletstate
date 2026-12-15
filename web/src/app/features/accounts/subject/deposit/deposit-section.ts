import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';

import type { ApiError, SchedulePeriod, SubjectView } from '../../../../api/generated';
import {
  dayCountText,
  interestPeriodText,
  interestToText,
  percentText,
  periodText,
  shortDate,
  taxTotal,
  termText,
} from '../../../../core/deposits/deposit-text';
import { DepositsStore } from '../../../../core/deposits/deposits-store';
import { EntriesStore } from '../../../../core/entries/entries-store';
import { EntryLookups } from '../../../../core/entries/entry-lookups';
import { dayKey } from '../../../../core/entries/entry-time';
import type { ApiFailure } from '../../../../core/http/api-failure';
import { Wallets } from '../../../../core/wallet/wallets';
import { Amount } from '../../../../ui/amount/amount';
import { Button } from '../../../../ui/button/button';
import { Dialogs } from '../../../../ui/dialog/dialog';
import { ErrorState, SkeletonRows } from '../../../../ui/states/states';
import { RecordDialog, type RecordDialogData } from './record-dialog';

/** Forecast and recorded periods shown before «Показати ще». */
const Shown = 2;

/** The terms summary and the accrual schedule of a deposit subject; renders nothing for other subjects. */
@Component({
  selector: 'ws-deposit-section',
  imports: [Amount, Button, ErrorState, RouterLink, SkeletonRows],
  templateUrl: './deposit-section.html',
  host: { class: 'page-stack' },
})
export class DepositSection {
  readonly subject = input.required<SubjectView>();
  /** Phones get the schedule as cards. */
  readonly phone = input(false);

  protected readonly deposits = inject(DepositsStore);
  private readonly lookups = inject(EntryLookups);
  private readonly wallets = inject(Wallets);
  private readonly entries = inject(EntriesStore);
  private readonly dialogs = inject(Dialogs);

  protected readonly deposit = computed(() => this.deposits.of(this.subject().id));
  protected readonly terms = computed(() => this.deposit()?.terms);
  protected readonly asset = computed(() => {
    const t = this.terms();
    return this.lookups.assetOf(t?.asset ?? ('' as never));
  });

  protected readonly periods = signal<readonly SchedulePeriod[] | null>(null);
  protected readonly failure = signal<ApiFailure<ApiError> | null>(null);
  protected readonly showAllRecorded = signal(false);
  private asked = 0;

  protected readonly due = computed(() => (this.periods() ?? []).filter((p) => p.status === 'Due'));
  private readonly upcoming = computed(() =>
    (this.periods() ?? []).filter((p) => p.status === 'Upcoming'),
  );
  protected readonly forecast = computed(() => this.upcoming().slice(0, Shown));
  protected readonly moreForecast = computed(() => this.upcoming().length - this.forecast().length);
  private readonly recorded = computed(() =>
    (this.periods() ?? []).filter((p) => p.status === 'Recorded').reverse(),
  );
  protected readonly shownRecorded = computed(() =>
    this.showAllRecorded() ? this.recorded() : this.recorded().slice(0, Shown),
  );
  protected readonly hiddenRecorded = computed(
    () => this.recorded().length - this.shownRecorded().length,
  );
  protected readonly empty = computed(() => this.periods()?.length === 0);

  protected readonly rate = computed(() => {
    const t = this.terms();
    const rate = this.deposit()?.currentRate;
    if (!t || !rate) return null;
    const today = dayKey(Date.now(), this.wallets.zone());
    const from = t.rates.filter((r) => r.from <= today).at(-1)?.from;
    const basis = dayCountText(t.dayCount);
    return {
      text: percentText(rate),
      note: from
        ? $localize`:@@deposit.rateSince:from ${shortDate(from)}:date: · ${basis}:basis:`
        : basis,
    };
  });
  protected readonly termLine = computed(() => {
    const t = this.terms();
    return t ? termText(t.term, t.autoRenew) : '';
  });
  protected readonly termNote = computed(() => {
    const t = this.terms();
    const maturity = this.deposit()?.nextMaturity;
    if (!t) return '';
    const opened = shortDate(t.openedOn);
    return maturity
      ? $localize`:@@deposit.openedMaturity:opened ${opened}:opened: · maturity ${shortDate(maturity)}:maturity:`
      : $localize`:@@deposit.opened:opened ${opened}:opened:`;
  });
  protected readonly interestLine = computed(() => {
    const t = this.terms();
    return t ? `${interestPeriodText(t.interestPeriod)}, ${interestToText(t.interestTo)}` : '';
  });
  protected readonly incomeName = computed(() => {
    const t = this.terms();
    return t ? this.lookups.nameOf(t.incomeAccount) : '';
  });
  protected readonly taxLine = computed(() => {
    const t = this.terms();
    return t?.taxes.length ? taxTotal(t.taxes) : $localize`:@@deposit.noTaxes:none`;
  });
  protected readonly taxNote = computed(() =>
    (this.terms()?.taxes ?? []).map((t) => `${t.name} ${percentText(t.rate)}`).join(' · '),
  );
  protected readonly accountName = computed(() => {
    const t = this.terms();
    return t ? this.lookups.nameOf(t.account) : '';
  });
  protected readonly scheduleNote = computed(() => {
    const deposit = this.deposit();
    const ticker = this.asset().ticker;
    return deposit?.nextMaturity
      ? `${shortDate(deposit.termStart)} – ${shortDate(deposit.nextMaturity)} · ${ticker}`
      : ticker;
  });
  protected readonly netHeading = computed(() =>
    this.terms()?.interestTo === 'Payout'
      ? $localize`:@@deposit.netPayout:To the account`
      : $localize`:@@deposit.netCapitalize:To the deposit`,
  );

  protected readonly period = periodText;
  protected readonly notComputed = $localize`:@@deposit.notComputed:amount not computed`;

  constructor() {
    effect(() => {
      const id = this.subject().id;
      const version = this.terms()?.updatedAt;
      this.entries.written();
      untracked(() => {
        if (version) void this.load(id);
      });
    });
  }

  protected async load(id = this.subject().id): Promise<void> {
    const turn = ++this.asked;
    this.failure.set(null);
    const r = await this.deposits.schedule(id);
    if (turn !== this.asked) return;
    if (r.ok) this.periods.set(r.value);
    else this.failure.set(r.failure);
  }

  protected retry(): void {
    void this.deposits.reload();
    void this.load();
  }

  /** The tax amount of a period for the tax at `index`, or null when the period has no computed amounts. */
  protected taxOf(period: SchedulePeriod, index: number): string | null {
    return period.taxes?.[index] ?? null;
  }

  protected record(period: SchedulePeriod): void {
    const terms = this.terms();
    if (!terms) return;
    const data: RecordDialogData = { subject: this.subject(), terms, period };
    this.dialogs.open<SchedulePeriod, RecordDialogData>(RecordDialog, data);
  }
}
