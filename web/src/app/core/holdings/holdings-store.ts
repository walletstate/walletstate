import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';

import {
  type ApiError,
  type HoldingOverview,
  type HoldingSettingsBody,
  HoldingsApi,
  type LinkBody,
  type PartKeyBody,
  type PaymentBody,
  type SubjectId,
  type SubjectKind,
  type WalletId,
} from '../../api/generated';
import { EntriesStore } from '../entries/entries-store';
import type { ApiFailure } from '../http/api-failure';
import { request } from '../http/api-result';
import { dueCount } from './holding-parts';

export type HoldingsStatus = 'loading' | 'ready' | 'failed';

/** The holdings of the current wallet (subjects with payout settings) and the writes that change them; every write loads the overview again. */
@Injectable({ providedIn: 'root' })
export class HoldingsStore {
  private readonly api = inject(HoldingsApi);
  private readonly entries = inject(EntriesStore);
  private wallet: WalletId | null | undefined;
  private asked = 0;

  readonly list = signal<readonly HoldingOverview[]>([]);
  readonly status = signal<HoldingsStatus>('loading');
  /** Why the last request failed; a list that was loaded before stays, with the status `ready`. */
  readonly failure = signal<ApiFailure<ApiError> | null>(null);
  readonly index = computed(() => new Map(this.list().map((h) => [h.subject.id, h] as const)));

  /** The holdings that are not archived. */
  readonly active = computed(() => this.list().filter((h) => h.subject.isActive));
  /** The payment parts to close, over the active holdings. */
  readonly dueTotal = computed(() => this.active().reduce((n, h) => n + dueCount(h.due), 0));

  constructor() {
    let seen = this.entries.written();
    effect(() => {
      const written = this.entries.written();
      untracked(() => {
        if (written === seen) return;
        seen = written;
        if (this.wallet !== undefined) void this.reload();
      });
    });
  }

  /** Makes the overview belong to `wallet`; loads again whenever a page asks. */
  enter(wallet: WalletId | null): void {
    if (wallet === this.wallet) {
      void this.reload();
      return;
    }
    this.wallet = wallet;
    this.list.set([]);
    this.status.set('loading');
    void this.load();
  }

  of(id: SubjectId): HoldingOverview | undefined {
    return this.index().get(id);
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

  async load(): Promise<void> {
    this.status.set('loading');
    this.failure.set(null);
    await this.reload();
  }

  async reload(): Promise<void> {
    const wallet = this.wallet;
    const turn = ++this.asked;
    const r = await request(this.api.listHoldings());
    if (wallet !== this.wallet || turn !== this.asked) return;
    if (r.ok) {
      this.list.set(r.value);
      this.failure.set(null);
      this.status.set('ready');
    } else {
      this.failure.set(r.failure);
      if (this.status() !== 'ready') this.status.set('failed');
    }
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
