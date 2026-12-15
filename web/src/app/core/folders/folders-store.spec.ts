import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';

import type { WalletId } from '../../api/generated';
import { fakeApi, fakeState, folder, folders, john } from '../../../testing/fake-api';
import { settle } from '../../../testing/test-app';
import { apiInterceptor } from '../http/api-interceptor';
import { FOLDER_KIND, FoldersStore } from './folders-store';

const names = (store: FoldersStore) =>
  store
    .tree()
    .ordered()
    .map((f) => `${f.parent ? '  ' : ''}${f.name}`);

describe('folders store', () => {
  const a = folder('A');
  const b = folder('B');
  const c = folder('C');
  const deep = ['D1', 'D2', 'D3', 'D4'].reduce<ReturnType<typeof folder>[]>(
    (list, name) => [...list, folder(name, list[list.length - 1] ?? null)],
    [],
  );
  const wallet = '10' as WalletId;

  async function start() {
    const state = fakeState({ folders: folders(a, b, c, ...deep) });
    state.session = {
      user: john,
      walletId: wallet,
      expiresAt: '2026-11-23T18:00:00Z',
    };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([apiInterceptor, fakeApi(state)])),
        { provide: FOLDER_KIND, useValue: 'Accounts' },
        FoldersStore,
      ],
    });
    const store = TestBed.inject(FoldersStore);
    store.enter(wallet);
    await settle();
    return { state, store };
  }

  it('goes back to the server tree, not to a stale snapshot, when overlapping moves end differently', async () => {
    const { state, store } = await start();
    const [d1, , , d4] = deep;
    // someone else gave C a subfolder, so moving C below D4 is refused as too deep
    state.folders.push(folder('Cc', c));
    const refused = store.move(c.id, d4!.id, 0);
    const accepted = store.move(a.id, d1!.id, 1);
    expect((await refused).ok).toBe(false);
    expect((await accepted).ok).toBe(true);
    await settle();
    expect(names(store)).toEqual(expect.arrayContaining(['B', 'C', '  Cc', 'D1', '  D2', '  A']));
    expect(store.tree().get(a.id)?.parent).toBe(d1!.id);
    expect(store.tree().get(c.id)?.parent ?? null).toBeNull();
    expect(store.tree().size).toBe(state.folders.length);
  });

  it('restores the tree when a lone move is refused', async () => {
    const { state, store } = await start();
    state.folders.push(folder('Cc', c));
    const result = await store.move(c.id, deep[3]!.id, 0);
    expect(result.ok).toBe(false);
    await settle();
    expect(store.tree().get(c.id)?.parent ?? null).toBeNull();
  });
});
