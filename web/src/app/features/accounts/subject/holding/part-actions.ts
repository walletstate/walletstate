import { Injectable, inject } from '@angular/core';

import type {
  ApiError,
  HoldingPayment,
  HoldingSettings,
  PaymentPart,
  SubjectView,
} from '../../../../api/generated';
import { EntriesStore } from '../../../../core/entries/entries-store';
import { errorText } from '../../../../core/errors/error-text';
import type { ApiResult } from '../../../../core/http/api-result';
import { partKey } from '../../../../core/holdings/holding-parts';
import { HoldingsStore } from '../../../../core/holdings/holdings-store';
import { watchPhone } from '../../../../core/page/breakpoints';
import { Dialogs } from '../../../../ui/dialog/dialog';
import { Toasts } from '../../../../ui/toast/toast';
import { HoldingRecordDialog, type HoldingRecordData } from './holding-record-dialog';
import { LinkPaymentDialog, type LinkPaymentData } from './link-payment-dialog';
import { PayoutDialog, type PayoutDialogData } from './payout-dialog';

/** The holding a part belongs to: the subject and its payout settings. */
export interface PartHolding {
  readonly subject: SubjectView;
  readonly settings: HoldingSettings;
}

/** What a member does with a payment part: record it, link an entry, skip it, return it or set where it is paid. */
@Injectable({ providedIn: 'root' })
export class PartActions {
  private readonly dialogs = inject(Dialogs);
  private readonly holdings = inject(HoldingsStore);
  private readonly entries = inject(EntriesStore);
  private readonly toasts = inject(Toasts);
  private readonly phone = watchPhone();

  record(holding: PartHolding, payment: HoldingPayment, part: PaymentPart): void {
    const data: HoldingRecordData = { ...holding, payment, part };
    this.dialogs.open<PaymentPart, HoldingRecordData>(HoldingRecordDialog, data);
  }

  link(holding: PartHolding, payment: HoldingPayment, part: PaymentPart): void {
    const data: LinkPaymentData = { ...holding, payment, part };
    this.dialogs.open<PaymentPart, LinkPaymentData>(
      LinkPaymentDialog,
      data,
      this.phone() ? { fullscreen: true } : { width: 760 },
    );
  }

  /** Opens the payout settings, where the part's account gets a payout account. */
  payout(holding: PartHolding): void {
    this.dialogs.open<HoldingSettings, PayoutDialogData>(PayoutDialog, {
      subject: holding.subject,
    });
  }

  async skip(holding: PartHolding, payment: HoldingPayment, part: PaymentPart): Promise<void> {
    const r = await this.holdings.skip(holding.subject.id, partKey(payment, part));
    await this.after(
      r,
      $localize`:@@holding.skipped:Payment skipped`,
      $localize`:@@holding.skipFailed:Could not skip the payment`,
    );
  }

  async reopen(holding: PartHolding, payment: HoldingPayment, part: PaymentPart): Promise<void> {
    const r = await this.holdings.reopen(holding.subject.id, partKey(payment, part));
    await this.after(
      r,
      $localize`:@@holding.returned:Payment returned to record`,
      $localize`:@@holding.returnFailed:Could not return the payment`,
    );
  }

  private async after(
    r: ApiResult<unknown, ApiError>,
    done: string,
    failed: string,
  ): Promise<void> {
    if (r.ok) this.toasts.show('ok', done);
    else this.toasts.show('err', failed, errorText(r.failure).message);
    await this.entries.changed();
  }
}
