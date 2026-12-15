// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import { queryParams, type ApiCall } from './client';
import type { CommitItemsError, CreateLookupError, CreateMapperError, CreateSourceError, DeleteLookupError, DeleteMapperError, DeleteSourceError, DiscardItemsError, GetDeliveryPayloadError, GetLookupError, GetMapperError, GetSourceError, ListLookupsError, ListMappersError, ListSourceDeliveriesError, ListSourceItemsError, ListSourcesError, PreviewMapperError, RemapSourceError, RotateSourceSecretError, UpdateLookupError, UpdateMapperError, UpdateSourceError } from './errors';
import type { DeliveryId, DeliveryPage, ItemPage, ItemView, ItemsBody, LookupBody, LookupId, LookupUpdateBody, LookupView, MapperBody, MapperId, MapperPreview, MapperView, NewSourceBody, PayloadView, PreviewBody, RemapView, SourceBody, SourceId, SourceView } from './model';

@Injectable({ providedIn: 'root' })
export class ImportsApi {
  private readonly http = inject(HttpClient);

  commitItems(sourceId: SourceId, body: ItemsBody): ApiCall<readonly ItemView[], CommitItemsError> {
    return this.http.request<readonly ItemView[]>('POST', `/api/imports/sources/${encodeURIComponent(sourceId)}/commit`, { body });
  }

  createLookup(body: LookupBody): ApiCall<LookupView, CreateLookupError> {
    return this.http.request<LookupView>('POST', `/api/imports/lookups`, { body });
  }

  createMapper(body: MapperBody): ApiCall<MapperView, CreateMapperError> {
    return this.http.request<MapperView>('POST', `/api/imports/mappers`, { body });
  }

  createSource(body: NewSourceBody): ApiCall<SourceView, CreateSourceError> {
    return this.http.request<SourceView>('POST', `/api/imports/sources`, { body });
  }

  deleteLookup(lookupId: LookupId): ApiCall<void, DeleteLookupError> {
    return this.http.request<void>('DELETE', `/api/imports/lookups/${encodeURIComponent(lookupId)}`);
  }

  deleteMapper(mapperId: MapperId): ApiCall<void, DeleteMapperError> {
    return this.http.request<void>('DELETE', `/api/imports/mappers/${encodeURIComponent(mapperId)}`);
  }

  deleteSource(sourceId: SourceId): ApiCall<void, DeleteSourceError> {
    return this.http.request<void>('DELETE', `/api/imports/sources/${encodeURIComponent(sourceId)}`);
  }

  discardItems(sourceId: SourceId, body: ItemsBody): ApiCall<readonly ItemView[], DiscardItemsError> {
    return this.http.request<readonly ItemView[]>('POST', `/api/imports/sources/${encodeURIComponent(sourceId)}/discard`, { body });
  }

  getDeliveryPayload(deliveryId: DeliveryId): ApiCall<PayloadView, GetDeliveryPayloadError> {
    return this.http.request<PayloadView>('GET', `/api/imports/deliveries/${encodeURIComponent(deliveryId)}/payload`);
  }

  getLookup(lookupId: LookupId): ApiCall<LookupView, GetLookupError> {
    return this.http.request<LookupView>('GET', `/api/imports/lookups/${encodeURIComponent(lookupId)}`);
  }

  getMapper(mapperId: MapperId): ApiCall<MapperView, GetMapperError> {
    return this.http.request<MapperView>('GET', `/api/imports/mappers/${encodeURIComponent(mapperId)}`);
  }

  getSource(sourceId: SourceId): ApiCall<SourceView, GetSourceError> {
    return this.http.request<SourceView>('GET', `/api/imports/sources/${encodeURIComponent(sourceId)}`);
  }

  listLookups(): ApiCall<readonly LookupView[], ListLookupsError> {
    return this.http.request<readonly LookupView[]>('GET', `/api/imports/lookups`);
  }

  listMappers(): ApiCall<readonly MapperView[], ListMappersError> {
    return this.http.request<readonly MapperView[]>('GET', `/api/imports/mappers`);
  }

  listSourceDeliveries(sourceId: SourceId, query: { readonly limit?: number; readonly cursor?: string } = {}): ApiCall<DeliveryPage, ListSourceDeliveriesError> {
    return this.http.request<DeliveryPage>('GET', `/api/imports/sources/${encodeURIComponent(sourceId)}/deliveries`, { params: queryParams(query) });
  }

  listSourceItems(sourceId: SourceId, query: { readonly limit?: number; readonly cursor?: string; readonly status?: readonly string[] } = {}): ApiCall<ItemPage, ListSourceItemsError> {
    return this.http.request<ItemPage>('GET', `/api/imports/sources/${encodeURIComponent(sourceId)}/items`, { params: queryParams(query) });
  }

  listSources(): ApiCall<readonly SourceView[], ListSourcesError> {
    return this.http.request<readonly SourceView[]>('GET', `/api/imports/sources`);
  }

  previewMapper(body: PreviewBody): ApiCall<MapperPreview, PreviewMapperError> {
    return this.http.request<MapperPreview>('POST', `/api/imports/mappers/preview`, { body });
  }

  remapSource(sourceId: SourceId): ApiCall<RemapView, RemapSourceError> {
    return this.http.request<RemapView>('POST', `/api/imports/sources/${encodeURIComponent(sourceId)}/remap`);
  }

  rotateSourceSecret(sourceId: SourceId): ApiCall<SourceView, RotateSourceSecretError> {
    return this.http.request<SourceView>('POST', `/api/imports/sources/${encodeURIComponent(sourceId)}/rotate-secret`);
  }

  updateLookup(lookupId: LookupId, body: LookupUpdateBody): ApiCall<LookupView, UpdateLookupError> {
    return this.http.request<LookupView>('PUT', `/api/imports/lookups/${encodeURIComponent(lookupId)}`, { body });
  }

  updateMapper(mapperId: MapperId, body: MapperBody): ApiCall<MapperView, UpdateMapperError> {
    return this.http.request<MapperView>('PUT', `/api/imports/mappers/${encodeURIComponent(mapperId)}`, { body });
  }

  updateSource(sourceId: SourceId, body: SourceBody): ApiCall<SourceView, UpdateSourceError> {
    return this.http.request<SourceView>('PUT', `/api/imports/sources/${encodeURIComponent(sourceId)}`, { body });
  }
}
