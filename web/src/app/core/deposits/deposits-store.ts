import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';

import {
  type AccrualBody,
  type ApiError,
  DepositsApi,
  type DepositOverview,
  type DepositTermsBody,
  type SubjectId,
  type WalletId,
} from '../../api/generated';
import type { ApiFailure } from '../http/api-failure';
import { EntriesStore } from '../entries/entries-store';
import { request } from '../http/api-result';

export type DepositsStatus = 'loading' | 'ready' | 'failed';

/** The deposits of the current wallet with their terms, and the writes that change them; every write loads the overview again. */
@Injectable({ providedIn: 'root' })
export class DepositsStore {
  private readonly api = inject(DepositsApi);
  private readonly entries = inject(EntriesStore);
  private wallet: WalletId | null | undefined;
  private asked = 0;

  readonly list = signal<readonly DepositOverview[]>([]);
  readonly status = signal<DepositsStatus>('loading');
  /** Why the last request failed; a list that was loaded before stays, with the status `ready`. */
  readonly failure = signal<ApiFailure<ApiError> | null>(null);
  readonly index = computed(() => new Map(this.list().map((d) => [d.subject.id, d] as const)));

  /** The deposits that are not archived. */
  readonly active = computed(() => this.list().filter((d) => d.subject.isActive));
  /** The accruals to record, over the active deposits: the number the «Депозити» tab shows. */
  readonly dueTotal = computed(() => this.active().reduce((n, d) => n + d.due.length, 0));
  /** The active deposit whose terms changed last: new terms start from its taxes, income category and day basis. */
  readonly latest = computed(() =>
    this.active().reduce<DepositOverview | undefined>(
      (best, d) => (!best || d.terms.updatedAt > best.terms.updatedAt ? d : best),
      undefined,
    ),
  );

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

  of(id: SubjectId): DepositOverview | undefined {
    return this.index().get(id);
  }

  async load(): Promise<void> {
    this.status.set('loading');
    this.failure.set(null);
    await this.reload();
  }

  async reload(): Promise<void> {
    const wallet = this.wallet;
    const turn = ++this.asked;
    const r = await request(this.api.listDeposits());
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

  terms(id: SubjectId) {
    return request(this.api.getDepositTerms(id));
  }

  schedule(id: SubjectId, until?: string) {
    return request(this.api.getDepositSchedule(id, until ? { until } : {}));
  }

  async set(id: SubjectId, body: DepositTermsBody) {
    const r = await request(this.api.setDepositTerms(id, body));
    if (r.ok) await this.reload();
    return r;
  }

  async remove(id: SubjectId) {
    const r = await request(this.api.removeDepositTerms(id));
    if (r.ok) await this.reload();
    return r;
  }

  /** Records an accrual. The caller tells the entries store (`changed`), which reloads the overview once. */
  record(id: SubjectId, body: AccrualBody) {
    return request(this.api.recordDepositAccrual(id, body));
  }
}
