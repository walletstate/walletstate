// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import { queryParams, type ApiCall } from './client';
import type { GetHoldingLinkCandidatesError, GetHoldingScheduleError, GetHoldingSettingsError, LinkHoldingPaymentError, ListHoldingsError, RecordHoldingPaymentError, RemoveHoldingSettingsError, ReopenHoldingPaymentError, SetHoldingSettingsError, SkipHoldingPaymentError } from './errors';
import type { HoldingOverview, HoldingScheduleView, HoldingSettings, HoldingSettingsBody, LinkBody, LinkCandidate, PartKeyBody, PaymentBody, PaymentPart, SubjectId } from './model';

@Injectable({ providedIn: 'root' })
export class HoldingsApi {
  private readonly http = inject(HttpClient);

  getHoldingLinkCandidates(subjectId: SubjectId, query: { readonly date?: string; readonly type?: string; readonly account?: string; readonly q?: string } = {}): ApiCall<readonly LinkCandidate[], GetHoldingLinkCandidatesError> {
    return this.http.request<readonly LinkCandidate[]>('GET', `/api/subjects/${encodeURIComponent(subjectId)}/holding/payments/candidates`, { params: queryParams(query) });
  }

  getHoldingSchedule(subjectId: SubjectId): ApiCall<HoldingScheduleView, GetHoldingScheduleError> {
    return this.http.request<HoldingScheduleView>('GET', `/api/subjects/${encodeURIComponent(subjectId)}/holding/schedule`);
  }

  getHoldingSettings(subjectId: SubjectId): ApiCall<HoldingSettings, GetHoldingSettingsError> {
    return this.http.request<HoldingSettings>('GET', `/api/subjects/${encodeURIComponent(subjectId)}/holding`);
  }

  linkHoldingPayment(subjectId: SubjectId, body: LinkBody): ApiCall<PaymentPart, LinkHoldingPaymentError> {
    return this.http.request<PaymentPart>('POST', `/api/subjects/${encodeURIComponent(subjectId)}/holding/payments/link`, { body });
  }

  listHoldings(): ApiCall<readonly HoldingOverview[], ListHoldingsError> {
    return this.http.request<readonly HoldingOverview[]>('GET', `/api/holdings`);
  }

  recordHoldingPayment(subjectId: SubjectId, body: PaymentBody): ApiCall<PaymentPart, RecordHoldingPaymentError> {
    return this.http.request<PaymentPart>('POST', `/api/subjects/${encodeURIComponent(subjectId)}/holding/payments`, { body });
  }

  removeHoldingSettings(subjectId: SubjectId): ApiCall<void, RemoveHoldingSettingsError> {
    return this.http.request<void>('DELETE', `/api/subjects/${encodeURIComponent(subjectId)}/holding`);
  }

  reopenHoldingPayment(subjectId: SubjectId, body: PartKeyBody): ApiCall<PaymentPart, ReopenHoldingPaymentError> {
    return this.http.request<PaymentPart>('POST', `/api/subjects/${encodeURIComponent(subjectId)}/holding/payments/reopen`, { body });
  }

  setHoldingSettings(subjectId: SubjectId, body: HoldingSettingsBody): ApiCall<HoldingSettings, SetHoldingSettingsError> {
    return this.http.request<HoldingSettings>('PUT', `/api/subjects/${encodeURIComponent(subjectId)}/holding`, { body });
  }

  skipHoldingPayment(subjectId: SubjectId, body: PartKeyBody): ApiCall<PaymentPart, SkipHoldingPaymentError> {
    return this.http.request<PaymentPart>('POST', `/api/subjects/${encodeURIComponent(subjectId)}/holding/payments/skip`, { body });
  }
}
