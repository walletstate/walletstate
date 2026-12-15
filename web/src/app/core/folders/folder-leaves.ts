import type { FolderId } from '../../api/generated';
import type { TreeMove, TreeNode, TreeOver } from '../../ui/tree/tree';
import { FolderTree } from './folder-tree';

/**
 * What the folder tree needs to know about the things that live in folders (accounts, wallet assets): where they are,
 * in what order, how to change that and how a row looks. Every tree of folders with leaves is built on it.
 */
export interface LeafOps<L> {
  /** Identifies a leaf in lists. */
  key(leaf: L): string;
  /** The id of the leaf's row; folders use their own ids, so it must not clash with them. */
  nodeId(leaf: L): string;
  folder(leaf: L): FolderId | null;
  idx(leaf: L): number;
  /** The leaf in `folder` at position `idx`. */
  placeAt(leaf: L, folder: FolderId | null, idx: number): L;
  /** A retired or disabled leaf: hidden unless the page shows them. */
  isHidden(leaf: L): boolean;
  label(leaf: L): string;
  node(leaf: L): TreeNode;
}

/** The leaves of a folder (null: the top level), in order, hidden ones included; `list` holds one tree's leaves. */
export function leavesIn<L>(
  list: readonly L[],
  ops: LeafOps<L>,
  folder: FolderId | null,
): readonly L[] {
  return list.filter((l) => ops.folder(l) === folder).sort((a, b) => ops.idx(a) - ops.idx(b));
}

const renumber = <L>(leaves: readonly L[], ops: LeafOps<L>, folder: FolderId | null): L[] =>
  leaves.map((l, idx) => ops.placeAt(l, folder, idx));

/**
 * The list after `leaf` moved into `folder` at `index` among the leaves already there (hidden ones count, an index
 * past the end places it last); both folders are renumbered like the server does. `sameTree` picks the leaves of
 * the leaf's own tree when `list` holds several.
 */
export function placed<L>(
  list: readonly L[],
  leaf: L,
  folder: FolderId | null,
  index: number,
  ops: LeafOps<L>,
  sameTree: (l: L) => boolean = () => true,
): readonly L[] {
  const tree = list.filter(sameTree);
  const from = ops.folder(leaf);
  const others = leavesIn(tree, ops, folder).filter((l) => ops.key(l) !== ops.key(leaf));
  const at = Math.max(0, Math.min(index, others.length));
  const target = renumber([...others.slice(0, at), leaf, ...others.slice(at)], ops, folder);
  const left =
    from === folder
      ? []
      : renumber(
          leavesIn(tree, ops, from).filter((l) => ops.key(l) !== ops.key(leaf)),
          ops,
          from,
        );
  const changed = new Map([...left, ...target].map((l) => [ops.key(l), l]));
  return list.map((l) => changed.get(ops.key(l)) ?? l);
}

/** A leaf placed in a folder (null: the top level) at `index` among the folder's leaves. */
export interface LeafPlace<L> {
  readonly leaf: L;
  readonly folder: FolderId | null;
  readonly index: number;
}

/** A folder placed under `parent` at `index` among the parent's subfolders. */
export interface FolderPlace {
  readonly id: FolderId;
  readonly parent: FolderId | null;
  readonly index: number;
}

/**
 * One tree: its folders with the leaves inside, the subfolders of a folder first. It builds the rows of `ws-tree` and
 * decides which drops are allowed and what they mean for the server (a leaf goes into a folder or next to another
 * leaf, a folder never among leaves).
 */
export class FolderLeaves<L> {
  private readonly byNode = new Map<string, L>();
  private readonly shown: readonly L[];

  constructor(
    readonly folders: FolderTree,
    /** The tree's leaves, hidden ones included. */
    readonly leaves: readonly L[],
    private readonly ops: LeafOps<L>,
    readonly showHidden: boolean,
  ) {
    this.shown = leaves.filter((l) => showHidden || !ops.isHidden(l));
    for (const l of leaves) this.byNode.set(ops.nodeId(l), l);
  }

  get isEmpty(): boolean {
    return this.folders.size === 0 && this.shown.length === 0;
  }

  leaf(nodeId: string): L | undefined {
    return this.byNode.get(nodeId);
  }

  /** The leaves of a folder, hidden ones included. */
  leavesIn(folder: FolderId | null): readonly L[] {
    return leavesIn(this.leaves, this.ops, folder);
  }

  /** The leaves directly in the folder and in every folder below it: while any exists, the folder cannot be deleted. */
  leavesBelow(folder: FolderId): number {
    return this.folders.subtree(folder).reduce((n, f) => n + this.leavesIn(f.id).length, 0);
  }

  /** The rows of the tree; with `keep` only the leaves it accepts and the folders on the way to them. */
  nodes(keep?: (leaf: L) => boolean): readonly TreeNode[] {
    const build = (parent: FolderId | null): TreeNode[] => [
      ...this.folders.children(parent).flatMap((f): TreeNode[] => {
        const children = build(f.id);
        if (keep && children.length === 0) return [];
        return [
          {
            id: f.id,
            label: f.name,
            icon: 'folder' as const,
            ...(children.length ? { children } : {}),
          },
        ];
      }),
      ...this.shownIn(parent)
        .filter((l) => !keep || keep(l))
        .map((l) => this.ops.node(l)),
    ];
    return build(null);
  }

  /** Whether dropping `move` on `over` is allowed: leaves never land among folders, folders never among leaves. */
  allows(move: TreeMove, over: TreeOver): boolean {
    const onLeaf = this.byNode.has(over.id);
    if (this.byNode.has(move.id)) return over.zone === 'into' ? !onLeaf : onLeaf;
    return !onLeaf && this.folders.allows(move);
  }

  /** What an allowed drop of a leaf means for the server: the index counts all leaves of the folder, hidden ones too. */
  leafPlace(move: TreeMove): LeafPlace<L> | null {
    const leaf = this.byNode.get(move.id);
    if (!leaf) return null;
    const folder = move.parent as FolderId | null;
    const siblings = [
      ...this.folders.children(folder).map((f) => f.id as string),
      ...this.shownIn(folder).map((l) => this.ops.nodeId(l)),
    ].filter((id) => id !== move.id);
    const next = this.byNode.get(siblings[move.index] ?? '');
    const key = this.ops.key(leaf);
    const others = this.leavesIn(folder).filter((l) => this.ops.key(l) !== key);
    const at = next
      ? others.findIndex((l) => this.ops.key(l) === this.ops.key(next))
      : others.length;
    return { leaf, folder, index: at < 0 ? others.length : at };
  }

  /** What an allowed drop of a folder means for the server: the index counts folders only. */
  folderPlace(move: TreeMove): FolderPlace {
    const parent = move.parent as FolderId | null;
    const others = this.folders.children(parent).filter((f) => f.id !== move.id).length;
    return { id: move.id as FolderId, parent, index: Math.min(move.index, others) };
  }

  /** The folders a leaf of this tree can be put into, with their path: «Банки › Monobank». */
  folderChoices(): readonly { readonly id: FolderId; readonly path: string }[] {
    return this.folders.ordered().map((f) => ({ id: f.id, path: this.folders.path(f.id) }));
  }

  /** The hidden state, as the move dialog counts positions. */
  isHidden(leaf: L): boolean {
    return this.ops.isHidden(leaf);
  }

  key(leaf: L): string {
    return this.ops.key(leaf);
  }

  label(leaf: L): string {
    return this.ops.label(leaf);
  }

  idx(leaf: L): number {
    return this.ops.idx(leaf);
  }

  folderOf(leaf: L): FolderId | null {
    return this.ops.folder(leaf);
  }

  private shownIn(folder: FolderId | null): readonly L[] {
    return this.leavesIn(folder).filter((l) => this.showHidden || !this.ops.isHidden(l));
  }
}
