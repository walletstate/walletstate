import { Injectable, inject } from '@angular/core';

import {
  AdminApi,
  type AssetId,
  type AssetType,
  type AssetView,
  AssetsApi,
  DistributionsApi,
  type DistributionsBody,
} from '../../api/generated';
import { assetTypes } from '../assets/asset-types';
import { request } from '../http/api-result';

/** Whose distributions: a wallet's own asset (and the read of a global one), or a global asset through the administration. */
export type DistributionsScope = 'wallet' | 'admin';

/** What a distribution can be paid in: anything that does not pay distributions itself. */
const paymentTypes: readonly AssetType[] = assetTypes
  .map((t) => t.value)
  .filter((t) => t !== 'Bond' && t !== 'Fund' && t !== 'Stock');

/** The distributions of a `Fund` or `Stock` asset: reads and writes through the wallet or the administration endpoints. */
@Injectable({ providedIn: 'root' })
export class DistributionsStore {
  private readonly distributions = inject(DistributionsApi);
  private readonly admin = inject(AdminApi);
  private readonly assets = inject(AssetsApi);

  get(asset: AssetId, scope: DistributionsScope) {
    return request(
      scope === 'admin'
        ? this.admin.getGlobalDistributions(asset)
        : this.distributions.getDistributions(asset),
    );
  }

  set(asset: AssetId, scope: DistributionsScope, body: DistributionsBody) {
    return request(
      scope === 'admin'
        ? this.admin.setGlobalDistributions(asset, body)
        : this.distributions.setDistributions(asset, body),
    );
  }

  remove(asset: AssetId, scope: DistributionsScope) {
    return request(
      scope === 'admin'
        ? this.admin.removeGlobalDistributions(asset)
        : this.distributions.removeDistributions(asset),
    );
  }

  /** One asset the wallet can see (a global one, or the wallet's own). */
  asset(id: AssetId) {
    return request(this.assets.getAsset(id));
  }

  /** The assets a payment can be in, all pages; the administration offers global ones only. */
  async paymentAssets(scope: DistributionsScope) {
    const found: AssetView[] = [];
    let cursor: string | undefined;
    do {
      const query = { type: paymentTypes, ...(cursor ? { cursor } : {}) };
      const r = await request(
        scope === 'admin' ? this.admin.listGlobalAssets(query) : this.assets.listAssets(query),
      );
      if (!r.ok) return r;
      found.push(...r.value.items);
      cursor = r.value.next ?? undefined;
    } while (cursor);
    return { ok: true as const, value: found };
  }
}
