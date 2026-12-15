import { Injectable, inject } from '@angular/core';

import {
  AdminApi,
  type AssetId,
  type AssetType,
  type AssetView,
  AssetsApi,
  BondsApi,
  type BondTermsBody,
} from '../../api/generated';
import { assetTypes } from '../assets/asset-types';
import { request } from '../http/api-result';

/** Whose terms: a wallet's own bond (and the read of a global one), or a global bond through the administration. */
export type TermsScope = 'wallet' | 'admin';

/** What a bond's face can be paid in: anything that is not itself a bond. */
const faceTypes: readonly AssetType[] = assetTypes.map((t) => t.value).filter((t) => t !== 'Bond');

/** The terms of a `Bond` asset: reads and writes through the wallet or the administration endpoints. */
@Injectable({ providedIn: 'root' })
export class BondTermsStore {
  private readonly bonds = inject(BondsApi);
  private readonly admin = inject(AdminApi);
  private readonly assets = inject(AssetsApi);

  get(asset: AssetId, scope: TermsScope) {
    return request(
      scope === 'admin' ? this.admin.getGlobalBondTerms(asset) : this.bonds.getBondTerms(asset),
    );
  }

  set(asset: AssetId, scope: TermsScope, body: BondTermsBody) {
    return request(
      scope === 'admin'
        ? this.admin.setGlobalBondTerms(asset, body)
        : this.bonds.setBondTerms(asset, body),
    );
  }

  remove(asset: AssetId, scope: TermsScope) {
    return request(
      scope === 'admin'
        ? this.admin.removeGlobalBondTerms(asset)
        : this.bonds.removeBondTerms(asset),
    );
  }

  /** One asset the wallet can see (a global one, or the wallet's own). */
  asset(id: AssetId) {
    return request(this.assets.getAsset(id));
  }

  /** The active assets a face value can be in, all pages; the administration offers global ones only. */
  async faceAssets(scope: TermsScope) {
    const found: AssetView[] = [];
    let cursor: string | undefined;
    do {
      const query = { type: faceTypes, ...(cursor ? { cursor } : {}) };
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
