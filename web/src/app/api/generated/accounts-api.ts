// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import type { ApiCall } from './client';
import type { CreateAccountError, ListAccountsError, MoveAccountError, ReactivateAccountError, RetireAccountError, UpdateAccountError } from './errors';
import type { AccountId, AccountView, CreateAccountBody, MoveAccountBody, UpdateAccountBody } from './model';

@Injectable({ providedIn: 'root' })
export class AccountsApi {
  private readonly http = inject(HttpClient);

  createAccount(body: CreateAccountBody): ApiCall<AccountView, CreateAccountError> {
    return this.http.request<AccountView>('POST', `/api/accounts`, { body });
  }

  listAccounts(): ApiCall<readonly AccountView[], ListAccountsError> {
    return this.http.request<readonly AccountView[]>('GET', `/api/accounts`);
  }

  moveAccount(accountId: AccountId, body: MoveAccountBody): ApiCall<AccountView, MoveAccountError> {
    return this.http.request<AccountView>('POST', `/api/accounts/${encodeURIComponent(accountId)}/move`, { body });
  }

  reactivateAccount(accountId: AccountId): ApiCall<AccountView, ReactivateAccountError> {
    return this.http.request<AccountView>('POST', `/api/accounts/${encodeURIComponent(accountId)}/reactivate`);
  }

  retireAccount(accountId: AccountId): ApiCall<AccountView, RetireAccountError> {
    return this.http.request<AccountView>('POST', `/api/accounts/${encodeURIComponent(accountId)}/retire`);
  }

  updateAccount(accountId: AccountId, body: UpdateAccountBody): ApiCall<AccountView, UpdateAccountError> {
    return this.http.request<AccountView>('PUT', `/api/accounts/${encodeURIComponent(accountId)}`, { body });
  }
}
