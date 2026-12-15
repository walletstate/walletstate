// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import type { ApiCall } from './client';
import type { CreateInviteError, CreateWalletError, EnterWalletError, GetCurrentWalletError, JoinWalletError, ListWalletsError, UpdateWalletError } from './errors';
import type { CreateWallet, InviteView, JoinWallet, UpdateWallet, Wallet, WalletId, WalletSummary } from './model';

@Injectable({ providedIn: 'root' })
export class WalletsApi {
  private readonly http = inject(HttpClient);

  createInvite(): ApiCall<InviteView, CreateInviteError> {
    return this.http.request<InviteView>('POST', `/api/wallets/current/invites`);
  }

  createWallet(body: CreateWallet): ApiCall<Wallet, CreateWalletError> {
    return this.http.request<Wallet>('POST', `/api/wallets`, { body });
  }

  enterWallet(walletId: WalletId): ApiCall<Wallet, EnterWalletError> {
    return this.http.request<Wallet>('POST', `/api/wallets/${encodeURIComponent(walletId)}/enter`);
  }

  getCurrentWallet(): ApiCall<Wallet, GetCurrentWalletError> {
    return this.http.request<Wallet>('GET', `/api/wallets/current`);
  }

  joinWallet(body: JoinWallet): ApiCall<Wallet, JoinWalletError> {
    return this.http.request<Wallet>('POST', `/api/wallets/join`, { body });
  }

  listWallets(): ApiCall<readonly WalletSummary[], ListWalletsError> {
    return this.http.request<readonly WalletSummary[]>('GET', `/api/wallets`);
  }

  updateWallet(body: UpdateWallet): ApiCall<Wallet, UpdateWalletError> {
    return this.http.request<Wallet>('PUT', `/api/wallets/current`, { body });
  }
}
