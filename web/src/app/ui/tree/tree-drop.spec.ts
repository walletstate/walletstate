import { DropIndex, zoneAt } from './tree-drop';

// banks (monobank (cards), privat), cash, deposits
const nodes = [
  {
    id: 'banks',
    children: [{ id: 'monobank', children: [{ id: 'cards' }] }, { id: 'privat' }],
  },
  { id: 'cash' },
  { id: 'deposits' },
];

describe('tree drop zones', () => {
  it('splits a row into upper third, middle and lower third', () => {
    expect(zoneAt(2, 36)).toBe('before');
    expect(zoneAt(18, 36)).toBe('into');
    expect(zoneAt(34, 36)).toBe('after');
  });

  it('drops into a folder as its last child', () => {
    const index = new DropIndex(nodes);
    expect(index.resolve('cash', 'banks', 'into')).toEqual({
      id: 'cash',
      parent: 'banks',
      index: 2,
    });
  });

  it('drops before and after a row among the other siblings', () => {
    const index = new DropIndex(nodes);
    expect(index.resolve('deposits', 'banks', 'before')).toEqual({
      id: 'deposits',
      parent: null,
      index: 0,
    });
    expect(index.resolve('banks', 'deposits', 'after')).toEqual({
      id: 'banks',
      parent: null,
      index: 2,
    });
    expect(index.resolve('cards', 'cash', 'before')).toEqual({
      id: 'cards',
      parent: null,
      index: 1,
    });
  });

  it('is not a move when the node would stay where it is', () => {
    const index = new DropIndex(nodes);
    expect(index.resolve('cash', 'cash', 'after')).toBeNull();
    expect(index.resolve('cash', 'banks', 'after')).toBeNull();
    expect(index.resolve('cash', 'deposits', 'before')).toBeNull();
  });

  it('never drops a node onto itself or into its own subtree', () => {
    const index = new DropIndex(nodes);
    expect(index.resolve('banks', 'banks', 'into')).toBeNull();
    expect(index.resolve('banks', 'cards', 'into')).toBeNull();
    expect(index.resolve('banks', 'privat', 'before')).toBeNull();
    expect([...index.subtree('banks')]).toEqual(['banks', 'monobank', 'cards', 'privat']);
  });

  it('treats the lower third of an open folder as the gap before its first subfolder', () => {
    const index = new DropIndex(nodes);
    const over = index.effective('banks', 'after', true);
    expect(over).toEqual({ id: 'monobank', zone: 'before' });
    expect(index.resolve('cash', over.id, over.zone)).toEqual({
      id: 'cash',
      parent: 'banks',
      index: 0,
    });
  });

  it('keeps «after» for a collapsed folder, a folder without subfolders and the other zones', () => {
    const index = new DropIndex(nodes);
    expect(index.effective('banks', 'after', false)).toEqual({ id: 'banks', zone: 'after' });
    expect(index.effective('cash', 'after', true)).toEqual({ id: 'cash', zone: 'after' });
    expect(index.effective('banks', 'before', true)).toEqual({ id: 'banks', zone: 'before' });
    expect(index.effective('banks', 'into', true)).toEqual({ id: 'banks', zone: 'into' });
  });

  it('keeps «after» on an open folder whose children are only accounts', () => {
    const index = new DropIndex([
      { id: 'banks', children: [{ id: 'privat', account: true }] },
      { id: 'cash' },
    ]);
    expect(index.effective('banks', 'after', true)).toEqual({ id: 'banks', zone: 'after' });
    expect(index.resolve('cash', 'banks', 'after')).toBeNull();
    expect(index.resolve('cash', 'banks', 'before')).toEqual({
      id: 'cash',
      parent: null,
      index: 0,
    });
  });
});
