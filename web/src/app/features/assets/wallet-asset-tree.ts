import type { AssetId, WalletAssetView } from '../../api/generated';
import { assetChip, ownMark } from '../../core/assets/asset-types';
import { FolderLeaves, type LeafOps } from '../../core/folders/folder-leaves';
import type { FolderTree } from '../../core/folders/folder-tree';
import { walletAssetName, walletAssetOrder } from '../../core/wallet-assets/wallet-asset-order';
import type { TreeNode } from '../../ui/tree/tree';

/** The pills a wallet asset can carry; «Вимкнено» is the wallet's word, «В архіві» the catalogue's. */
export const disabledMark = (): string => $localize`:@@walletAsset.disabled:Disabled`;
export const archivedMark = (): string => $localize`:@@walletAsset.archived:Archived`;
export const reportingMark = (): string => $localize`:@@walletAsset.reporting:Reporting currency`;

function assetOps(reporting: AssetId | null, held: ReadonlySet<AssetId>): LeafOps<WalletAssetView> {
  return {
    ...walletAssetOrder,
    isHidden: (w) => !w.isActive && !held.has(w.asset.id),
    node: (w): TreeNode => {
      const icon = w.icon ?? w.asset.icon;
      const notes = [
        ...(w.asset.id === reporting ? [{ text: reportingMark() }] : []),
        ...(w.asset.scope === 'Wallet' ? [{ text: ownMark, accent: true }] : []),
        ...(w.asset.isActive ? [] : [{ text: archivedMark() }]),
        ...(w.isActive ? [] : [{ text: disabledMark() }]),
      ];
      return {
        id: walletAssetOrder.nodeId(w),
        label: walletAssetName(w),
        chip: assetChip(w.asset),
        ...(icon ? { iconId: icon } : {}),
        account: true,
        link: ['/assets', w.asset.id],
        tickers: w.asset.ticker,
        ...(notes.length ? { notes } : {}),
        ...(w.isActive ? {} : { dimmed: true }),
      };
    },
  };
}

/** The assets tree: the wallet's `Assets` folders with the wallet assets inside, subfolders first. */
export type AssetTree = FolderLeaves<WalletAssetView>;

/**
 * `assets` are all of the wallet's assets, disabled ones included; they are shown only with `showDisabled`, except the
 * disabled ones in `held` (a balance on an account still holds them), which are shown dimmed always.
 */
export function assetTree(
  folders: FolderTree,
  assets: readonly WalletAssetView[],
  showDisabled: boolean,
  reporting: AssetId | null,
  held: ReadonlySet<AssetId> = new Set(),
): AssetTree {
  return new FolderLeaves(folders, assets, assetOps(reporting, held), showDisabled);
}
