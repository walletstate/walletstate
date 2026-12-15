import type { FolderView, FolderId } from '../../api/generated';
import { folder, folders } from '../../../testing/fake-api';
import { FolderTree } from './folder-tree';

const id = (f: FolderView) => f.id;
const idx = (t: FolderTree, parent: FolderId | null) => t.children(parent).map((f) => f.idx);

describe('folder tree rules', () => {
  const banks = folder('Банки');
  const mono = folder('Monobank', banks);
  const cards = folder('Картки', mono);
  const cash = folder('Готівка');
  const deposits = folder('Депозити');
  const tree = new FolderTree(folders(banks, mono, cards, cash, deposits));

  it('counts depth, height and subtree', () => {
    expect(tree.depthOf(cards.id)).toBe(3);
    expect(tree.heightOf(banks.id)).toBe(3);
    expect(tree.heightOf(cash.id)).toBe(1);
    expect(tree.subtree(banks.id).map(id)).toEqual([banks.id, mono.id, cards.id]);
  });

  it('lists targets without the folder, its subtree and levels that are too deep', () => {
    expect(tree.targets(banks.id).map((t) => t.folder?.name ?? null)).toEqual([
      null,
      'Готівка',
      'Депозити',
    ]);
    // a folder of height 3 may go below level 2 at most: Банки(1) and Monobank(2) are fine, Картки(3) is not
    expect(tree.targets(cash.id).map((t) => t.folder?.name ?? null)).toEqual([
      null,
      'Банки',
      'Monobank',
      'Картки',
      'Депозити',
    ]);
    const chain = ['A', 'B', 'C', 'D', 'E'].reduce<FolderView[]>(
      (list, name) => [...list, folder(name, list[list.length - 1] ?? null)],
      [],
    );
    const deep = new FolderTree(folders(...chain, cash));
    expect(deep.targets(cash.id).map((t) => t.folder?.name ?? null)).toEqual([
      null,
      'A',
      'B',
      'C',
      'D',
    ]);
  });

  it('moves a folder with its subtree and keeps every sibling list numbered 0..n-1', () => {
    const moved = tree.moved(mono.id, null, 0);
    expect(moved.children(null).map((f) => f.name)).toEqual([
      'Monobank',
      'Банки',
      'Готівка',
      'Депозити',
    ]);
    expect(idx(moved, null)).toEqual([0, 1, 2, 3]);
    expect(moved.children(banks.id)).toEqual([]);
    expect(moved.depthOf(cards.id)).toBe(2);
    expect(moved.size).toBe(tree.size);
  });

  it('places among the other siblings when moving within one parent', () => {
    const moved = tree.moved(banks.id, null, 2);
    expect(moved.children(null).map((f) => f.name)).toEqual(['Готівка', 'Депозити', 'Банки']);
    expect(idx(moved, null)).toEqual([0, 1, 2]);
  });

  it('removes a folder and renumbers its siblings', () => {
    const left = tree.removed(cash.id);
    expect(left.children(null).map((f) => f.name)).toEqual(['Банки', 'Депозити']);
    expect(idx(left, null)).toEqual([0, 1]);
  });
});
