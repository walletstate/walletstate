// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import { queryParams, type ApiCall } from './client';
import type { GetAccountTotalsError, GetCategoryTotalsError, GetIncomeExpensesError, GetNetWorthError, GetPlacementTotalsError, GetSubjectTotalsError } from './errors';
import type { AccountTotals, CategoryTotals, IncomeExpensesSeries, NetWorthSeries, PlacementTotals, SubjectTotals } from './model';

@Injectable({ providedIn: 'root' })
export class AnalyticsApi {
  private readonly http = inject(HttpClient);

  getAccountTotals(query: { readonly q?: string; readonly period?: string; readonly from?: string; readonly to?: string; readonly kind?: readonly string[]; readonly account?: readonly string[]; readonly category?: readonly string[]; readonly asset?: readonly string[]; readonly subject?: readonly string[]; readonly folder?: readonly string[]; readonly tag?: readonly string[]; readonly amountMin?: string; readonly amountMax?: string; readonly compare?: string; readonly compareFrom?: string; readonly compareTo?: string; readonly in?: string } = {}): ApiCall<AccountTotals, GetAccountTotalsError> {
    return this.http.request<AccountTotals>('GET', `/api/analytics/accounts`, { params: queryParams(query) });
  }

  getCategoryTotals(query: { readonly q?: string; readonly period?: string; readonly from?: string; readonly to?: string; readonly kind?: readonly string[]; readonly account?: readonly string[]; readonly category?: readonly string[]; readonly asset?: readonly string[]; readonly subject?: readonly string[]; readonly folder?: readonly string[]; readonly tag?: readonly string[]; readonly amountMin?: string; readonly amountMax?: string; readonly compare?: string; readonly compareFrom?: string; readonly compareTo?: string; readonly in?: string } = {}): ApiCall<CategoryTotals, GetCategoryTotalsError> {
    return this.http.request<CategoryTotals>('GET', `/api/analytics/categories`, { params: queryParams(query) });
  }

  getIncomeExpenses(query: { readonly q?: string; readonly period?: string; readonly from?: string; readonly to?: string; readonly kind?: readonly string[]; readonly account?: readonly string[]; readonly category?: readonly string[]; readonly asset?: readonly string[]; readonly subject?: readonly string[]; readonly folder?: readonly string[]; readonly tag?: readonly string[]; readonly amountMin?: string; readonly amountMax?: string; readonly step?: string; readonly in?: string } = {}): ApiCall<IncomeExpensesSeries, GetIncomeExpensesError> {
    return this.http.request<IncomeExpensesSeries>('GET', `/api/analytics/income-expenses`, { params: queryParams(query) });
  }

  getNetWorth(query: { readonly period?: string; readonly from?: string; readonly to?: string; readonly account?: readonly string[]; readonly folder?: readonly string[]; readonly prices?: string; readonly step?: string; readonly in?: string } = {}): ApiCall<NetWorthSeries, GetNetWorthError> {
    return this.http.request<NetWorthSeries>('GET', `/api/analytics/net-worth`, { params: queryParams(query) });
  }

  getPlacementTotals(query: { readonly q?: string; readonly period?: string; readonly from?: string; readonly to?: string; readonly kind?: readonly string[]; readonly account?: readonly string[]; readonly category?: readonly string[]; readonly asset?: readonly string[]; readonly subject?: readonly string[]; readonly folder?: readonly string[]; readonly tag?: readonly string[]; readonly amountMin?: string; readonly amountMax?: string; readonly compare?: string; readonly compareFrom?: string; readonly compareTo?: string; readonly in?: string } = {}): ApiCall<PlacementTotals, GetPlacementTotalsError> {
    return this.http.request<PlacementTotals>('GET', `/api/analytics/placements`, { params: queryParams(query) });
  }

  getSubjectTotals(query: { readonly q?: string; readonly period?: string; readonly from?: string; readonly to?: string; readonly kind?: readonly string[]; readonly account?: readonly string[]; readonly category?: readonly string[]; readonly asset?: readonly string[]; readonly subject?: readonly string[]; readonly folder?: readonly string[]; readonly tag?: readonly string[]; readonly amountMin?: string; readonly amountMax?: string; readonly compare?: string; readonly compareFrom?: string; readonly compareTo?: string; readonly in?: string } = {}): ApiCall<SubjectTotals, GetSubjectTotalsError> {
    return this.http.request<SubjectTotals>('GET', `/api/analytics/subjects`, { params: queryParams(query) });
  }
}
