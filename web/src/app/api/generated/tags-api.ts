// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import { queryParams, type ApiCall } from './client';
import type { ListTagsError } from './errors';
import type { TagSummary } from './model';

@Injectable({ providedIn: 'root' })
export class TagsApi {
  private readonly http = inject(HttpClient);

  listTags(query: { readonly entity?: string } = {}): ApiCall<readonly TagSummary[], ListTagsError> {
    return this.http.request<readonly TagSummary[]>('GET', `/api/tags`, { params: queryParams(query) });
  }
}
