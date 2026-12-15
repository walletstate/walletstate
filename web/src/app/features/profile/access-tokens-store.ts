import { Injectable, inject, signal } from '@angular/core';

import {
  AccessTokensApi,
  type AccessTokenId,
  type AccessTokenView,
  type ApiError,
  type CreateAccessToken,
  type CreateAccessTokenError,
  type CreatedAccessToken,
  type RevokeAccessTokenError,
} from '../../api/generated';
import type { ApiFailure } from '../../core/http/api-failure';
import { type ApiResult, request } from '../../core/http/api-result';

export type AccessTokensStatus = 'loading' | 'ready' | 'failed';

/** The signed-in user's access tokens (every wallet), newest first: loads them, creates and revokes. One store per section. */
@Injectable()
export class AccessTokensStore {
  private readonly api = inject(AccessTokensApi);

  readonly list = signal<readonly AccessTokenView[]>([]);
  readonly status = signal<AccessTokensStatus>('loading');
  readonly failure = signal<ApiFailure<ApiError> | null>(null);

  async load(): Promise<void> {
    this.status.set('loading');
    this.failure.set(null);
    const r = await request(this.api.listAccessTokens());
    if (r.ok) {
      this.list.set(r.value);
      this.status.set('ready');
    } else {
      this.failure.set(r.failure);
      this.status.set('failed');
    }
  }

  /** Creates a token; the result holds its secret, which nothing here keeps. */
  async create(
    body: CreateAccessToken,
  ): Promise<ApiResult<CreatedAccessToken, CreateAccessTokenError>> {
    const r = await request(this.api.createAccessToken(body));
    if (r.ok) this.list.update((list) => [r.value.token, ...list]);
    return r;
  }

  async revoke(id: AccessTokenId): Promise<ApiResult<void, RevokeAccessTokenError>> {
    const r = await request(this.api.revokeAccessToken(id));
    if (r.ok || (r.failure.kind === 'api' && r.failure.body.error === 'AccessTokenNotFound'))
      this.list.update((list) => list.filter((t) => t.id !== id));
    return r;
  }
}
