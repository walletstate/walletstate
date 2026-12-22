import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';

import type {
  AccountId,
  ApiError,
  HoldingScheduleView,
  SubjectView,
} from '../../../../api/generated';
import { SessionStore } from '../../../../core/auth/session';
import { percentText, shortDate } from '../../../../core/deposits/deposit-text';
import { BalancesStore } from '../../../../core/entries/balances-store';
import { signOf } from '../../../../core/entries/decimal';
import { EntriesStore } from '../../../../core/entries/entries-store';
import { EntryLookups } from '../../../../core/entries/entry-lookups';
import { formatAmount } from '../../../../core/format/amount';
import { frequencyText } from '../../../../core/distributions/frequency';
import {
  holdingKindText,
  paysDistributions,
  unitsText,
} from '../../../../core/holdings/holding-text';
import { HoldingsStore } from '../../../../core/holdings/holdings-store';
import { type Payout, payoutOf } from '../../../../core/holdings/payout-rules';
import type { ApiFailure } from '../../../../core/http/api-failure';
import { Amount } from '../../../../ui/amount/amount';
import { Button } from '../../../../ui/button/button';
import { ErrorState, SkeletonRows } from '../../../../ui/states/states';
import { PaymentRows } from './payment-rows';

/** Forecast and recorded payments shown before «Показати ще». */
const Shown = 3;

interface Stat {
  readonly label: string;
  readonly value: string;
  readonly sub: string;
}

/** The summary and the payment schedule of a holding subject; renders nothing for other subjects. */
@Component({
  selector: 'ws-holding-section',
  imports: [Amount, Button, ErrorState, PaymentRows, RouterLink, SkeletonRows],
  templateUrl: './holding-section.html',
  host: { class: 'page-stack' },
})
export class HoldingSection {
  readonly subject = input.required<SubjectView>();
  /** Phones get the schedule as cards. */
  readonly phone = input(false);

  protected readonly holdings = inject(HoldingsStore);
  private readonly lookups = inject(EntryLookups);
  private readonly balances = inject(BalancesStore);
  private readonly entries = inject(EntriesStore);
  private readonly session = inject(SessionStore);

  protected readonly holding = computed(() => this.holdings.of(this.subject().id));
  protected readonly settings = computed(() => this.holding()?.settings);
  /** A fund or a stock: payments per unit with record dates, announced or forecast, and reinvestment. */
  protected readonly perUnit = computed(() =>
    paysDistributions(this.holding()?.kind ?? this.subject().kind),
  );
  /** The summary is announced as «Облігація», «Фонд» or «Акція». */
  protected readonly summaryLabel = computed(() => {
    const kind = this.holding()?.kind ?? this.subject().kind;
    return holdingKindText(kind === 'Fund' || kind === 'Stock' ? kind : 'Bond');
  });
  protected readonly frequencyText = frequencyText;
  protected readonly asset = computed(() => {
    const s = this.settings();
    return this.lookups.assetOf(s?.asset ?? ('' as never));
  });
  /** The asset the payments are in: from the schedule once loaded, else the bond's face asset. */
  private readonly payAssetId = computed(() => {
    const h = this.holding();
    return (
      this.schedule()?.payments[0]?.asset ?? h?.bond?.faceAsset ?? h?.distributions?.asset ?? null
    );
  });
  protected readonly payAsset = computed(() =>
    this.lookups.assetOf(this.payAssetId() ?? ('' as never)),
  );

  protected readonly schedule = signal<HoldingScheduleView | null>(null);
  protected readonly failure = signal<ApiFailure<ApiError> | null>(null);
  protected readonly showAllRecorded = signal(false);
  protected readonly showAllForecast = signal(false);
  private asked = 0;

  protected readonly payments = computed(() => this.schedule()?.payments ?? []);
  protected readonly due = computed(() => this.payments().filter((p) => p.status === 'Due'));
  private readonly upcoming = computed(() =>
    this.payments().filter((p) => p.status === 'Upcoming'),
  );
  protected readonly forecast = computed(() =>
    this.showAllForecast() ? this.upcoming() : this.upcoming().slice(0, Shown),
  );
  protected readonly moreForecast = computed(() => this.upcoming().length - this.forecast().length);
  private readonly recorded = computed(() =>
    this.payments()
      .filter((p) => p.status === 'Closed')
      .reverse(),
  );
  protected readonly shownRecorded = computed(() =>
    this.showAllRecorded() ? this.recorded() : this.recorded().slice(0, Shown),
  );
  protected readonly hiddenRecorded = computed(
    () => this.recorded().length - this.shownRecorded().length,
  );
  protected readonly empty = computed(() => this.schedule()?.payments.length === 0);

  /** The accounts that hold the bond now, with their units. */
  protected readonly perAccount = computed(() => {
    const asset = this.settings()?.asset;
    return [...this.balances.byAccount()].flatMap(([account, list]) =>
      list
        .filter((b) => b.asset === asset && signOf(b.amount) > 0)
        .map((b) => ({ account, name: this.lookups.nameOf(account), units: b.amount })),
    );
  });

  /** The payout of each holding account: the accounts that hold the security now and those with a rule. */
  protected readonly payouts = computed(() => {
    const s = this.settings();
    if (!s) return [];
    const asset = this.payAssetId();
    const find = (id: AccountId) => this.lookups.index().get(id);
    const held = this.perAccount();
    const accounts = [
      ...held.map((h) => ({ account: h.account, units: h.units as string | null })),
      ...s.payouts
        .filter((r) => !held.some((h) => h.account === r.account))
        .map((r) => ({ account: r.account, units: null })),
    ];
    return accounts.map((a) => ({
      name: this.lookups.nameOf(a.account),
      units: a.units,
      payout: payoutOf(a.account, s.payouts, find, asset) satisfies Payout,
    }));
  });
  protected payoutName(id: AccountId): string {
    return this.lookups.nameOf(id);
  }

  protected readonly holder = computed(() => {
    const s = this.settings();
    const subject = this.subject();
    return s ? { subject, settings: s } : undefined;
  });

  protected readonly stats = computed<readonly Stat[]>(() => {
    const h = this.holding();
    const s = this.settings();
    if (!h || !s) return [];
    const accounts = this.perAccount()
      .map((a) => `${a.name} ${a.units}`)
      .join(' · ');
    const income = this.lookups.nameOf(s.incomeAccount);
    const taxes = s.taxes.length
      ? s.taxes.map((t) => `${t.name} ${percentText(t.rate)}`).join(' · ')
      : $localize`:@@holding.noTaxes:no taxes`;
    return [
      {
        label: $localize`:@@holding.statUnits:Held`,
        value: unitsText(h.units),
        sub: accounts,
      },
      ...(h.bond
        ? [
            {
              label: $localize`:@@holding.statMaturity:Maturity`,
              value: shortDate(h.bond.maturesOn),
              sub: '',
            },
          ]
        : []),
      ...(h.distributions
        ? [
            {
              label: $localize`:@@holding.statLast:Last payment`,
              value: formatAmount(
                h.distributions.perUnit,
                this.lookups.assetOf(h.distributions.asset),
                { perUnit: true },
              ).shown,
              sub: $localize`:@@holding.perUnitOn:per unit · ${shortDate(h.distributions.date)}:date:`,
            },
            {
              label: $localize`:@@holding.statFrequency:Frequency`,
              value: frequencyText(h.distributions.frequency),
              sub: $localize`:@@holding.forecastTwelve:forecast for 12 months`,
            },
          ]
        : []),
      {
        label: $localize`:@@holding.statIncome:Income`,
        value: $localize`:@@holding.incomeValue:category “${income}:category:”`,
        sub: taxes,
      },
    ];
  });

  protected readonly scheduleNote = computed(() => this.asset().ticker);
  protected readonly unitsText = unitsText;

  constructor() {
    effect(() => {
      const wallet = this.session.session()?.walletId ?? null;
      untracked(() => this.balances.enter(wallet));
    });
    effect(() => {
      const id = this.subject().id;
      const version = this.settings()?.updatedAt;
      this.entries.written();
      untracked(() => {
        if (version) void this.load(id);
      });
    });
  }

  protected async load(id = this.subject().id): Promise<void> {
    const turn = ++this.asked;
    this.failure.set(null);
    const r = await this.holdings.schedule(id);
    if (turn !== this.asked) return;
    if (r.ok) this.schedule.set(r.value);
    else this.failure.set(r.failure);
  }

  protected retry(): void {
    void this.holdings.reload();
    void this.load();
  }
}
