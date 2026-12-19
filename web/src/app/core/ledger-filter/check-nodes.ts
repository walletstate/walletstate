import type { FolderId } from '../../api/generated';
import type { FolderTree } from '../folders/folder-tree';

/** A row of a check tree: a folder with what it holds, or an item (account, category, asset, subject). */
export interface CheckNode {
  readonly id: string;
  readonly label: string;
  readonly folder?: boolean;
  readonly retired?: boolean;
  readonly children?: readonly CheckNode[];
}

/** Nodes under an optional heading («Витрати», «Доходи»). */
export interface CheckGroup {
  readonly label: string | null;
  readonly nodes: readonly CheckNode[];
}

/** An item as the tree is built from: where it is, in what order, and whether it is retired. */
export interface CheckLeaf {
  readonly id: string;
  readonly label: string;
  readonly folder: FolderId | null | undefined;
  readonly idx: number;
  readonly retired: boolean;
}

/**
 * The nodes of one folder tree and its leaves: in a folder its subfolders first, then its items by position with the
 * retired ones last; top-level items after the top-level folders.
 */
export function checkNodes(tree: FolderTree, leaves: readonly CheckLeaf[]): readonly CheckNode[] {
  const itemsIn = (folder: FolderId | null): CheckNode[] =>
    leaves
      .filter((l) => (l.folder ?? null) === folder)
      .sort((a, b) => Number(a.retired) - Number(b.retired) || a.idx - b.idx)
      .map((l) => ({ id: l.id, label: l.label, ...(l.retired ? { retired: true } : {}) }));
  const below = (parent: FolderId | null): CheckNode[] => [
    ...tree.children(parent).map((f): CheckNode => ({
      id: f.id,
      label: f.name,
      folder: true,
      children: below(f.id),
    })),
    ...itemsIn(parent),
  ];
  return below(null);
}

/** The nodes without the folders that hold nothing, except those `keep` names. */
export function withoutEmptyFolders(
  nodes: readonly CheckNode[],
  keep: ReadonlySet<string>,
): readonly CheckNode[] {
  return nodes.flatMap((n): CheckNode[] => {
    if (!n.folder) return [n];
    const children = withoutEmptyFolders(n.children ?? [], keep);
    return children.length > 0 || keep.has(n.id) ? [{ ...n, children }] : [];
  });
}

/** The ids of every folder in the nodes, at any depth. */
export function folderIds(nodes: readonly CheckNode[]): readonly string[] {
  return nodes.flatMap((n) => (n.folder ? [n.id, ...folderIds(n.children ?? [])] : []));
}

/** The ids of every item (not folder) in the nodes, at any depth. */
export function itemIds(nodes: readonly CheckNode[]): readonly string[] {
  return nodes.flatMap((n) => (n.folder ? itemIds(n.children ?? []) : [n.id]));
}

/** The nodes of the categories section: expenses, then income, each under its heading. */
export function categoryGroups(
  expense: readonly CheckNode[],
  income: readonly CheckNode[],
): readonly CheckGroup[] {
  return [
    { label: $localize`:@@ledgerFilter.group.expenses:Expenses`, nodes: expense },
    { label: $localize`:@@ledgerFilter.group.income:Income`, nodes: income },
  ];
}
