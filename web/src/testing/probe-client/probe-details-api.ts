// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import { queryParams, type ApiCall } from './client';
import type { GetProbeDetailsError } from './errors';
import type { ProbeDetails, ProbeId } from './model';

@Injectable({ providedIn: 'root' })
export class ProbeDetailsApi {
  private readonly http = inject(HttpClient);

  /** The URL of getProbeBlob's response body. */
  probeBlobUrl(id: ProbeId): string {
    return `/probe/${encodeURIComponent(id)}/blob`;
  }

  getProbeDetails(id: ProbeId, query: { readonly limit?: number; readonly tag?: readonly string[] } = {}): ApiCall<ProbeDetails, GetProbeDetailsError> {
    return this.http.request<ProbeDetails>('GET', `/probe/${encodeURIComponent(id)}/details`, { params: queryParams(query) });
  }
}
