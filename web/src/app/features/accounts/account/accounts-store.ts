import { Injectable, computed, inject, signal } from '@angular/core';

import {
  type AccountId,
  AccountsApi,
  type AccountView,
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
import { type ApiResult, request } from '../../../core/http/api-result';
import { placed, treeOf } from './account-order';
import { WalletList } from '../../../core/wallet/wallet-data';

const roleOrder = ['Conversion', 'Opening', 'Unsorted'] as const;

/** Codes after which nothing changed on the server, so there is no reason to load the list again. */
const unchanged: readonly string[] = ['AccountNameTaken', 'SupportedAssetNotFound', 'IconNotFound'];

/** The accounts of the current wallet (all trees, retired and system ones included): loads them, applies changes and heals a stale list. */
@Injectable()
export class AccountsStore extends WalletList<AccountView> {
  private readonly api = inject(AccountsApi);
  private readonly assets = inject(AssetsApi);
  private entering: Promise<void> = Promise.resolve();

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

  protected fetch() {
    return request(this.api.listAccounts());
  }

  /** Loads the first time and when another wallet is entered. */
  override enter(wallet: WalletId | null): void {
    if (wallet === this.wallet) return;
    this.wallet = wallet;
    this.list.set([]);
    this.tickers.set(new Map());
    this.entering = this.load();
  }

  /** The list is current for `wallet` once this returns: one request, whether or not the wallet changed. */
  async current(wallet: WalletId | null): Promise<void> {
    if (wallet === this.wallet) return this.reload();
    this.enter(wallet);
    await this.entering;
  }

  protected override hold(accounts: readonly AccountView[]): void {
    super.hold(accounts);
    void this.lookUp(accounts);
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
    else await this.heal(r.failure, unchanged);
    return r;
  }

  async update(
    id: AccountId,
    body: UpdateAccountBody,
  ): Promise<ApiResult<AccountView, UpdateAccountError>> {
    const r = await request(this.api.updateAccount(id, body));
    if (r.ok) await this.reload();
    else await this.heal(r.failure, unchanged);
    return r;
  }

  async move(
    id: AccountId,
    folder: FolderId | null,
    index: number,
  ): Promise<ApiResult<AccountView, MoveAccountError>> {
    const before = this.list();
    const account = before.find((a) => a.id === id);
    return this.moved(account ? placed(before, account, folder, index) : before, () =>
      request(this.api.moveAccount(id, { folder, index })),
    );
  }

  async retire(id: AccountId): Promise<ApiResult<AccountView, RetireAccountError>> {
    const r = await request(this.api.retireAccount(id));
    if (r.ok) this.replace(r.value);
    else await this.heal(r.failure, unchanged);
    return r;
  }

  async reactivate(id: AccountId): Promise<ApiResult<AccountView, ReactivateAccountError>> {
    const r = await request(this.api.reactivateAccount(id));
    if (r.ok) this.replace(r.value);
    else await this.heal(r.failure, unchanged);
    return r;
  }

  private replace(account: AccountView): void {
    this.list.update((l) => l.map((a) => (a.id === account.id ? account : a)));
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
