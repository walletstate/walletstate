// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import type { ApiCall } from './client';
import type { CreateDashboardError, DeleteDashboardError, ListDashboardsError, MoveDashboardError, UpdateDashboardError } from './errors';
import type { CreateDashboardBody, DashboardId, DashboardView, MoveDashboardBody, UpdateDashboardBody } from './model';

@Injectable({ providedIn: 'root' })
export class DashboardsApi {
  private readonly http = inject(HttpClient);

  createDashboard(body: CreateDashboardBody): ApiCall<DashboardView, CreateDashboardError> {
    return this.http.request<DashboardView>('POST', `/api/dashboards`, { body });
  }

  deleteDashboard(dashboardId: DashboardId): ApiCall<void, DeleteDashboardError> {
    return this.http.request<void>('DELETE', `/api/dashboards/${encodeURIComponent(dashboardId)}`);
  }

  listDashboards(): ApiCall<readonly DashboardView[], ListDashboardsError> {
    return this.http.request<readonly DashboardView[]>('GET', `/api/dashboards`);
  }

  moveDashboard(dashboardId: DashboardId, body: MoveDashboardBody): ApiCall<readonly DashboardView[], MoveDashboardError> {
    return this.http.request<readonly DashboardView[]>('POST', `/api/dashboards/${encodeURIComponent(dashboardId)}/move`, { body });
  }

  updateDashboard(dashboardId: DashboardId, body: UpdateDashboardBody): ApiCall<DashboardView, UpdateDashboardError> {
    return this.http.request<DashboardView>('PUT', `/api/dashboards/${encodeURIComponent(dashboardId)}`, { body });
  }
}
