// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import { queryParams, type ApiCall } from './client';
import type { CreateSubjectError, GetSubjectReportError, ListSubjectsError, MoveSubjectError, ReactivateSubjectError, RetireSubjectError, UpdateSubjectError } from './errors';
import type { CreateSubjectBody, MoveSubjectBody, SubjectId, SubjectReport, SubjectView, UpdateSubjectBody } from './model';

@Injectable({ providedIn: 'root' })
export class SubjectsApi {
  private readonly http = inject(HttpClient);

  createSubject(body: CreateSubjectBody): ApiCall<SubjectView, CreateSubjectError> {
    return this.http.request<SubjectView>('POST', `/api/subjects`, { body });
  }

  getSubjectReport(subjectId: SubjectId, query: { readonly period?: string; readonly from?: string; readonly to?: string } = {}): ApiCall<SubjectReport, GetSubjectReportError> {
    return this.http.request<SubjectReport>('GET', `/api/subjects/${encodeURIComponent(subjectId)}/report`, { params: queryParams(query) });
  }

  listSubjects(): ApiCall<readonly SubjectView[], ListSubjectsError> {
    return this.http.request<readonly SubjectView[]>('GET', `/api/subjects`);
  }

  moveSubject(subjectId: SubjectId, body: MoveSubjectBody): ApiCall<SubjectView, MoveSubjectError> {
    return this.http.request<SubjectView>('POST', `/api/subjects/${encodeURIComponent(subjectId)}/move`, { body });
  }

  reactivateSubject(subjectId: SubjectId): ApiCall<SubjectView, ReactivateSubjectError> {
    return this.http.request<SubjectView>('POST', `/api/subjects/${encodeURIComponent(subjectId)}/reactivate`);
  }

  retireSubject(subjectId: SubjectId): ApiCall<SubjectView, RetireSubjectError> {
    return this.http.request<SubjectView>('POST', `/api/subjects/${encodeURIComponent(subjectId)}/retire`);
  }

  updateSubject(subjectId: SubjectId, body: UpdateSubjectBody): ApiCall<SubjectView, UpdateSubjectError> {
    return this.http.request<SubjectView>('PUT', `/api/subjects/${encodeURIComponent(subjectId)}`, { body });
  }
}
