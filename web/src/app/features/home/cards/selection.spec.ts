import type { AccountId, AccountView, FolderId, FolderView } from '../../../api/generated';
import { FolderTree } from '../../../core/folders/folder-tree';
import { resolve } from './selection';

const folder = (id: string, parent: string | null = null): FolderView => ({
  id: id as FolderId,
  kind: 'Accounts',
  parent: parent as FolderId | null,
  name: id,
  idx: 0,
});
const account = (
  id: string,
  inFolder: string | null = null,
  more: Partial<AccountView> = {},
): AccountView => ({
  id: id as AccountId,
  type: 'Asset',
  folder: inFolder as FolderId | null,
  name: id,
  supportedAssets: [],
  tags: [],
  idx: 0,
  isActive: true,
  ...more,
});

describe('what a choice stands for', () => {
  const tree = new FolderTree([folder('banks'), folder('mono', 'banks'), folder('other')]);
  const accounts = [
    account('a', 'banks'),
    account('b', 'mono'),
    account('c', 'other'),
    account('d'),
    account('sys', null, { role: 'Opening', type: 'Equity' }),
  ];

  it('a folder stands for everything in it and its subfolders', () => {
    const r = resolve({ accounts: [], folders: ['banks' as FolderId] }, accounts, tree);
    expect([...r.ids].sort()).toEqual(['a', 'b']);
    expect(r.exists).toBe(true);
  });

  it('an account inside a chosen folder has no root of its own', () => {
    const r = resolve(
      { accounts: ['a' as AccountId, 'd' as AccountId], folders: ['banks' as FolderId] },
      accounts,
      tree,
    );
    expect(r.roots).toEqual({ folders: ['banks'], accounts: ['d'] });
  });

  it('a chosen subfolder of a chosen folder is covered by it', () => {
    const r = resolve(
      { accounts: [], folders: ['banks' as FolderId, 'mono' as FolderId] },
      accounts,
      tree,
    );
    expect(r.roots.folders).toEqual(['banks']);
  });

  it('drops what no longer exists, and says so when nothing is left', () => {
    const gone = resolve(
      { accounts: ['x' as AccountId], folders: ['y' as FolderId] },
      accounts,
      tree,
    );
    expect(gone.exists).toBe(false);
    expect(gone.ids.size).toBe(0);
    const some = resolve(
      { accounts: ['x' as AccountId, 'd' as AccountId], folders: [] },
      accounts,
      tree,
    );
    expect(some.exists).toBe(true);
    expect([...some.ids]).toEqual(['d']);
  });

  it('never covers a system account', () => {
    const r = resolve({ accounts: ['sys' as AccountId], folders: [] }, accounts, tree);
    expect(r.exists).toBe(false);
  });
});
