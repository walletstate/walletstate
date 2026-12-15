// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import type { ApiCall } from './client';
import type { GetDistributionsError, RemoveDistributionsError, SetDistributionsError } from './errors';
import type { AssetId, Distributions, DistributionsBody } from './model';

@Injectable({ providedIn: 'root' })
export class DistributionsApi {
  private readonly http = inject(HttpClient);

  getDistributions(assetId: AssetId): ApiCall<Distributions, GetDistributionsError> {
    return this.http.request<Distributions>('GET', `/api/assets/${encodeURIComponent(assetId)}/distributions`);
  }

  removeDistributions(assetId: AssetId): ApiCall<void, RemoveDistributionsError> {
    return this.http.request<void>('DELETE', `/api/assets/${encodeURIComponent(assetId)}/distributions`);
  }

  setDistributions(assetId: AssetId, body: DistributionsBody): ApiCall<Distributions, SetDistributionsError> {
    return this.http.request<Distributions>('PUT', `/api/assets/${encodeURIComponent(assetId)}/distributions`, { body });
  }
}
