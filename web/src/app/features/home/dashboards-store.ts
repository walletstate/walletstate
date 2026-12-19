import { Injectable, computed, inject, signal } from '@angular/core';

import {
  type ApiError,
  type CardBody,
  type CreateDashboardError,
  DashboardsApi,
  type DashboardId,
  type DashboardView,
  type DeleteDashboardError,
  type MoveDashboardError,
  type UpdateDashboardBody,
  type UpdateDashboardError,
  type WalletId,
} from '../../api/generated';
import type { ApiFailure } from '../../core/http/api-failure';
import { type ApiResult, request } from '../../core/http/api-result';

export type DashboardsStatus = 'loading' | 'ready' | 'failed';

/** The wallet's dashboards in their order: loads them and applies the writes. */
@Injectable({ providedIn: 'root' })
export class DashboardsStore {
  private readonly api = inject(DashboardsApi);
  private wallet: WalletId | null | undefined;

  readonly list = signal<readonly DashboardView[]>([]);
  readonly status = signal<DashboardsStatus>('loading');
  readonly failure = signal<ApiFailure<ApiError> | null>(null);
  /** A dashboard just created, to open in edit mode. */
  readonly startEditing = signal<DashboardId | null>(null);

  /** The main dashboard, the first. */
  readonly main = computed(() => this.list()[0]);

  of(id: string | undefined): DashboardView | undefined {
    return id === undefined ? undefined : this.list().find((d) => d.id === id);
  }

  /** Makes the list belong to `wallet`: loads it again whenever a page asks, with a loading state for a new wallet only. */
  enter(wallet: WalletId | null): void {
    if (wallet === this.wallet) {
      void this.reload();
      return;
    }
    this.wallet = wallet;
    this.list.set([]);
    this.status.set('loading');
    void this.load();
  }

  async load(): Promise<void> {
    this.status.set('loading');
    this.failure.set(null);
    await this.reload();
  }

  /** Loads the list again without showing a loading state. */
  async reload(): Promise<void> {
    const wallet = this.wallet;
    const r = await request(this.api.listDashboards());
    if (wallet !== this.wallet) return;
    if (r.ok) {
      this.list.set(r.value);
      this.status.set('ready');
    } else if (this.status() !== 'ready') {
      this.failure.set(r.failure);
      this.status.set('failed');
    }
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
