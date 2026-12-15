// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import type { ApiCall } from './client';
import type { ListZonesError } from './errors';
import type { ZoneList } from './model';

@Injectable({ providedIn: 'root' })
export class ZonesApi {
  private readonly http = inject(HttpClient);

  listZones(): ApiCall<ZoneList, ListZonesError> {
    return this.http.request<ZoneList>('GET', `/api/zones`);
  }
}
