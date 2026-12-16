// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import { queryParams, type ApiCall } from './client';
import type { AddPriceJobAssetError, ChangePriceJobAssetError, CreateGlobalAssetError, CreateMarketPriceError, DeleteMarketPriceError, EditGlobalIconError, GetGlobalBondTermsError, GetGlobalDistributionsError, GetPriceRunError, ListGlobalAssetsError, ListGlobalIconsError, ListMarketPricesError, ListPriceJobAssetsError, ListPriceJobsError, ListPriceRunsError, ListUsersError, RemoveGlobalBondTermsError, RemoveGlobalDistributionsError, RemovePriceJobAssetError, SetGlobalBondTermsError, SetGlobalDistributionsError, SetUserPasswordError, SetUserRoleError, StartPriceRunError, UpdateGlobalAssetError, UpdateMarketPriceError, UploadGlobalIconError } from './errors';
import type { AssetData, AssetId, AssetPage, AssetUpdate, AssetView, BondTerms, BondTermsBody, Distributions, DistributionsBody, IconEditBody, IconUploadBody, IconView, MappingBody, MappingKeyBody, MappingView, PriceBody, PriceId, PriceJobList, PricePage, PriceRunId, PriceRunPage, PriceRunView, PriceView, RunBody, SetPassword, SetRole, User, UserId } from './model';

@Injectable({ providedIn: 'root' })
export class AdminApi {
  private readonly http = inject(HttpClient);

  addPriceJobAsset(job: string, body: MappingBody): ApiCall<MappingView, AddPriceJobAssetError> {
    return this.http.request<MappingView>('POST', `/api/admin/price-jobs/${encodeURIComponent(job)}/assets`, { body });
  }

  changePriceJobAsset(job: string, assetId: AssetId, body: MappingKeyBody): ApiCall<MappingView, ChangePriceJobAssetError> {
    return this.http.request<MappingView>('PUT', `/api/admin/price-jobs/${encodeURIComponent(job)}/assets/${encodeURIComponent(assetId)}`, { body });
  }

  createGlobalAsset(body: AssetData): ApiCall<AssetView, CreateGlobalAssetError> {
    return this.http.request<AssetView>('POST', `/api/admin/assets`, { body });
  }

  createMarketPrice(body: PriceBody): ApiCall<PriceView, CreateMarketPriceError> {
    return this.http.request<PriceView>('POST', `/api/admin/prices`, { body });
  }

  deleteMarketPrice(priceId: PriceId): ApiCall<void, DeleteMarketPriceError> {
    return this.http.request<void>('DELETE', `/api/admin/prices/${encodeURIComponent(priceId)}`);
  }

  editGlobalIcon(iconId: string, body: IconEditBody): ApiCall<IconView, EditGlobalIconError> {
    return this.http.request<IconView>('PUT', `/api/admin/icons/${encodeURIComponent(iconId)}`, { body });
  }

  getGlobalBondTerms(assetId: AssetId): ApiCall<BondTerms, GetGlobalBondTermsError> {
    return this.http.request<BondTerms>('GET', `/api/admin/assets/${encodeURIComponent(assetId)}/bond`);
  }

  getGlobalDistributions(assetId: AssetId): ApiCall<Distributions, GetGlobalDistributionsError> {
    return this.http.request<Distributions>('GET', `/api/admin/assets/${encodeURIComponent(assetId)}/distributions`);
  }

  /** The URL of getGlobalIconContent's response body. */
  globalIconContentUrl(iconId: string): string {
    return `/api/admin/icons/${encodeURIComponent(iconId)}`;
  }

  getPriceRun(runId: PriceRunId): ApiCall<PriceRunView, GetPriceRunError> {
    return this.http.request<PriceRunView>('GET', `/api/admin/price-runs/${encodeURIComponent(runId)}`);
  }

  listGlobalAssets(query: { readonly q?: string; readonly type?: readonly string[]; readonly includeRetired?: boolean; readonly limit?: number; readonly cursor?: string } = {}): ApiCall<AssetPage, ListGlobalAssetsError> {
    return this.http.request<AssetPage>('GET', `/api/admin/assets`, { params: queryParams(query) });
  }

  listGlobalIcons(): ApiCall<readonly IconView[], ListGlobalIconsError> {
    return this.http.request<readonly IconView[]>('GET', `/api/admin/icons`);
  }

  listMarketPrices(query: { readonly asset?: string; readonly counter?: string; readonly base?: readonly string[]; readonly quote?: readonly string[]; readonly from?: string; readonly to?: string; readonly limit?: number; readonly cursor?: string } = {}): ApiCall<PricePage, ListMarketPricesError> {
    return this.http.request<PricePage>('GET', `/api/admin/prices`, { params: queryParams(query) });
  }

  listPriceJobAssets(job: string): ApiCall<readonly MappingView[], ListPriceJobAssetsError> {
    return this.http.request<readonly MappingView[]>('GET', `/api/admin/price-jobs/${encodeURIComponent(job)}/assets`);
  }

  listPriceJobs(): ApiCall<PriceJobList, ListPriceJobsError> {
    return this.http.request<PriceJobList>('GET', `/api/admin/price-jobs`);
  }

  listPriceRuns(job: string, query: { readonly limit?: number; readonly cursor?: string } = {}): ApiCall<PriceRunPage, ListPriceRunsError> {
    return this.http.request<PriceRunPage>('GET', `/api/admin/price-jobs/${encodeURIComponent(job)}/runs`, { params: queryParams(query) });
  }

  listUsers(): ApiCall<readonly User[], ListUsersError> {
    return this.http.request<readonly User[]>('GET', `/api/admin/users`);
  }

  removeGlobalBondTerms(assetId: AssetId): ApiCall<void, RemoveGlobalBondTermsError> {
    return this.http.request<void>('DELETE', `/api/admin/assets/${encodeURIComponent(assetId)}/bond`);
  }

  removeGlobalDistributions(assetId: AssetId): ApiCall<void, RemoveGlobalDistributionsError> {
    return this.http.request<void>('DELETE', `/api/admin/assets/${encodeURIComponent(assetId)}/distributions`);
  }

  removePriceJobAsset(job: string, assetId: AssetId): ApiCall<void, RemovePriceJobAssetError> {
    return this.http.request<void>('DELETE', `/api/admin/price-jobs/${encodeURIComponent(job)}/assets/${encodeURIComponent(assetId)}`);
  }

  setGlobalBondTerms(assetId: AssetId, body: BondTermsBody): ApiCall<BondTerms, SetGlobalBondTermsError> {
    return this.http.request<BondTerms>('PUT', `/api/admin/assets/${encodeURIComponent(assetId)}/bond`, { body });
  }

  setGlobalDistributions(assetId: AssetId, body: DistributionsBody): ApiCall<Distributions, SetGlobalDistributionsError> {
    return this.http.request<Distributions>('PUT', `/api/admin/assets/${encodeURIComponent(assetId)}/distributions`, { body });
  }

  setUserPassword(userId: UserId, body: SetPassword): ApiCall<void, SetUserPasswordError> {
    return this.http.request<void>('POST', `/api/admin/users/${encodeURIComponent(userId)}/password`, { body });
  }

  setUserRole(userId: UserId, body: SetRole): ApiCall<User, SetUserRoleError> {
    return this.http.request<User>('PUT', `/api/admin/users/${encodeURIComponent(userId)}/role`, { body });
  }

  startPriceRun(job: string, body: RunBody): ApiCall<PriceRunView, StartPriceRunError> {
    return this.http.request<PriceRunView>('POST', `/api/admin/price-jobs/${encodeURIComponent(job)}/runs`, { body });
  }

  updateGlobalAsset(assetId: AssetId, body: AssetUpdate): ApiCall<AssetView, UpdateGlobalAssetError> {
    return this.http.request<AssetView>('PUT', `/api/admin/assets/${encodeURIComponent(assetId)}`, { body });
  }

  updateMarketPrice(priceId: PriceId, body: PriceBody): ApiCall<PriceView, UpdateMarketPriceError> {
    return this.http.request<PriceView>('PUT', `/api/admin/prices/${encodeURIComponent(priceId)}`, { body });
  }

  uploadGlobalIcon(body: IconUploadBody): ApiCall<IconView, UploadGlobalIconError> {
    return this.http.request<IconView>('POST', `/api/admin/icons`, { body });
  }
}
