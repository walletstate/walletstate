// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import { queryParams, type ApiCall } from './client';
import type { CreateAssetError, GetAssetError, ListAssetsError, UpdateAssetError } from './errors';
import type { AssetData, AssetId, AssetPage, AssetUpdate, AssetView } from './model';

@Injectable({ providedIn: 'root' })
export class AssetsApi {
  private readonly http = inject(HttpClient);

  createAsset(body: AssetData): ApiCall<AssetView, CreateAssetError> {
    return this.http.request<AssetView>('POST', `/api/assets`, { body });
  }

  getAsset(assetId: AssetId): ApiCall<AssetView, GetAssetError> {
    return this.http.request<AssetView>('GET', `/api/assets/${encodeURIComponent(assetId)}`);
  }

  listAssets(query: { readonly q?: string; readonly type?: readonly string[]; readonly scope?: string; readonly includeRetired?: boolean; readonly limit?: number; readonly cursor?: string } = {}): ApiCall<AssetPage, ListAssetsError> {
    return this.http.request<AssetPage>('GET', `/api/assets`, { params: queryParams(query) });
  }

  updateAsset(assetId: AssetId, body: AssetUpdate): ApiCall<AssetView, UpdateAssetError> {
    return this.http.request<AssetView>('PUT', `/api/assets/${encodeURIComponent(assetId)}`, { body });
  }
}
