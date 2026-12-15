// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import { queryParams, type ApiCall } from './client';
import type { GetDepositScheduleError, GetDepositTermsError, ListDepositsError, RecordDepositAccrualError, RemoveDepositTermsError, SetDepositTermsError } from './errors';
import type { AccrualBody, DepositOverview, DepositTerms, DepositTermsBody, SchedulePeriod, SubjectId } from './model';

@Injectable({ providedIn: 'root' })
export class DepositsApi {
  private readonly http = inject(HttpClient);

  getDepositSchedule(subjectId: SubjectId, query: { readonly until?: string } = {}): ApiCall<readonly SchedulePeriod[], GetDepositScheduleError> {
    return this.http.request<readonly SchedulePeriod[]>('GET', `/api/subjects/${encodeURIComponent(subjectId)}/deposit/schedule`, { params: queryParams(query) });
  }

  getDepositTerms(subjectId: SubjectId): ApiCall<DepositTerms, GetDepositTermsError> {
    return this.http.request<DepositTerms>('GET', `/api/subjects/${encodeURIComponent(subjectId)}/deposit`);
  }

  listDeposits(): ApiCall<readonly DepositOverview[], ListDepositsError> {
    return this.http.request<readonly DepositOverview[]>('GET', `/api/deposits`);
  }

  recordDepositAccrual(subjectId: SubjectId, body: AccrualBody): ApiCall<SchedulePeriod, RecordDepositAccrualError> {
    return this.http.request<SchedulePeriod>('POST', `/api/subjects/${encodeURIComponent(subjectId)}/deposit/accruals`, { body });
  }

  removeDepositTerms(subjectId: SubjectId): ApiCall<void, RemoveDepositTermsError> {
    return this.http.request<void>('DELETE', `/api/subjects/${encodeURIComponent(subjectId)}/deposit`);
  }

  setDepositTerms(subjectId: SubjectId, body: DepositTermsBody): ApiCall<DepositTerms, SetDepositTermsError> {
    return this.http.request<DepositTerms>('PUT', `/api/subjects/${encodeURIComponent(subjectId)}/deposit`, { body });
  }
}
