import { Injectable, inject } from '@angular/core';

import { type ListZonesError, type ZoneList, ZonesApi } from '../../api/generated';
import { browserZone } from '../entries/entry-time';
import { type ApiResult, request } from '../http/api-result';

export const FallbackZone = 'Etc/UTC';

/** The supported zone for a zone a browser reports: itself, else the zone it links to, else `Etc/UTC`. */
export function supportedZone(zone: string, list: ZoneList): string {
  if (list.zones.includes(zone)) return zone;
  return list.links[zone] ?? FallbackZone;
}

/** The supported zones of the server (`GET /api/zones`), read once. */
@Injectable({ providedIn: 'root' })
export class Zones {
  private readonly api = inject(ZonesApi);
  private cached: Promise<ApiResult<ZoneList, ListZonesError>> | null = null;

  /** The list, or why it could not be loaded (the next call tries again). */
  load(): Promise<ApiResult<ZoneList, ListZonesError>> {
    this.cached ??= request(this.api.listZones()).then((r) => {
      if (!r.ok) this.cached = null;
      return r;
    });
    return this.cached;
  }

  /** The zone a new wallet gets: the browser's, mapped through the supported zones. */
  async forBrowser(): Promise<string> {
    const r = await this.load();
    return r.ok ? supportedZone(browserZone(), r.value) : FallbackZone;
  }
}
