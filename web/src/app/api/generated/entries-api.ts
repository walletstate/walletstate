// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import { queryParams, type ApiCall } from './client';
import type { CreateEntryError, CreateSimpleEntryError, DeleteEntryError, GetEntryError, ListAccountPostingsError, ListBalancesError, ListEntriesError, ListEntryVersionsError, UpdateEntryError, UpdateSimpleEntryError } from './errors';
import type { AccountBalance, AccountId, EntryBody, EntryId, EntryPage, EntryVersionView, EntryView, RegisterPage, SimpleEntryBody, UpdateEntryBody, UpdateSimpleEntryBody } from './model';

@Injectable({ providedIn: 'root' })
export class EntriesApi {
  private readonly http = inject(HttpClient);

  createEntry(body: EntryBody): ApiCall<EntryView, CreateEntryError> {
    return this.http.request<EntryView>('POST', `/api/entries`, { body });
  }

  createSimpleEntry(body: SimpleEntryBody): ApiCall<EntryView, CreateSimpleEntryError> {
    return this.http.request<EntryView>('POST', `/api/entries/simple`, { body });
  }

  deleteEntry(entryId: EntryId, query: { readonly version: number }): ApiCall<void, DeleteEntryError> {
    return this.http.request<void>('DELETE', `/api/entries/${encodeURIComponent(entryId)}`, { params: queryParams(query) });
  }

  getEntry(entryId: EntryId): ApiCall<EntryView, GetEntryError> {
    return this.http.request<EntryView>('GET', `/api/entries/${encodeURIComponent(entryId)}`);
  }

  listAccountPostings(accountId: AccountId, query: { readonly limit?: number; readonly cursor?: string; readonly q?: string; readonly period?: string; readonly from?: string; readonly to?: string; readonly kind?: readonly string[]; readonly account?: readonly string[]; readonly category?: readonly string[]; readonly asset?: readonly string[]; readonly subject?: readonly string[]; readonly folder?: readonly string[]; readonly tag?: readonly string[]; readonly amountMin?: string; readonly amountMax?: string } = {}): ApiCall<RegisterPage, ListAccountPostingsError> {
    return this.http.request<RegisterPage>('GET', `/api/accounts/${encodeURIComponent(accountId)}/postings`, { params: queryParams(query) });
  }

  listBalances(query: { readonly at?: string; readonly account?: string } = {}): ApiCall<readonly AccountBalance[], ListBalancesError> {
    return this.http.request<readonly AccountBalance[]>('GET', `/api/balances`, { params: queryParams(query) });
  }

  listEntries(query: { readonly limit?: number; readonly cursor?: string; readonly q?: string; readonly period?: string; readonly from?: string; readonly to?: string; readonly kind?: readonly string[]; readonly account?: readonly string[]; readonly category?: readonly string[]; readonly asset?: readonly string[]; readonly subject?: readonly string[]; readonly folder?: readonly string[]; readonly tag?: readonly string[]; readonly amountMin?: string; readonly amountMax?: string } = {}): ApiCall<EntryPage, ListEntriesError> {
    return this.http.request<EntryPage>('GET', `/api/entries`, { params: queryParams(query) });
  }

  listEntryVersions(entryId: EntryId): ApiCall<readonly EntryVersionView[], ListEntryVersionsError> {
    return this.http.request<readonly EntryVersionView[]>('GET', `/api/entries/${encodeURIComponent(entryId)}/versions`);
  }

  updateEntry(entryId: EntryId, body: UpdateEntryBody): ApiCall<EntryView, UpdateEntryError> {
    return this.http.request<EntryView>('PUT', `/api/entries/${encodeURIComponent(entryId)}`, { body });
  }

  updateSimpleEntry(entryId: EntryId, body: UpdateSimpleEntryBody): ApiCall<EntryView, UpdateSimpleEntryError> {
    return this.http.request<EntryView>('PUT', `/api/entries/${encodeURIComponent(entryId)}/simple`, { body });
  }
}
