import type { FolderId, FolderView } from '../../api/generated';
import { FolderTree } from '../folders/folder-tree';
import { type CheckLeaf, categoryGroups, checkNodes, folderIds, itemIds } from './check-nodes';

const folder = (id: string, name: string, idx: number, parent?: string): FolderView => ({
  id: id as FolderId,
  kind: 'Accounts',
  name,
  idx,
  ...(parent ? { parent: parent as FolderId } : {}),
});
const leaf = (
  id: string,
  label: string,
  idx: number,
  folderId?: string,
  retired = false,
): CheckLeaf => ({
  id,
  label,
  idx,
  folder: (folderId ?? null) as FolderId | null,
  retired,
});

describe('check nodes', () => {
  const tree = new FolderTree([
    folder('1', 'MonoBank', 0),
    folder('2', 'Archive', 1, '1'),
    folder('3', 'PrivatBank', 1),
  ]);
  const nodes = checkNodes(tree, [
    leaf('11', 'Mono White', 2, '1'),
    leaf('12', 'Mono Black', 1, '1'),
    leaf('13', 'Mono Old', 0, '1', true),
    leaf('14', 'Cash', 0),
    leaf('15', 'Old cash', 1, undefined, true),
  ]);

  it('puts subfolders before the items of a folder, and top-level items after the folders', () => {
    expect(nodes.map((n) => n.label)).toEqual(['MonoBank', 'PrivatBank', 'Cash', 'Old cash']);
    expect(nodes[0]!.children!.map((n) => n.label)).toEqual([
      'Archive',
      'Mono Black',
      'Mono White',
      'Mono Old',
    ]);
  });

  it('marks folders and retired items', () => {
    expect(nodes[0]!.folder).toBe(true);
    expect(nodes[3]!.retired).toBe(true);
    expect(nodes[2]!.retired).toBeUndefined();
  });

  it('lists the folders and the items at any depth', () => {
    expect(folderIds(nodes)).toEqual(['1', '2', '3']);
    expect(itemIds(nodes)).toEqual(['12', '11', '13', '14', '15']);
  });

  it('heads the categories with expenses, then income', () => {
    const groups = categoryGroups(nodes, []);
    expect(groups.map((g) => g.label)).toEqual(['Витрати', 'Доходи']);
    expect(groups[0]!.nodes).toBe(nodes);
  });
});
