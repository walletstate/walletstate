import { Injectable, computed, inject, signal } from '@angular/core';

import {
  type AssetId,
  type CreateInviteError,
  type CreateWalletError,
  type EnterWalletError,
  type GetCurrentWalletError,
  type InviteView,
  type JoinWalletError,
  type UpdateWalletError,
  type UserId,
  type Wallet,
  type WalletId,
  type WalletSummary,
  WalletsApi,
} from '../../api/generated';
import { SessionStore } from '../auth/session';
import { browserZone } from '../entries/entry-time';
import { type ApiResult, request } from '../http/api-result';
import { Zones } from './zones';

const LastWalletKey = 'ws-last-wallet';

/** The user's wallets and the current one; entering a wallet switches the session's wallet. */
@Injectable({ providedIn: 'root' })
export class Wallets {
  private readonly api = inject(WalletsApi);
  private readonly session = inject(SessionStore);
  private readonly zones = inject(Zones);

  private readonly loaded = signal<{
    readonly user: UserId;
    readonly wallets: readonly WalletSummary[];
  } | null>(null);

  /** The signed-in user's wallets; null until loaded and again once another user (or nobody) is signed in. */
  readonly list = computed(() => {
    const loaded = this.loaded();
    return loaded && loaded.user === this.session.user()?.id ? loaded.wallets : null;
  });
  readonly current = computed(() => {
    const id = this.session.session()?.walletId;
    return this.list()?.find((w) => w.id === id) ?? null;
  });

  private readonly known = signal<{
    readonly wallet: WalletId;
    readonly zone: string;
    readonly asset: AssetId | null;
  } | null>(null);

  private readonly currentKnown = computed(() => {
    const known = this.known();
    return known && known.wallet === this.session.session()?.walletId ? known : null;
  });

  /** The current wallet's reporting currency (an asset id) or null; null too until `loadCurrent` or an enter has told. */
  readonly displayAsset = computed(() => this.currentKnown()?.asset ?? null);

  /**
   * The current wallet's zone, in which every date and time of its data is shown and taken. The wallet guard makes
   * sure it is known before a wallet screen shows; the browser's zone stands in on pages without a wallet.
   */
  readonly zone = computed(() => this.currentKnown()?.zone ?? browserZone());

  async load(): Promise<readonly WalletSummary[]> {
    const r = await request(this.api.listWallets());
    const list = r.ok ? r.value : [];
    const user = this.session.user()?.id;
    this.loaded.set(user ? { user, wallets: list } : null);
    return list;
  }

  /** Makes sure the session is in one of the user's wallets: the current, the last used or the first. */
  async ensureCurrent(): Promise<'ok' | 'none'> {
    const list = this.list() ?? (await this.load());
    if (this.current()) {
      if (!this.currentKnown()) await this.loadCurrent();
      return 'ok';
    }
    const last = readLast(this.session.user()?.id);
    const pick = list.find((w) => w.id === last) ?? list[0];
    if (!pick) return 'none';
    const r = await this.enter(pick.id);
    return r.ok ? 'ok' : 'none';
  }

  async enter(id: WalletId): Promise<ApiResult<Wallet, EnterWalletError>> {
    const r = await request(this.api.enterWallet(id));
    if (r.ok) this.entered(r.value);
    return r;
  }

  /** Reads the current wallet again, e.g. for its reporting currency. */
  async loadCurrent(): Promise<ApiResult<Wallet, GetCurrentWalletError>> {
    const r = await request(this.api.getCurrentWallet());
    if (r.ok) this.know(r.value);
    return r;
  }

  /** Replaces the name, zone and reporting currency (null clears it) of the current wallet. */
  async update(
    name: string,
    zone: string,
    displayAsset: AssetId | null,
  ): Promise<ApiResult<Wallet, UpdateWalletError>> {
    const r = await request(this.api.updateWallet({ name, zone, displayAsset }));
    if (r.ok) {
      this.know(r.value);
      const saved = r.value;
      this.loaded.update((l) =>
        l
          ? {
              ...l,
              wallets: l.wallets.map((w) => (w.id === saved.id ? { ...w, name: saved.name } : w)),
            }
          : l,
      );
    }
    return r;
  }

  /** Creates a wallet in the browser's zone (mapped to a supported one) and enters it. */
  async create(name: string): Promise<ApiResult<Wallet, CreateWalletError>> {
    const zone = await this.zones.forBrowser();
    const r = await request(this.api.createWallet({ name, zone }));
    if (r.ok) {
      await this.load();
      this.entered(r.value);
    }
    return r;
  }

  /** Creates an invite to the current wallet; its code is shown once. */
  invite(): Promise<ApiResult<InviteView, CreateInviteError>> {
    return request(this.api.createInvite());
  }

  /** Joins the wallet an invite code belongs to, reads the list again and enters the wallet. */
  async join(code: string): Promise<ApiResult<Wallet, JoinWalletError>> {
    const r = await request(this.api.joinWallet({ code }));
    if (r.ok) {
      const joined = r.value;
      // A failed reload must not lose the wallet just joined: the list gets it as a Member.
      if (!(await this.reload())) this.add({ id: joined.id, name: joined.name, role: 'Member' });
      this.entered(joined);
    }
    return r;
  }

  /** Reads the list and the current wallet again; false when a read failed (the old list and values stay). */
  async refresh(): Promise<boolean> {
    const listed = await this.reload();
    if (!this.current()) return listed;
    const r = await this.loadCurrent();
    return listed && r.ok;
  }

  /** Reads the list again; unlike `load`, a failure keeps the list the user has. Returns whether it was read. */
  private async reload(): Promise<boolean> {
    const r = await request(this.api.listWallets());
    const user = this.session.user()?.id;
    if (r.ok && user) this.loaded.set({ user, wallets: r.value });
    return r.ok && !!user;
  }

  private add(summary: WalletSummary): void {
    const user = this.session.user()?.id;
    if (!user) return;
    const have = this.list() ?? [];
    if (have.some((w) => w.id === summary.id)) return;
    this.loaded.set({ user, wallets: [...have, summary] });
  }

  private entered(wallet: Wallet): void {
    this.session.enteredWallet(wallet.id);
    writeLast(this.session.user()?.id, wallet.id);
    this.know(wallet);
  }

  private know(wallet: Wallet): void {
    this.known.set({ wallet: wallet.id, zone: wallet.zone, asset: wallet.displayAsset ?? null });
  }
}

/** Initials for a chip or avatar: first letters of two words, else the first `letters` letters. */
export function initials(name: string, letters: 1 | 2 = 2): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0] ?? '';
  const second = words[1];
  const text = second ? first.charAt(0) + second.charAt(0) : first.slice(0, letters);
  return text.toLocaleUpperCase('uk-UA');
}

function readLast(user: string | undefined): string | null {
  try {
    return user ? localStorage.getItem(`${LastWalletKey}:${user}`) : null;
  } catch {
    return null;
  }
}

function writeLast(user: string | undefined, wallet: string): void {
  try {
    if (user) localStorage.setItem(`${LastWalletKey}:${user}`, wallet);
  } catch {
    // Storage may be unavailable; the first wallet is entered next time.
  }
}
