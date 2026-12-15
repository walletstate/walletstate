import type { AssetId, AssetType, AssetView } from '../../api/generated';
import type { ChipTone } from '../../ui/chip/chip';

export interface AssetTypeOption {
  readonly value: AssetType;
  readonly label: string;
}

/** The asset types in the order they are offered. */
export const assetTypes: readonly AssetTypeOption[] = [
  { value: 'Fiat', label: $localize`:@@assetType.Fiat:Fiat currency` },
  { value: 'Crypto', label: $localize`:@@assetType.Crypto:Cryptocurrency` },
  { value: 'Bond', label: $localize`:@@assetType.Bond:Bond` },
  { value: 'Stock', label: $localize`:@@assetType.Stock:Stock` },
  { value: 'Fund', label: $localize`:@@assetType.Fund:Fund` },
  { value: 'Commodity', label: $localize`:@@assetType.Commodity:Commodity` },
  { value: 'RealEstate', label: $localize`:@@assetType.RealEstate:Real estate` },
  { value: 'Other', label: $localize`:@@assetType.Other:Other` },
];

export function typeLabel(type: AssetType): string {
  return assetTypes.find((t) => t.value === type)?.label ?? type;
}

/** A string from the router becomes an asset id here, and nowhere else. */
export function toAssetId(value: string): AssetId {
  return value as AssetId;
}

/** The monogram of an asset's chip: its first three characters, coloured by what it is. */
export function assetChip(asset: AssetView): { readonly text: string; readonly tone: ChipTone } {
  const tone: ChipTone =
    asset.type === 'Crypto' ? 'warn' : asset.scope === 'Wallet' ? 'accent' : 'neutral';
  return { text: asset.ticker.slice(0, 3).toLocaleUpperCase('uk-UA'), tone };
}

export const globalMark = $localize`:@@asset.global:Global`;
export const ownMark = $localize`:@@asset.own:Own`;
