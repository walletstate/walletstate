import type { WalletAssetView } from '../../api/generated';
import type { LeafOps } from '../folders/folder-leaves';

/** The name a wallet asset goes by in the wallet: its own name, else the catalogue's. */
export const walletAssetName = (w: WalletAssetView): string => w.displayName || w.asset.name;

/** The ordering facts of wallet assets; the rows are added where the tree is built. */
export const walletAssetOrder: Omit<LeafOps<WalletAssetView>, 'node'> = {
  key: (w) => w.asset.id,
  nodeId: (w) => `asset-${w.asset.id}`,
  folder: (w) => w.folder ?? null,
  idx: (w) => w.idx,
  placeAt: (w, folder, idx) => ({ ...w, folder, idx }),
  isHidden: (w) => !w.isActive,
  label: walletAssetName,
};

/** For the optimistic moves of the store: ordering needs no rows. */
export const walletAssetPlacing: LeafOps<WalletAssetView> = {
  ...walletAssetOrder,
  node: (w) => ({ id: walletAssetOrder.nodeId(w), label: walletAssetName(w) }),
};
