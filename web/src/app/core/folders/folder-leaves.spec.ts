import type { FolderId } from '../../api/generated';
import { folder, folders } from '../../../testing/fake-api';
import type { TreeMove, TreeOver } from '../../ui/tree/tree';
import { FolderLeaves, type LeafOps, leavesIn, placed } from './folder-leaves';
import { FolderTree } from './folder-tree';

interface Item {
  readonly id: string;
  readonly name: string;
  readonly folder: FolderId | null;
  readonly idx: number;
  readonly off: boolean;
}

const ops: LeafOps<Item> = {
  key: (i) => i.id,
  nodeId: (i) => `item-${i.id}`,
  folder: (i) => i.folder,
  idx: (i) => i.idx,
  placeAt: (i, folder, idx) => ({ ...i, folder, idx }),
  isHidden: (i) => i.off,
  label: (i) => i.name,
  node: (i) => ({ id: `item-${i.id}`, label: i.name, account: true }),
};

const item = (id: string, folder: FolderId | null, idx: number, off = false): Item => ({
  id,
  name: id,
  folder,
  idx,
  off,
});

const crypto = folder('Крипта');
const stable = folder('Стейблкоїни', crypto);
const bonds = folder('ОВДП');
const tree = new FolderTree(folders(crypto, stable, bonds));

const list = [
  item('a', crypto.id, 0),
  item('b', crypto.id, 1, true),
  item('c', stable.id, 0),
  item('d', null, 0),
  item('e', null, 1),
];

const move = (id: string, parent: string | null, index: number): TreeMove => ({
  id,
  parent,
  index,
});
const over = (id: string, zone: TreeOver['zone']): TreeOver => ({ id, zone });
const node = (id: string) => `item-${id}`;
const view = (showHidden = false) => new FolderLeaves(tree, list, ops, showHidden);
const labels = (t: FolderLeaves<Item>) => {
  const walk = (nodes: ReturnType<FolderLeaves<Item>['nodes']>): string[] =>
    nodes.flatMap((n) => [n.label, ...walk(n.children ?? [])]);
  return walk(t.nodes());
};

describe('placing leaves', () => {
  it('lists a folder in order, hidden ones included', () => {
    expect(leavesIn(list, ops, crypto.id).map((i) => i.id)).toEqual(['a', 'b']);
    expect(leavesIn(list, ops, null).map((i) => i.id)).toEqual(['d', 'e']);
  });

  it('puts a leaf into a folder at an index and renumbers both folders', () => {
    const next = placed(list, list[3]!, crypto.id, 1, ops);
    expect(leavesIn(next, ops, crypto.id).map((i) => [i.id, i.idx])).toEqual([
      ['a', 0],
      ['d', 1],
      ['b', 2],
    ]);
    expect(leavesIn(next, ops, null).map((i) => [i.id, i.idx])).toEqual([['e', 0]]);
  });

  it('places a leaf past the end last and renumbers within its folder', () => {
    expect(
      leavesIn(placed(list, list[0]!, crypto.id, 99, ops), ops, crypto.id).map((i) => i.id),
    ).toEqual(['b', 'a']);
  });

  it('moves only the leaves the tree predicate picks', () => {
    const mixed = [...list, item('x', null, 0)];
    const next = placed(mixed, mixed[3]!, crypto.id, 0, ops, (i) => i.id !== 'x');
    expect(next.find((i) => i.id === 'x')).toEqual(mixed[5]);
    expect(next.find((i) => i.id === 'e')?.idx).toBe(0);
  });
});

describe('folder leaves', () => {
  it('lists subfolders first, then the leaves of a folder, hiding hidden ones', () => {
    expect(labels(view())).toEqual(['Крипта', 'Стейблкоїни', 'c', 'a', 'ОВДП', 'd', 'e']);
    expect(labels(view(true))).toContain('b');
  });

  it('lets a leaf into a folder or next to another leaf, never among folders', () => {
    const t = view();
    expect(t.allows(move(node('d'), bonds.id, 0), over(bonds.id, 'into'))).toBe(true);
    expect(t.allows(move(node('d'), crypto.id, 0), over(node('a'), 'before'))).toBe(true);
    expect(t.allows(move(node('d'), null, 1), over(node('e'), 'after'))).toBe(true);
    expect(t.allows(move(node('d'), null, 0), over(bonds.id, 'before'))).toBe(false);
    expect(t.allows(move(node('d'), null, 1), over(bonds.id, 'after'))).toBe(false);
    expect(t.allows(move(node('d'), crypto.id, 0), over(node('a'), 'into'))).toBe(false);
  });

  it('lets a folder only among folders, never into or next to a leaf', () => {
    const t = view();
    expect(t.allows(move(bonds.id, null, 0), over(crypto.id, 'before'))).toBe(true);
    expect(t.allows(move(bonds.id, crypto.id, 1), over(crypto.id, 'into'))).toBe(true);
    expect(t.allows(move(bonds.id, crypto.id, 2), over(node('a'), 'after'))).toBe(false);
    expect(t.allows(move(bonds.id, null, 2), over(node('e'), 'before'))).toBe(false);
    expect(t.allows(move(crypto.id, stable.id, 0), over(stable.id, 'into'))).toBe(false);
  });

  it('turns a drop next to a leaf into an index among all the leaves of the folder', () => {
    // shown in Крипта: Стейблкоїни, a; b (hidden) follows a
    expect(view().leafPlace(move(node('d'), crypto.id, 1))).toEqual({
      leaf: list[3],
      folder: crypto.id,
      index: 0,
    });
    expect(view().leafPlace(move(node('d'), crypto.id, 2))).toEqual({
      leaf: list[3],
      folder: crypto.id,
      index: 2,
    });
    expect(view(true).leafPlace(move(node('d'), crypto.id, 3))).toEqual({
      leaf: list[3],
      folder: crypto.id,
      index: 2,
    });
  });

  it('drops a leaf into a folder as its last leaf', () => {
    expect(view().leafPlace(move(node('d'), stable.id, 1))).toEqual({
      leaf: list[3],
      folder: stable.id,
      index: 1,
    });
  });

  it('does not place a folder as a leaf, and counts only folders in a folder drop', () => {
    expect(view().leafPlace(move(bonds.id, null, 0))).toBeNull();
    expect(view().folderPlace(move(bonds.id, crypto.id, 3))).toEqual({
      id: bonds.id,
      parent: crypto.id,
      index: 1,
    });
  });

  it('counts the leaves below a folder, hidden included, and offers the folders with their paths', () => {
    expect(view().leavesBelow(crypto.id)).toBe(3);
    expect(view().leavesBelow(bonds.id)).toBe(0);
    expect(
      view()
        .folderChoices()
        .map((c) => c.path),
    ).toEqual(['Крипта', 'Крипта › Стейблкоїни', 'ОВДП']);
    expect(view().isEmpty).toBe(false);
    expect(new FolderLeaves(new FolderTree([]), [], ops, false).isEmpty).toBe(true);
  });
});
