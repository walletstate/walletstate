import type { AccountView, FolderId } from '../../../api/generated';
import { account, accounts, folder, folders } from '../../../../testing/fake-api';
import type { TreeMove, TreeOver } from '../../../ui/tree/tree';
import { FolderTree } from '../../../core/folders/folder-tree';
import { accountNodeId, type TabTree, tabTree } from './account-tree';
import { placed, treeOf } from './account-order';

const banks = folder('Банки');
const mono = folder('Monobank', banks);
const archive = folder('Архів');
const tree = new FolderTree(folders(banks, mono, archive));

const black = account('Mono Black', 'Asset', { folder: mono.id });
const white = account('Mono White', 'Asset', { folder: mono.id });
const privat = account('Privat', 'Asset', { folder: banks.id });
const old = account('Old', 'Asset', { folder: banks.id, isActive: false });
const credit = account('Кредитка', 'Liability');
const cash = account('Готівка', 'Asset');
const all = accounts(black, white, privat, old, credit, cash);

const node = (a: AccountView) => accountNodeId(a.id);
const tab = (showRetired = false) => tabTree(tree, all, showRetired);
const move = (id: string, parent: string | null, index: number): TreeMove => ({
  id,
  parent,
  index,
});
const over = (id: string, zone: TreeOver['zone']): TreeOver => ({ id, zone });
const labels = (t: TabTree) => {
  const walk = (nodes: ReturnType<TabTree['nodes']>): string[] =>
    nodes.flatMap((n) => [n.label, ...walk(n.children ?? [])]);
  return walk(t.nodes());
};

describe('account order', () => {
  it('knows the tree of every type', () => {
    expect(
      (['Asset', 'Liability', 'Equity', 'Income', 'Expense'] as const).map((t) => treeOf(t)),
    ).toEqual(['Accounts', 'Accounts', 'Accounts', 'Income', 'Expense']);
  });

  it('puts an account into a folder at an index and renumbers both folders', () => {
    const next = placed(all, privat, mono.id, 1);
    const inMono = next.filter((a) => a.folder === mono.id).sort((a, b) => a.idx - b.idx);
    expect(inMono.map((a) => [a.name, a.idx])).toEqual([
      ['Mono Black', 0],
      ['Privat', 1],
      ['Mono White', 2],
    ]);
    expect(next.filter((a) => a.folder === banks.id).map((a) => [a.name, a.idx])).toEqual([
      ['Old', 0],
    ]);
  });

  it('places an account past the end last and within its folder renumbers', () => {
    expect(
      placed(all, black, mono.id, 99)
        .filter((a) => a.folder === mono.id)
        .sort((a, b) => a.idx - b.idx)
        .map((a) => a.name),
    ).toEqual(['Mono White', 'Mono Black']);
  });
});

describe('tab tree', () => {
  it('lists the subfolders of a folder first, then its accounts, hiding retired ones', () => {
    expect(labels(tab())).toEqual([
      'Банки',
      'Monobank',
      'Mono Black',
      'Mono White',
      'Privat',
      'Архів',
      'Кредитка',
      'Готівка',
    ]);
    expect(labels(tab(true))).toContain('Old');
  });

  it('marks liabilities with a pill and retired accounts as dimmed with a pill', () => {
    const rows = tab(true).nodes();
    type Row = ReturnType<TabTree['nodes']>[number];
    const flat = (nodes: readonly Row[]): Row[] =>
      nodes.flatMap((n) => [n, ...flat(n.children ?? [])]);
    const find = (name: string): Row => flat(rows).find((n) => n.label === name)!;
    expect(find('Кредитка').pills).toEqual(["Зобов'язання"]);
    expect(find('Old').pills).toEqual(['В архіві']);
    expect(find('Old').dimmed).toBe(true);
    expect(find('Mono Black').pills).toBeUndefined();
  });

  it('lets an account into a folder or next to another account, never among folders', () => {
    const t = tab();
    expect(t.allows(move(node(cash), archive.id, 0), over(archive.id, 'into'))).toBe(true);
    expect(t.allows(move(node(cash), mono.id, 0), over(node(black), 'before'))).toBe(true);
    expect(t.allows(move(node(cash), null, 1), over(node(credit), 'after'))).toBe(true);
    expect(t.allows(move(node(cash), null, 0), over(archive.id, 'before'))).toBe(false);
    expect(t.allows(move(node(cash), null, 1), over(archive.id, 'after'))).toBe(false);
    expect(t.allows(move(node(cash), credit.id, 0), over(node(credit), 'into'))).toBe(false);
  });

  it('lets a folder only among folders, never into or next to an account', () => {
    const t = tab();
    expect(t.allows(move(archive.id, null, 0), over(banks.id, 'before'))).toBe(true);
    expect(t.allows(move(archive.id, banks.id, 1), over(banks.id, 'into'))).toBe(true);
    expect(t.allows(move(archive.id, banks.id, 2), over(node(privat), 'after'))).toBe(false);
    expect(t.allows(move(archive.id, null, 2), over(node(credit), 'before'))).toBe(false);
    expect(t.allows(move(banks.id, mono.id, 0), over(mono.id, 'into'))).toBe(false);
  });

  it('turns a drop next to an account into an index among the folder accounts, retired ones included', () => {
    // visible children of Банки: Monobank, Privat; Old (retired, hidden) sits after Privat
    expect(tab().leafPlace(move(node(cash), banks.id, 1))).toEqual({
      leaf: expect.objectContaining({ id: cash.id }),
      folder: banks.id,
      index: 0,
    });
    expect(tab().leafPlace(move(node(cash), banks.id, 2))).toEqual({
      leaf: expect.objectContaining({ id: cash.id }),
      folder: banks.id,
      index: 2,
    });
    expect(tab(true).leafPlace(move(node(cash), banks.id, 3))).toEqual({
      leaf: expect.objectContaining({ id: cash.id }),
      folder: banks.id,
      index: 2,
    });
  });

  it('drops an account into a folder as its last account', () => {
    expect(tab().leafPlace(move(node(cash), mono.id, 2))).toEqual({
      leaf: expect.objectContaining({ id: cash.id }),
      folder: mono.id,
      index: 2,
    });
  });

  it('counts only folders in a folder drop', () => {
    expect(tab().folderPlace(move(archive.id, banks.id, 3))).toEqual({
      id: archive.id,
      parent: banks.id,
      index: 1,
    });
    expect(tab().folderPlace(move(archive.id, null, 0))).toEqual({
      id: archive.id,
      parent: null,
      index: 0,
    });
  });

  it('counts the accounts below a folder, retired included, and offers the folders with their paths', () => {
    expect(tab().leavesBelow(banks.id)).toBe(4);
    expect(tab().leavesIn(archive.id as FolderId)).toEqual([]);
    expect(
      tab()
        .folderChoices()
        .map((c) => c.path),
    ).toEqual(['Банки', 'Банки › Monobank', 'Архів']);
  });
});
