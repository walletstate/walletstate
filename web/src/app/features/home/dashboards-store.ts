import { Injectable, computed, inject, signal } from '@angular/core';

import {
  type CardBody,
  type CreateDashboardError,
  DashboardsApi,
  type DashboardId,
  type DashboardView,
  type DeleteDashboardError,
  type MoveDashboardError,
  type UpdateDashboardBody,
  type UpdateDashboardError,
} from '../../api/generated';
import { type ApiResult, request } from '../../core/http/api-result';
import { WalletList } from '../../core/wallet/wallet-data';

/** The wallet's dashboards in their order: loads them and applies the writes. */
@Injectable({ providedIn: 'root' })
export class DashboardsStore extends WalletList<DashboardView> {
  private readonly api = inject(DashboardsApi);

  /** A dashboard just created, to open in edit mode. */
  readonly startEditing = signal<DashboardId | null>(null);

  /** The main dashboard, the first. */
  readonly main = computed(() => this.list()[0]);

  of(id: string | undefined): DashboardView | undefined {
    return id === undefined ? undefined : this.list().find((d) => d.id === id);
  }

  protected fetch() {
    return request(this.api.listDashboards());
  }

  async create(
    name: string,
    cards: readonly CardBody[] = [],
  ): Promise<ApiResult<DashboardView, CreateDashboardError>> {
    const wallet = this.wallet;
    const r = await request(this.api.createDashboard({ name, cards }));
    if (wallet !== this.wallet) return r;
    if (r.ok) this.list.update((l) => [...l, r.value]);
    else await this.reload();
    return r;
  }

  async update(
    id: DashboardId,
    body: UpdateDashboardBody,
  ): Promise<ApiResult<DashboardView, UpdateDashboardError>> {
    const wallet = this.wallet;
    const r = await request(this.api.updateDashboard(id, body));
    if (wallet !== this.wallet) return r;
    if (r.ok) this.list.update((l) => l.map((d) => (d.id === id ? r.value : d)));
    return r;
  }

  /** The order is shown at once; when the server refuses, the list is loaded again. */
  async move(
    id: DashboardId,
    index: number,
  ): Promise<ApiResult<readonly DashboardView[], MoveDashboardError>> {
    const wallet = this.wallet;
    const before = this.list();
    const from = before.findIndex((d) => d.id === id);
    const moved = before[from];
    if (moved) {
      const list = before.filter((d) => d.id !== id);
      list.splice(Math.min(index, list.length), 0, moved);
      this.list.set(list.map((d, idx) => ({ ...d, idx })));
    }
    const r = await request(this.api.moveDashboard(id, { index }));
    if (wallet !== this.wallet) return r;
    if (r.ok) this.list.set(r.value);
    else await this.reload();
    return r;
  }

  async remove(id: DashboardId): Promise<ApiResult<void, DeleteDashboardError>> {
    const wallet = this.wallet;
    const r = await request(this.api.deleteDashboard(id));
    if (wallet !== this.wallet) return r;
    if (r.ok)
      this.list.update((l) => l.filter((d) => d.id !== id).map((d, idx) => ({ ...d, idx })));
    else await this.reload();
    return r;
  }
}
