import { Injectable, computed, inject } from '@angular/core';

import {
  type HoldingOverview,
  type HoldingSettingsBody,
  HoldingsApi,
  type LinkBody,
  type PartKeyBody,
  type PaymentBody,
  type SubjectId,
  type SubjectKind,
} from '../../api/generated';
import { request } from '../http/api-result';
import { dueCount } from './holding-parts';
import { OverviewList } from '../subjects/overview-list';

/** The holdings of the current wallet (subjects with payout settings) and the writes that change them; every write loads the overview again. */
@Injectable({ providedIn: 'root' })
export class HoldingsStore extends OverviewList<HoldingOverview> {
  private readonly api = inject(HoldingsApi);

  /** The payment parts to close, over the active holdings. */
  readonly dueTotal = computed(() => this.active().reduce((n, h) => n + dueCount(h.due), 0));

  protected fetch() {
    return request(this.api.listHoldings());
  }

  /** The active holding of this kind whose settings changed last: new settings start from its account, category and taxes. */
  latest(kind: SubjectKind, except?: SubjectId): HoldingOverview | undefined {
    return this.active()
      .filter((h) => h.kind === kind && h.subject.id !== except)
      .reduce<HoldingOverview | undefined>(
        (best, h) => (!best || h.settings.updatedAt > best.settings.updatedAt ? h : best),
        undefined,
      );
  }

  settings(id: SubjectId) {
    return request(this.api.getHoldingSettings(id));
  }

  schedule(id: SubjectId) {
    return request(this.api.getHoldingSchedule(id));
  }

  async set(id: SubjectId, body: HoldingSettingsBody) {
    const r = await request(this.api.setHoldingSettings(id, body));
    if (r.ok) await this.reload();
    return r;
  }

  async remove(id: SubjectId) {
    const r = await request(this.api.removeHoldingSettings(id));
    if (r.ok) await this.reload();
    return r;
  }

  /** Records a payment part. The caller tells the entries store (`changed`), which reloads the overview once. */
  record(id: SubjectId, body: PaymentBody) {
    return request(this.api.recordHoldingPayment(id, body));
  }

  /** Links an entry to a part; like `record`, the caller tells the entries store. */
  link(id: SubjectId, body: LinkBody) {
    return request(this.api.linkHoldingPayment(id, body));
  }

  skip(id: SubjectId, body: PartKeyBody) {
    return request(this.api.skipHoldingPayment(id, body));
  }

  reopen(id: SubjectId, body: PartKeyBody) {
    return request(this.api.reopenHoldingPayment(id, body));
  }

  /** The entries a part can be linked to, closest first; `q` searches beyond the date window. */
  candidates(id: SubjectId, key: PartKeyBody, q?: string) {
    return request(
      this.api.getHoldingLinkCandidates(id, {
        date: key.date,
        type: key.type,
        account: key.account,
        ...(q ? { q } : {}),
      }),
    );
  }
}
