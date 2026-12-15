/** Where on a row a dragged node is dropped: its upper third, middle or lower third. */
export type DropZone = 'before' | 'into' | 'after';

/** A node placed under `parent` (null: top level) at `index` among that parent's other children. */
export interface TreeMove {
  readonly id: string;
  readonly parent: string | null;
  readonly index: number;
}

export interface DropNode {
  readonly id: string;
  readonly account?: boolean;
  readonly children?: readonly DropNode[];
}

export function zoneAt(offsetY: number, height: number): DropZone {
  if (height <= 0) return 'into';
  const third = height / 3;
  return offsetY < third ? 'before' : offsetY > 2 * third ? 'after' : 'into';
}

interface Place {
  readonly parent: string | null;
  readonly siblings: readonly string[];
  readonly children: readonly string[];
  readonly firstIsFolder: boolean;
}

/** Lookup of where each node sits, built once per tree and reused for every row under the pointer. */
export class DropIndex {
  private readonly places = new Map<string, Place>();

  constructor(nodes: readonly DropNode[]) {
    const walk = (list: readonly DropNode[], parent: string | null): void => {
      const siblings = list.map((n) => n.id);
      for (const node of list) {
        this.places.set(node.id, {
          parent,
          siblings,
          children: (node.children ?? []).map((c) => c.id),
          firstIsFolder: !!node.children?.length && !node.children[0]?.account,
        });
        walk(node.children ?? [], node.id);
      }
    };
    walk(nodes, null);
  }

  /**
   * The row a pointer on `target` in `zone` really means. The lower third of an open folder with subfolders
   * is the gap before its first subfolder, so it becomes «before the first subfolder». A folder whose first child is
   * an account has no subfolders: its lower third still means «after the folder».
   */
  effective(target: string, zone: DropZone, open: boolean): { id: string; zone: DropZone } {
    const place = this.places.get(target);
    const first = place?.firstIsFolder ? place.children[0] : undefined;
    return zone === 'after' && open && first ? { id: first, zone: 'before' } : { id: target, zone };
  }

  /** The node and everything below it. */
  subtree(id: string): ReadonlySet<string> {
    const out = new Set<string>();
    const add = (current: string): void => {
      out.add(current);
      this.places.get(current)?.children.forEach(add);
    };
    add(id);
    return out;
  }

  /** The move that dropping `id` on `target` in `zone` means; null when it is not a move at all. */
  resolve(id: string, target: string, zone: DropZone): TreeMove | null {
    const place = this.places.get(target);
    const source = this.places.get(id);
    if (!place || !source || this.subtree(id).has(target)) return null;
    const parent = zone === 'into' ? target : place.parent;
    const others = (zone === 'into' ? place.children : place.siblings).filter((s) => s !== id);
    const at =
      zone === 'into' ? others.length : others.indexOf(target) + (zone === 'after' ? 1 : 0);
    const unchanged = source.parent === parent && source.siblings.indexOf(id) === at;
    return unchanged ? null : { id, parent, index: at };
  }
}
