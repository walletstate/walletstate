// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import { queryParams, type ApiCall } from './client';
import type { GetCategoryTotalsError } from './errors';
import type { CategoryTotals } from './model';

@Injectable({ providedIn: 'root' })
export class AnalyticsApi {
  private readonly http = inject(HttpClient);

  getCategoryTotals(query: { readonly q?: string; readonly period?: string; readonly from?: string; readonly to?: string; readonly kind?: readonly string[]; readonly account?: readonly string[]; readonly category?: readonly string[]; readonly asset?: readonly string[]; readonly subject?: readonly string[]; readonly folder?: readonly string[]; readonly tag?: readonly string[]; readonly amountMin?: string; readonly amountMax?: string; readonly compare?: string; readonly compareFrom?: string; readonly compareTo?: string } = {}): ApiCall<CategoryTotals, GetCategoryTotalsError> {
    return this.http.request<CategoryTotals>('GET', `/api/analytics/categories`, { params: queryParams(query) });
  }
}
