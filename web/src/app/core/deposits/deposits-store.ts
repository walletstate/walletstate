import { Injectable, computed, inject } from '@angular/core';

import {
  type AccrualBody,
  DepositsApi,
  type DepositOverview,
  type DepositTermsBody,
  type SubjectId,
} from '../../api/generated';
import { request } from '../http/api-result';
import { OverviewList } from '../subjects/overview-list';

/** The deposits of the current wallet with their terms, and the writes that change them; every write loads the overview again. */
@Injectable({ providedIn: 'root' })
export class DepositsStore extends OverviewList<DepositOverview> {
  private readonly api = inject(DepositsApi);

  /** The accruals to record, over the active deposits: the number the «Депозити» tab shows. */
  readonly dueTotal = computed(() => this.active().reduce((n, d) => n + d.due.length, 0));
  /** The active deposit whose terms changed last: new terms start from its taxes, income category and day basis. */
  readonly latest = computed(() =>
    this.active().reduce<DepositOverview | undefined>(
      (best, d) => (!best || d.terms.updatedAt > best.terms.updatedAt ? d : best),
      undefined,
    ),
  );

  protected fetch() {
    return request(this.api.listDeposits());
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
