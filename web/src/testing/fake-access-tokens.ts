import { HttpErrorResponse, type HttpEvent, HttpResponse } from '@angular/common/http';
import { type Observable, of, throwError } from 'rxjs';

import type { AccessTarget, AccessTokenId, AccessTokenView, WalletId } from '../app/api/generated';
import type { FakeState } from './fake-api';

const fail = (status: number, error: string, details: object = {}) =>
  throwError(() => new HttpErrorResponse({ status, error: { error, message: error, details } }));

/** The target of a token of a wallet, as the list shows it. */
export function walletTarget(walletId: string, walletName: string): AccessTokenView['target'] {
  return { kind: 'Wallet', walletId: walletId as WalletId, walletName };
}

/** An access token as the list shows it; a test overrides what it needs. */
export function accessToken(
  id: string,
  name: string,
  over: Partial<AccessTokenView> = {},
): AccessTokenView {
  return {
    id: id as AccessTokenId,
    name,
    target: walletTarget('10', 'Домашній'),
    scope: 'Read',
    hint: 'ipfE',
    createdAt: '2026-12-01T09:00:00Z',
    expiresAt: null,
    lastUsedAt: null,
    expired: false,
    ...over,
  };
}

/** The access-token endpoints; undefined for any other request. Secrets are `wsat_` plus the new token's number. */
export function accessTokensApi(
  state: FakeState,
  key: string,
  body: Record<string, unknown> | null,
): Observable<HttpEvent<unknown>> | undefined {
  const ok = <T>(value: T, status = 200) => of(new HttpResponse({ status, body: value }));
  const revoke = /^DELETE \/api\/access-tokens\/([^/]+)$/.exec(key);
  if (key !== 'GET /api/access-tokens' && key !== 'POST /api/access-tokens' && !revoke)
    return undefined;
  const tokens = state.accessTokens ?? [];
  if (key === 'GET /api/access-tokens') return ok([...tokens]);
  if (revoke) {
    if (!tokens.some((t) => t.id === revoke[1]))
      return fail(404, 'AccessTokenNotFound', { id: revoke[1] });
    state.accessTokens = tokens.filter((t) => t.id !== revoke[1]);
    return ok(null, 204);
  }
  const name = String(body?.['name'] ?? '').trim();
  if (!name)
    return fail(400, 'ValidationFailed', {
      fields: [{ field: 'name', rule: { kind: 'required' } }],
    });
  if (state.accessTokenInvalidField)
    return fail(400, 'ValidationFailed', {
      fields: [{ field: state.accessTokenInvalidField, rule: { kind: 'required' } }],
    });
  const requested = body?.['target'] as AccessTarget;
  let target: AccessTokenView['target'] = { kind: 'Admin' };
  if (requested.kind === 'Admin') {
    if (state.session?.user.role !== 'Admin') return fail(403, 'AccessTokenAdminRequired');
  } else {
    const wallet = state.wallets.find((w) => w.id === requested.walletId);
    if (!wallet) return fail(404, 'AccessTokenWalletNotFound', { id: requested.walletId });
    target = walletTarget(wallet.id, wallet.name);
  }
  if (tokens.length >= (state.accessTokenLimit ?? 20))
    return fail(409, 'AccessTokenLimitReached', { limit: state.accessTokenLimit ?? 20 });
  const days = body?.['expiresInDays'] as number | null | undefined;
  const number = (state.accessSecrets ?? []).length + 1;
  (state.accessTokenBodies ??= []).push(body);
  const secret = `wsat_secret${number}`;
  const token = accessToken(`t${number}`, name, {
    target,
    scope: body?.['scope'] === 'ReadWrite' ? 'ReadWrite' : 'Read',
    hint: secret.slice(-4),
    createdAt: new Date().toISOString(),
    expiresAt: days ? new Date(Date.now() + days * 86_400_000).toISOString() : null,
  });
  state.accessTokens = [token, ...tokens];
  state.accessSecrets = [...(state.accessSecrets ?? []), secret];
  return ok({ token, secret }, 201);
}
