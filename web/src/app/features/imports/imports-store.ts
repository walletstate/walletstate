import { Injectable, inject, signal } from '@angular/core';

import {
  type ApiError,
  ImportsApi,
  type LookupBody,
  type LookupId,
  type LookupUpdateBody,
  type LookupView,
  type MapperBody,
  type MapperId,
  type MapperView,
  type NewSourceBody,
  type SourceBody,
  type SourceId,
  type SourceView,
  type WalletId,
} from '../../api/generated';
import type { ApiFailure } from '../../core/http/api-failure';
import { request } from '../../core/http/api-result';

export type ImportsStatus = 'loading' | 'ready' | 'failed';

/** The sources, mappers and lookups of the current wallet, shared by the lists and the editors. */
@Injectable()
export class ImportsStore {
  private readonly api = inject(ImportsApi);
  private wallet: WalletId | null | undefined;

  readonly lookups = signal<readonly LookupView[]>([]);
  readonly mappers = signal<readonly MapperView[]>([]);
  readonly sources = signal<readonly SourceView[]>([]);
  readonly status = signal<ImportsStatus>('loading');
  readonly failure = signal<ApiFailure<ApiError> | null>(null);

  /** Makes the lists belong to `wallet`; they load again whenever a page asks, with a loading state for a new wallet only. */
  enter(wallet: WalletId | null): void {
    if (wallet === this.wallet) {
      void this.reload();
      return;
    }
    this.wallet = wallet;
    this.lookups.set([]);
    this.mappers.set([]);
    this.sources.set([]);
    this.status.set('loading');
    void this.load();
  }

  async load(): Promise<void> {
    this.status.set('loading');
    this.failure.set(null);
    await this.reload();
  }

  async reload(): Promise<void> {
    const wallet = this.wallet;
    const [lookups, mappers, sources] = await Promise.all([
      request(this.api.listLookups()),
      request(this.api.listMappers()),
      request(this.api.listSources()),
    ]);
    if (wallet !== this.wallet) return;
    if (lookups.ok && mappers.ok && sources.ok) {
      this.lookups.set(lookups.value);
      this.mappers.set(mappers.value);
      this.sources.set(sources.value);
      this.status.set('ready');
    } else if (this.status() !== 'ready') {
      const failed = [lookups, mappers, sources].find((r) => !r.ok);
      if (failed && !failed.ok) this.failure.set(failed.failure);
      this.status.set('failed');
    }
  }

  getLookup(id: LookupId) {
    return request(this.api.getLookup(id));
  }

  getMapper(id: MapperId) {
    return request(this.api.getMapper(id));
  }

  async createLookup(body: LookupBody) {
    const r = await request(this.api.createLookup(body));
    if (r.ok) await this.reload();
    return r;
  }

  async updateLookup(id: LookupId, body: LookupUpdateBody) {
    const r = await request(this.api.updateLookup(id, body));
    if (r.ok) await this.reload();
    return r;
  }

  async deleteLookup(id: LookupId) {
    const r = await request(this.api.deleteLookup(id));
    if (r.ok) await this.reload();
    return r;
  }

  async createMapper(body: MapperBody) {
    const r = await request(this.api.createMapper(body));
    if (r.ok) await this.reload();
    return r;
  }

  async updateMapper(id: MapperId, body: MapperBody) {
    const r = await request(this.api.updateMapper(id, body));
    if (r.ok) await this.reload();
    return r;
  }

  async deleteMapper(id: MapperId) {
    const r = await request(this.api.deleteMapper(id));
    if (r.ok) await this.reload();
    return r;
  }

  /** The names of sources by id, for messages that say which sources are in the way. */
  sourceNames(ids: readonly SourceId[]): string[] {
    return ids.map((id) => this.sources().find((s) => s.id === id)?.name ?? id);
  }

  getSource(id: SourceId) {
    return request(this.api.getSource(id));
  }

  async createSource(body: NewSourceBody) {
    const r = await request(this.api.createSource(body));
    if (r.ok) await this.reload();
    return r;
  }

  async updateSource(id: SourceId, body: SourceBody) {
    const r = await request(this.api.updateSource(id, body));
    if (r.ok) await this.reload();
    return r;
  }

  async deleteSource(id: SourceId) {
    const r = await request(this.api.deleteSource(id));
    if (r.ok) await this.reload();
    return r;
  }

  async rotateSecret(id: SourceId) {
    const r = await request(this.api.rotateSourceSecret(id));
    if (r.ok) await this.reload();
    return r;
  }
}
