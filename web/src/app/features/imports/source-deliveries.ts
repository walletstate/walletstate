import { Component, computed, inject } from '@angular/core';

import type { DeliveryView, ItemStatus } from '../../api/generated';
import { errorText } from '../../core/errors/error-text';
import { Wallets } from '../../core/wallet/wallets';
import { Button } from '../../ui/button/button';
import { Dialogs } from '../../ui/dialog/dialog';
import { Pill } from '../../ui/pill/pill';
import { ErrorState, SkeletonRows } from '../../ui/states/states';
import { Toasts } from '../../ui/toast/toast';
import { PayloadDialog, type PayloadData } from './payload-dialog';
import { SourceFeed } from './source-feed';
import { statusTone, whenText } from './source-text';

/** The deliveries of a source, newest first: when, how many rows came out, and what they became; a row opens the raw payload. */
@Component({
  selector: 'ws-source-deliveries',
  imports: [Button, ErrorState, Pill, SkeletonRows],
  templateUrl: './source-deliveries.html',
  styles: `
    .src-h {
      margin: 0;
      font-size: 15px;
    }
    .dl-row {
      width: 100%;
      background: none;
      border: 0;
      border-bottom: 1px solid var(--border);
      font: inherit;
      color: inherit;
      text-align: left;
    }
    .dl-row:focus-visible {
      outline: none;
      box-shadow: var(--ring);
    }
    .dl-meta {
      display: flex;
      gap: var(--sp-2);
      align-items: center;
      flex-wrap: wrap;
    }
  `,
})
export class SourceDeliveries {
  protected readonly feed = inject(SourceFeed);
  private readonly wallets = inject(Wallets);
  private readonly dialogs = inject(Dialogs);
  private readonly toasts = inject(Toasts);

  protected readonly rows = computed(() =>
    this.feed.deliveries().map((d) => ({
      delivery: d,
      when: whenText(d.receivedAt, this.wallets.zone()),
      total: d.counts.reduce((sum, c) => sum + c.count, 0),
      counts: d.counts.filter((c) => c.count > 0),
    })),
  );

  protected tone(status: ItemStatus) {
    return statusTone(status);
  }

  protected problem(d: DeliveryView): string | null {
    const p = d.problem;
    if (!p) return null;
    return p.kind === 'TooLarge'
      ? $localize`:@@delivery.tooLarge:Too large: the payload was not kept`
      : $localize`:@@delivery.unreadable:Cannot be read: ${p.reason}:reason:`;
  }

  protected reload(): void {
    void this.feed.refresh();
  }

  protected more(): void {
    void this.feed.moreDeliveries();
  }

  protected async open(delivery: DeliveryView): Promise<void> {
    const r = await this.feed.payload(delivery);
    if (!r.ok) {
      this.toasts.show(
        'err',
        $localize`:@@delivery.loadFailed:Could not load the delivery`,
        errorText(r.failure).message,
      );
      return;
    }
    const data: PayloadData = {
      when: whenText(delivery.receivedAt, this.wallets.zone()),
      payload: r.value.payload ?? null,
    };
    this.dialogs.open(PayloadDialog, data);
  }
}
