import type { FolderView, FolderId } from '../../api/generated';
import type { TreeMove, TreeNode } from '../../ui/tree/tree';

/** The server's limit: a top-level folder is level 1. */
export const MaxDepth = 5;

export interface Target {
  /** null: the top level. */
  readonly parent: FolderId | null;
  readonly folder: FolderView | null;
  readonly depth: number;
}

/**
 * The folders of one wallet and kind with the same rules as the server's `FolderTree`
 * (depth, height, subtree, placing), so invalid moves are never offered. Every change returns a new tree.
 */
export class FolderTree {
  private readonly byId: ReadonlyMap<FolderId, FolderView>;
  private readonly kids: ReadonlyMap<FolderId | null, readonly FolderView[]>;

  constructor(folders: readonly FolderView[]) {
    this.byId = new Map(folders.map((f) => [f.id, f]));
    const groups = new Map<FolderId | null, FolderView[]>();
    for (const f of folders) {
      const key = f.parent ?? null;
      groups.set(key, [...(groups.get(key) ?? []), f]);
    }
    for (const list of groups.values()) list.sort((a, b) => a.idx - b.idx);
    this.kids = groups;
  }

  get size(): number {
    return this.byId.size;
  }

  /** Every folder, each followed by its subfolders, siblings in order. */
  ordered(): readonly FolderView[] {
    const below = (parent: FolderId | null): FolderView[] =>
      this.children(parent).flatMap((f) => [f, ...below(f.id)]);
    return below(null);
  }

  get(id: FolderId): FolderView | undefined {
    return this.byId.get(id);
  }

  children(parent: FolderId | null): readonly FolderView[] {
    return this.kids.get(parent) ?? [];
  }

  /** The names from the top level down to the folder: «Банки › Monobank». */
  path(id: FolderId): string {
    const names: string[] = [];
    for (let at = this.byId.get(id); at; at = at.parent ? this.byId.get(at.parent) : undefined)
      names.unshift(at.name);
    return names.join(' › ');
  }

  /** The level of a folder: a top-level folder is 1. */
  depthOf(id: FolderId): number {
    let depth = 0;
    for (let at = this.byId.get(id); at && depth <= this.size;) {
      depth++;
      at = at.parent ? this.byId.get(at.parent) : undefined;
    }
    return depth;
  }

  /** The levels of the subtree: a folder without subfolders is 1. */
  heightOf(id: FolderId): number {
    return 1 + Math.max(0, ...this.children(id).map((f) => this.heightOf(f.id)));
  }

  /** The folder and everything below it, depth first. */
  subtree(id: FolderId): readonly FolderView[] {
    const folder = this.byId.get(id);
    return folder ? [folder, ...this.children(id).flatMap((f) => this.subtree(f.id))] : [];
  }

  /** The subfolders of a folder at any depth. */
  descendants(id: FolderId): readonly FolderView[] {
    return this.subtree(id).slice(1);
  }

  /** Every place a folder may be moved to, depth first: the top level, then each folder that is not in its subtree and leaves room for its height. */
  targets(id: FolderId): readonly Target[] {
    const height = this.heightOf(id);
    const out: Target[] = [{ parent: null, folder: null, depth: 0 }];
    const walk = (parent: FolderId | null, depth: number): void => {
      for (const f of this.children(parent)) {
        if (f.id === id) continue;
        if (depth + height <= MaxDepth) out.push({ parent: f.id, folder: f, depth });
        walk(f.id, depth + 1);
      }
    };
    walk(null, 1);
    return out;
  }

  canMove(id: FolderId, parent: FolderId | null): boolean {
    if (parent === null) return this.byId.has(id);
    return this.targets(id).some((t) => t.parent === parent);
  }

  /** Whether the move is allowed by the tree rules. */
  allows(move: TreeMove): boolean {
    return this.canMove(move.id as FolderId, move.parent as FolderId | null);
  }

  /** The folder with its subtree under `parent` at `index` (among the others there), siblings renumbered. */
  moved(id: FolderId, parent: FolderId | null, index: number): FolderTree {
    const folder = this.byId.get(id);
    if (!folder) return this;
    const from = folder.parent ?? null;
    const others = this.children(parent).filter((f) => f.id !== id);
    const at = Math.max(0, Math.min(index, others.length));
    const target = renumber([...others.slice(0, at), { ...folder, parent }, ...others.slice(at)]);
    const left = from === parent ? [] : renumber(this.children(from).filter((f) => f.id !== id));
    return this.replace([...left, ...target]);
  }

  added(folder: FolderView): FolderTree {
    return this.replace([folder]);
  }

  renamed(id: FolderId, name: string): FolderTree {
    const folder = this.byId.get(id);
    return folder ? this.replace([{ ...folder, name }]) : this;
  }

  removed(id: FolderId): FolderTree {
    const folder = this.byId.get(id);
    if (!folder) return this;
    const left = renumber(this.children(folder.parent ?? null).filter((f) => f.id !== id));
    return new FolderTree([...this.byId.values()].filter((f) => f.id !== id)).replace(left);
  }

  /** The tree for the `ws-tree` component: folders with their subfolders in order. */
  nodes(): readonly TreeNode[] {
    const build = (parent: FolderId | null): TreeNode[] =>
      this.children(parent).map((f) => {
        const children = build(f.id);
        return {
          id: f.id,
          label: f.name,
          icon: 'folder',
          ...(children.length ? { children } : {}),
        };
      });
    return build(null);
  }

  private replace(changed: readonly FolderView[]): FolderTree {
    const ids = new Set(changed.map((f) => f.id));
    return new FolderTree([...[...this.byId.values()].filter((f) => !ids.has(f.id)), ...changed]);
  }
}

function renumber(folders: readonly FolderView[]): FolderView[] {
  return folders.map((f, idx) => ({ ...f, idx }));
}
