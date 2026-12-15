// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import { queryParams, type ApiCall } from './client';
import type { CreateUnsortedMergeError, DismissUnsortedPairError, GetUnsortedSummaryError, ListUnsortedError, ListUnsortedMergesError, ListUnsortedPairsError, UndoUnsortedMergeError } from './errors';
import type { DismissBody, EntryId, EntryPage, EntryView, MergeBody, MergePage, PairView, UndoBody, UnsortedSummary } from './model';

@Injectable({ providedIn: 'root' })
export class UnsortedApi {
  private readonly http = inject(HttpClient);

  createUnsortedMerge(body: MergeBody): ApiCall<EntryView, CreateUnsortedMergeError> {
    return this.http.request<EntryView>('POST', `/api/unsorted/merges`, { body });
  }

  dismissUnsortedPair(body: DismissBody): ApiCall<void, DismissUnsortedPairError> {
    return this.http.request<void>('POST', `/api/unsorted/dismissals`, { body });
  }

  getUnsortedSummary(): ApiCall<UnsortedSummary, GetUnsortedSummaryError> {
    return this.http.request<UnsortedSummary>('GET', `/api/unsorted/summary`);
  }

  listUnsorted(query: { readonly limit?: number; readonly cursor?: string } = {}): ApiCall<EntryPage, ListUnsortedError> {
    return this.http.request<EntryPage>('GET', `/api/unsorted`, { params: queryParams(query) });
  }

  listUnsortedMerges(query: { readonly limit?: number; readonly cursor?: string; readonly of?: string } = {}): ApiCall<MergePage, ListUnsortedMergesError> {
    return this.http.request<MergePage>('GET', `/api/unsorted/merges`, { params: queryParams(query) });
  }

  listUnsortedPairs(): ApiCall<readonly PairView[], ListUnsortedPairsError> {
    return this.http.request<readonly PairView[]>('GET', `/api/unsorted/pairs`);
  }

  undoUnsortedMerge(entryId: EntryId, body: UndoBody): ApiCall<PairView, UndoUnsortedMergeError> {
    return this.http.request<PairView>('POST', `/api/unsorted/merges/${encodeURIComponent(entryId)}/undo`, { body });
  }
}
