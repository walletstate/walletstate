import { Injectable, computed, inject } from '@angular/core';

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
} from '../../api/generated';
import { type ApiResult, request } from '../../core/http/api-result';
import { WalletData } from '../../core/wallet/wallet-data';

interface ImportLists {
  readonly lookups: readonly LookupView[];
  readonly mappers: readonly MapperView[];
  readonly sources: readonly SourceView[];
}

/** The sources, mappers and lookups of the current wallet, shared by the lists and the editors. */
@Injectable()
export class ImportsStore extends WalletData<ImportLists> {
  private readonly api = inject(ImportsApi);

  readonly lookups = computed(() => this.data().lookups);
  readonly mappers = computed(() => this.data().mappers);
  readonly sources = computed(() => this.data().sources);

  constructor() {
    super({ lookups: [], mappers: [], sources: [] });
  }

  protected async fetch(): Promise<ApiResult<ImportLists, ApiError>> {
    const [lookups, mappers, sources] = await Promise.all([
      request(this.api.listLookups()),
      request(this.api.listMappers()),
      request(this.api.listSources()),
    ]);
    if (!lookups.ok) return lookups;
    if (!mappers.ok) return mappers;
    if (!sources.ok) return sources;
    return {
      ok: true,
      value: { lookups: lookups.value, mappers: mappers.value, sources: sources.value },
    };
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
