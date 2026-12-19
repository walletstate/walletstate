import { Component, computed, effect, inject, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';

import type {
  DepositOverview,
  HoldingOverview,
  HoldingPayment,
  SchedulePeriod,
} from '../../../api/generated';
import { SessionStore } from '../../../core/auth/session';
import { Wallets } from '../../../core/wallet/wallets';
import {
  dayMonth,
  interestToText,
  percentText,
  periodText,
  shortDate,
  termText,
} from '../../../core/deposits/deposit-text';
import { frequencyText } from '../../../core/distributions/frequency';
import { DepositsStore } from '../../../core/deposits/deposits-store';
import { BalancesStore } from '../../../core/entries/balances-store';
import { sumAmounts } from '../../../core/entries/decimal';
import { EntryLookups } from '../../../core/entries/entry-lookups';
import { dayKey } from '../../../core/entries/entry-time';
import { formatAmount } from '../../../core/format/amount';
import { paymentKindText, unitsText } from '../../../core/holdings/holding-text';
import {
  type DueItem,
  type MaturityItem,
  dueItems,
  maturityItems,
} from '../../../core/holdings/instrument-items';
import { HoldingsStore } from '../../../core/holdings/holdings-store';
import { watchPhone } from '../../../core/page/breakpoints';
import { WalletAssetsStore } from '../../../core/wallet-assets/wallet-assets-store';
import { Amount } from '../../../ui/amount/amount';
import { Button } from '../../../ui/button/button';
import { Dialogs } from '../../../ui/dialog/dialog';
import { Empty, ErrorState, SkeletonRows } from '../../../ui/states/states';
import { RecordDialog, type RecordDialogData } from './deposit/record-dialog';
import { PaymentRows } from './holding/payment-rows';
import { MaturityDays, byMaturity, fundsAndStocks } from './instruments-blocks';

export { MaturityDays };

/** «Об'єкти» → «Інструменти»: what to record (deposit accruals and bond payments), the maturities of the next 60 days, the deposits and the bonds. */
@Component({
  selector: 'ws-instruments-tab',
  imports: [Amount, Button, Empty, ErrorState, PaymentRows, RouterLink, SkeletonRows],
  templateUrl: './instruments-tab.html',
  host: { class: 'page-stack' },
})
export class InstrumentsTab {
  protected readonly deposits = inject(DepositsStore);
  protected readonly holdings = inject(HoldingsStore);
  private readonly balances = inject(BalancesStore);
  private readonly lookups = inject(EntryLookups);
  private readonly walletAssets = inject(WalletAssetsStore);
  private readonly session = inject(SessionStore);
  private readonly wallets = inject(Wallets);
  private readonly dialogs = inject(Dialogs);

  protected readonly phone = watchPhone();
  protected readonly maturityDays = MaturityDays;
  protected readonly notComputed = $localize`:@@deposit.notComputed:amount not computed`;
  protected readonly percentText = percentText;
  protected readonly date = shortDate;
  protected readonly unitsText = unitsText;

  protected readonly status = computed(() => {
    const parts = [this.deposits.status(), this.holdings.status()];
    return parts.includes('failed') ? 'failed' : parts.includes('loading') ? 'loading' : 'ready';
  });
  protected readonly failure = computed(() => this.deposits.failure() ?? this.holdings.failure());

  /** Active deposits, the nearest maturity first; open-ended and matured ones last. */
  protected readonly all = computed(() =>
    [...this.deposits.active()].sort((a, b) =>
      (a.nextMaturity ?? '9999').localeCompare(b.nextMaturity ?? '9999'),
    ),
  );
  protected readonly bonds = computed(() => byMaturity(this.holdings.active()));
  protected readonly funds = computed(() => fundsAndStocks(this.holdings.active()));
  protected readonly frequencyText = frequencyText;
  protected readonly dues = computed(() =>
    dueItems(this.deposits.active(), this.holdings.active()),
  );
  protected readonly maturities = computed(() =>
    maturityItems(
      this.deposits.active(),
      this.holdings.active(),
      dayKey(Date.now(), this.wallets.zone()),
      MaturityDays,
    ),
  );

  protected readonly unit = (d: DepositOverview) => this.lookups.assetOf(d.terms.asset);

  constructor() {
    effect(() => {
      const wallet = this.session.session()?.walletId ?? null;
      untracked(() => {
        this.deposits.enter(wallet);
        this.holdings.enter(wallet);
        this.balances.enter(wallet);
        this.lookups.enter(wallet);
        this.walletAssets.enter(wallet);
      });
    });
  }

  protected retry(): void {
    void this.deposits.load();
    void this.holdings.load();
    void this.balances.load();
  }

  /** The balance of the deposit account in the deposit's asset; null while balances load, «0» when empty. */
  protected balanceOf(d: DepositOverview): string {
    const found = this.balances
      .byAccount()
      .get(d.terms.account)
      ?.find((b) => b.asset === d.terms.asset);
    return found?.amount ?? '0';
  }

  protected taxesOf(period: SchedulePeriod): string {
    return sumAmounts(period.taxes ?? []);
  }

  protected depositDetails(due: { deposit: DepositOverview; period: SchedulePeriod }): string {
    const t = due.deposit.terms;
    const rate = due.deposit.currentRate;
    return [periodText(due.period), rate ? percentText(rate) : '', interestToText(t.interestTo)]
      .filter(Boolean)
      .join(' · ');
  }

  protected kindText = paymentKindText;

  protected renewal(d: DepositOverview): string {
    const term = d.terms.term;
    if (!term || !d.terms.autoRenew) return $localize`:@@deposit.noRenewal:does not renew`;
    const text = termText(term, false);
    return $localize`:@@deposit.renewsFor:renews for ${text}:term:`;
  }

  protected maturityNote(item: MaturityItem): string {
    if (item.kind === 'deposit')
      return $localize`:@@instruments.depositKind:deposit · ${this.renewal(item.deposit)}:renewal:`;
    const h = item.holding;
    const face = h.bond
      ? formatAmount(h.bond.faceValue, this.lookups.assetOf(h.bond.faceAsset)).shown
      : '';
    const units = unitsText(h.units);
    return $localize`:@@instruments.bondKind:bond · ${units}:units: × ${face}:face:`;
  }

  protected termLine(d: DepositOverview): string {
    const t = d.terms;
    if (!t.term) return $localize`:@@deposit.noTermShort:no term`;
    const until = d.nextMaturity ? shortDate(d.nextMaturity) : '';
    const text = d.nextMaturity
      ? $localize`:@@deposit.until:until ${until}:date:`
      : termText(t.term, false);
    return t.autoRenew ? $localize`:@@deposit.untilRenews:${text}:term: · renews` : text;
  }

  protected day(iso: string): string {
    return dayMonth(iso);
  }

  protected faceAsset(h: HoldingOverview) {
    return this.lookups.assetOf(h.bond?.faceAsset ?? ('' as never));
  }

  /** What a fund or stock pays in: its last announced payment's asset. */
  protected payAsset(h: HoldingOverview) {
    return this.lookups.assetOf(h.distributions?.asset ?? ('' as never));
  }

  protected isCoupon(type: HoldingPayment['type']): boolean {
    return type === 'Coupon';
  }

  protected record(item: DueItem): void {
    if (item.kind === 'deposit') {
      const data: RecordDialogData = {
        subject: item.deposit.subject,
        terms: item.deposit.terms,
        period: item.period,
      };
      this.dialogs.open<SchedulePeriod, RecordDialogData>(RecordDialog, data);
    }
  }
}
