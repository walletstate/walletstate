// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import type { ApiCall } from './client';
import type { CreateAccessTokenError, ListAccessTokensError, RevokeAccessTokenError } from './errors';
import type { AccessTokenId, AccessTokenView, CreateAccessToken, CreatedAccessToken } from './model';

@Injectable({ providedIn: 'root' })
export class AccessTokensApi {
  private readonly http = inject(HttpClient);

  createAccessToken(body: CreateAccessToken): ApiCall<CreatedAccessToken, CreateAccessTokenError> {
    return this.http.request<CreatedAccessToken>('POST', `/api/access-tokens`, { body });
  }

  listAccessTokens(): ApiCall<readonly AccessTokenView[], ListAccessTokensError> {
    return this.http.request<readonly AccessTokenView[]>('GET', `/api/access-tokens`);
  }

  revokeAccessToken(tokenId: AccessTokenId): ApiCall<void, RevokeAccessTokenError> {
    return this.http.request<void>('DELETE', `/api/access-tokens/${encodeURIComponent(tokenId)}`);
  }
}
