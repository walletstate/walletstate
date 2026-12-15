import { Injectable, computed, inject, signal } from '@angular/core';

import {
  type AccountId,
  AccountsApi,
  type AccountView,
  type ApiError,
  AssetsApi,
  type AssetId,
  type CreateAccountBody,
  type CreateAccountError,
  type FolderId,
  type FolderKind,
  type MoveAccountError,
  type ReactivateAccountError,
  type RetireAccountError,
  type UpdateAccountBody,
  type UpdateAccountError,
  type WalletId,
} from '../../../api/generated';
import type { ApiFailure } from '../../../core/http/api-failure';
import { type ApiResult, request } from '../../../core/http/api-result';
import { placed, treeOf } from './account-order';

export type AccountsStatus = 'loading' | 'ready' | 'failed';

const roleOrder = ['Conversion', 'Opening', 'Unsorted'] as const;

/** The accounts of the current wallet (all trees, retired and system ones included): loads them, applies changes and heals a stale list. */
@Injectable()
export class AccountsStore {
  private readonly api = inject(AccountsApi);
  private readonly assets = inject(AssetsApi);
  private wallet: WalletId | null | undefined;
  private entering: Promise<void> = Promise.resolve();
  private moves = 0;
  private pending = 0;

  readonly list = signal<readonly AccountView[]>([]);
  readonly status = signal<AccountsStatus>('loading');
  readonly failure = signal<ApiFailure<ApiError> | null>(null);
  /** Tickers of the assets accounts support, looked up once per asset. */
  readonly tickers = signal<ReadonlyMap<AssetId, string>>(new Map());

  readonly system = computed(() =>
    this.list()
      .filter((a) => a.role)
      .sort(
        (a, b) => roleOrder.indexOf(a.role ?? 'Unsorted') - roleOrder.indexOf(b.role ?? 'Unsorted'),
      ),
  );

  /** The accounts of a tab (a tree), retired included, in list order. */
  accountsOf(kind: FolderKind): readonly AccountView[] {
    return this.list().filter((a) => !a.role && treeOf(a.type) === kind);
  }

  enter(wallet: WalletId | null): void {
    if (wallet === this.wallet) return;
    this.wallet = wallet;
    this.list.set([]);
    this.tickers.set(new Map());
    this.status.set('loading');
    this.entering = this.load();
  }

  /** The list is current for `wallet` once this returns: one request, whether or not the wallet changed. */
  async current(wallet: WalletId | null): Promise<void> {
    if (wallet === this.wallet) return this.reload();
    this.enter(wallet);
    await this.entering;
  }

  async load(): Promise<void> {
    this.status.set('loading');
    this.failure.set(null);
    await this.reload();
  }

  /** Loads the list again without showing a loading state. */
  async reload(): Promise<void> {
    const wallet = this.wallet;
    const r = await request(this.api.listAccounts());
    if (wallet !== this.wallet) return;
    if (r.ok) {
      this.list.set(r.value);
      this.status.set('ready');
      void this.lookUp(r.value);
    } else if (this.status() !== 'ready') {
      this.failure.set(r.failure);
      this.status.set('failed');
    }
  }

  /** Remembers the tickers of assets the user has just picked, so rows show them without a lookup. */
  remember(assets: readonly { readonly id: AssetId; readonly ticker: string }[]): void {
    this.tickers.update(
      (known) => new Map([...known, ...assets.map((a) => [a.id, a.ticker] as const)]),
    );
  }

  async create(body: CreateAccountBody): Promise<ApiResult<AccountView, CreateAccountError>> {
    const r = await request(this.api.createAccount(body));
    if (r.ok) this.list.update((l) => [...l, r.value]);
    else await this.heal(r.failure);
    return r;
  }

  async update(
    id: AccountId,
    body: UpdateAccountBody,
  ): Promise<ApiResult<AccountView, UpdateAccountError>> {
    const r = await request(this.api.updateAccount(id, body));
    if (r.ok) await this.reload();
    else await this.heal(r.failure);
    return r;
  }

  /**
   * Shows the move at once. When the server refuses, the list goes back to how it was, unless other moves
   * overlapped (their results are mixed into that snapshot), and it is reloaded to match the server.
   */
  async move(
    id: AccountId,
    folder: FolderId | null,
    index: number,
  ): Promise<ApiResult<AccountView, MoveAccountError>> {
    const before = this.list();
    const account = before.find((a) => a.id === id);
    const turn = ++this.moves;
    this.pending++;
    if (account) this.list.set(placed(before, account, folder, index));
    const r = await request(this.api.moveAccount(id, { folder, index }));
    this.pending--;
    if (!r.ok) {
      if (this.pending === 0 && this.moves === turn) this.list.set(before);
      await this.reload();
    }
    return r;
  }

  async retire(id: AccountId): Promise<ApiResult<AccountView, RetireAccountError>> {
    const r = await request(this.api.retireAccount(id));
    if (r.ok) this.replace(r.value);
    else await this.heal(r.failure);
    return r;
  }

  async reactivate(id: AccountId): Promise<ApiResult<AccountView, ReactivateAccountError>> {
    const r = await request(this.api.reactivateAccount(id));
    if (r.ok) this.replace(r.value);
    else await this.heal(r.failure);
    return r;
  }

  private replace(account: AccountView): void {
    this.list.update((l) => l.map((a) => (a.id === account.id ? account : a)));
  }

  /** After a 404 or 409 the screen is probably out of date, so the list is loaded again. */
  private async heal(failure: ApiFailure<ApiError>): Promise<void> {
    if (failure.kind !== 'api') return;
    if (failure.status !== 404 && failure.status !== 409) return;
    if (
      failure.body.error === 'AccountNameTaken' ||
      failure.body.error === 'SupportedAssetNotFound' ||
      failure.body.error === 'IconNotFound'
    )
      return;
    await this.reload();
  }

  private async lookUp(accounts: readonly AccountView[]): Promise<void> {
    const known = this.tickers();
    const missing = [...new Set(accounts.flatMap((a) => a.supportedAssets))].filter(
      (id) => !known.has(id),
    );
    if (missing.length === 0) return;
    const wallet = this.wallet;
    const found = await Promise.all(missing.map((id) => request(this.assets.getAsset(id))));
    if (wallet !== this.wallet) return;
    this.remember(found.flatMap((r) => (r.ok ? [r.value] : [])));
  }
}
