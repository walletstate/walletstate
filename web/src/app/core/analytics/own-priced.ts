import type { AssetId } from '../../api/generated';

/** An asset valued by the wallet's own prices, with the name its page is linked by. */
export interface OwnPriced {
  readonly id: AssetId;
  readonly name: string;
}

/** The assets of the ids, each named once, in the order they are first listed. */
export function ownPricedItems(
  ids: readonly AssetId[],
  nameOf: (id: AssetId) => string,
): readonly OwnPriced[] {
  return [...new Set(ids)].map((id) => ({ id, name: nameOf(id) }));
}
