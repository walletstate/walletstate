// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import type { ApiCall } from './client';
import type { DisableAssetError, EnableAssetError, ListWalletAssetsError, MoveWalletAssetError, UpdateWalletAssetError } from './errors';
import type { AssetId, EnableAssetBody, MoveWalletAssetBody, UpdateWalletAssetBody, WalletAssetView } from './model';

@Injectable({ providedIn: 'root' })
export class WalletAssetsApi {
  private readonly http = inject(HttpClient);

  disableAsset(assetId: AssetId): ApiCall<WalletAssetView, DisableAssetError> {
    return this.http.request<WalletAssetView>('POST', `/api/wallet-assets/${encodeURIComponent(assetId)}/disable`);
  }

  enableAsset(body: EnableAssetBody): ApiCall<WalletAssetView, EnableAssetError> {
    return this.http.request<WalletAssetView>('POST', `/api/wallet-assets`, { body });
  }

  listWalletAssets(): ApiCall<readonly WalletAssetView[], ListWalletAssetsError> {
    return this.http.request<readonly WalletAssetView[]>('GET', `/api/wallet-assets`);
  }

  moveWalletAsset(assetId: AssetId, body: MoveWalletAssetBody): ApiCall<WalletAssetView, MoveWalletAssetError> {
    return this.http.request<WalletAssetView>('POST', `/api/wallet-assets/${encodeURIComponent(assetId)}/move`, { body });
  }

  updateWalletAsset(assetId: AssetId, body: UpdateWalletAssetBody): ApiCall<WalletAssetView, UpdateWalletAssetError> {
    return this.http.request<WalletAssetView>('PUT', `/api/wallet-assets/${encodeURIComponent(assetId)}`, { body });
  }
}
