// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import { queryParams, type ApiCall } from './client';
import type { CreateProbeError, GetProbeError, LabelProbeError, ListProbesError, RemoveProbeError, StartProbeSessionError } from './errors';
import type { CreateProbe, LabelProbe, Probe, ProbeId, ProbeItem, ProbePage } from './model';

@Injectable({ providedIn: 'root' })
export class ProbeApi {
  private readonly http = inject(HttpClient);

  createProbe(body: CreateProbe): ApiCall<Probe, CreateProbeError> {
    return this.http.request<Probe>('POST', `/probe`, { body });
  }

  getProbe(id: ProbeId): ApiCall<Probe, GetProbeError> {
    return this.http.request<Probe>('GET', `/probe/${encodeURIComponent(id)}`);
  }

  labelProbe(id: ProbeId, body: LabelProbe): ApiCall<ProbeItem, LabelProbeError> {
    return this.http.request<ProbeItem>('PUT', `/probe/${encodeURIComponent(id)}/label`, { body });
  }

  listProbes(query: { readonly q?: string; readonly kind?: readonly string[]; readonly limit?: number; readonly cursor?: string } = {}): ApiCall<ProbePage, ListProbesError> {
    return this.http.request<ProbePage>('GET', `/probe`, { params: queryParams(query) });
  }

  removeProbe(id: ProbeId): ApiCall<void, RemoveProbeError> {
    return this.http.request<void>('DELETE', `/probe/${encodeURIComponent(id)}`);
  }

  startProbeSession(): ApiCall<Probe, StartProbeSessionError> {
    return this.http.request<Probe>('POST', `/probe/session`);
  }
}
