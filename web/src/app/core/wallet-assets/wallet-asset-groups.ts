import type { WalletAssetView } from '../../api/generated';
import type { FolderTree } from '../folders/folder-tree';

/** Wallet assets of one folder (or the top level) for a picker. */
export interface WalletAssetGroup {
  readonly key: string;
  /** The folder path; null for the assets at the top level. */
  readonly label: string | null;
  readonly items: readonly WalletAssetView[];
}

/** Wallet assets as a picker offers them: folders in tree order headed by their path, the top level last. */
export function groupWalletAssets(
  tree: FolderTree,
  list: readonly WalletAssetView[],
): readonly WalletAssetGroup[] {
  const inOrder = (items: readonly WalletAssetView[]) => [...items].sort((a, b) => a.idx - b.idx);
  const byFolder = tree.ordered().flatMap((f) => {
    const items = list.filter((w) => w.folder === f.id);
    return items.length
      ? [{ key: f.id as string, label: tree.path(f.id), items: inOrder(items) }]
      : [];
  });
  const top = list.filter((w) => !w.folder);
  return [...byFolder, ...(top.length ? [{ key: '', label: null, items: inOrder(top) }] : [])];
}
