// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import { queryParams, type ApiCall } from './client';
import type { CreatePriceError, DeletePriceError, GetPriceSeriesError, GetValuationError, ListPricesError, UpdatePriceError } from './errors';
import type { PriceBody, PriceId, PricePage, PriceSeriesView, PriceView, Valuation } from './model';

@Injectable({ providedIn: 'root' })
export class PricesApi {
  private readonly http = inject(HttpClient);

  createPrice(body: PriceBody): ApiCall<PriceView, CreatePriceError> {
    return this.http.request<PriceView>('POST', `/api/prices`, { body });
  }

  deletePrice(priceId: PriceId): ApiCall<void, DeletePriceError> {
    return this.http.request<void>('DELETE', `/api/prices/${encodeURIComponent(priceId)}`);
  }

  getPriceSeries(query: { readonly asset?: string; readonly counter?: string; readonly source?: readonly string[]; readonly from?: string; readonly to?: string } = {}): ApiCall<PriceSeriesView, GetPriceSeriesError> {
    return this.http.request<PriceSeriesView>('GET', `/api/prices/series`, { params: queryParams(query) });
  }

  getValuation(query: { readonly at?: string; readonly in?: string; readonly prices?: string } = {}): ApiCall<Valuation, GetValuationError> {
    return this.http.request<Valuation>('GET', `/api/valuation`, { params: queryParams(query) });
  }

  listPrices(query: { readonly asset?: string; readonly counter?: string; readonly source?: readonly string[]; readonly limit?: number; readonly cursor?: string } = {}): ApiCall<PricePage, ListPricesError> {
    return this.http.request<PricePage>('GET', `/api/prices`, { params: queryParams(query) });
  }

  updatePrice(priceId: PriceId, body: PriceBody): ApiCall<PriceView, UpdatePriceError> {
    return this.http.request<PriceView>('PUT', `/api/prices/${encodeURIComponent(priceId)}`, { body });
  }
}
