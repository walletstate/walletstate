// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import type { ApiCall } from './client';
import type { GetBondTermsError, RemoveBondTermsError, SetBondTermsError } from './errors';
import type { AssetId, BondTerms, BondTermsBody } from './model';

@Injectable({ providedIn: 'root' })
export class BondsApi {
  private readonly http = inject(HttpClient);

  getBondTerms(assetId: AssetId): ApiCall<BondTerms, GetBondTermsError> {
    return this.http.request<BondTerms>('GET', `/api/assets/${encodeURIComponent(assetId)}/bond`);
  }

  removeBondTerms(assetId: AssetId): ApiCall<void, RemoveBondTermsError> {
    return this.http.request<void>('DELETE', `/api/assets/${encodeURIComponent(assetId)}/bond`);
  }

  setBondTerms(assetId: AssetId, body: BondTermsBody): ApiCall<BondTerms, SetBondTermsError> {
    return this.http.request<BondTerms>('PUT', `/api/assets/${encodeURIComponent(assetId)}/bond`, { body });
  }
}
