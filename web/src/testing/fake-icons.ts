import {
  HttpErrorResponse,
  type HttpEvent,
  HttpResponse,
  type HttpRequest,
} from '@angular/common/http';
import { type Observable, of, throwError } from 'rxjs';

import type { IconPurpose, IconView } from '../app/api/generated';
import type { FakeState } from './fake-api';

const fail = (status: number, error: string, details: object = {}) =>
  throwError(() => new HttpErrorResponse({ status, error: { error, message: error, details } }));

const types = ['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/svg+xml'];

/** A stand-in for the SHA-256 the server computes: 64 hex characters that depend on the content only. */
export function fakeIconId(content: string): string {
  let h = 5381;
  let out = '';
  for (let round = 0; round < 8; round++) {
    for (let i = 0; i < content.length; i++) h = (Math.imul(h, 33) ^ content.charCodeAt(i)) >>> 0;
    h = Math.imul(h ^ round, 2654435761) >>> 0;
    out += h.toString(16).padStart(8, '0');
  }
  return out;
}

let nextIcon = 1;

/** An icon for the fake wallet: a wallet icon unless `scope` says otherwise. */
export function icon(keywords: string[], more: Partial<IconView> = {}): IconView {
  return {
    id: String(nextIcon++).padStart(64, '0'),
    scope: 'Wallet',
    contentType: 'image/png',
    purposes: [],
    keywords,
    createdAt: '2026-11-27T10:00:00Z',
    ...more,
  };
}

/** The icon endpoints with the server's rules: the five types, 100 KB, one icon per picture, 500 own and 1000 global icons. */
export function iconsApi(
  state: FakeState,
  _req: HttpRequest<unknown>,
  key: string,
  body: Record<string, unknown> | null,
): Observable<HttpEvent<unknown>> | undefined {
  const ok = <T>(value: T, status = 200) => of(new HttpResponse({ status, body: value }));
  const match = /^(GET|POST|PUT) \/api\/(admin\/)?icons(?:\/([^/]+))?$/.exec(key);
  if (!match) return undefined;
  const admin = !!match[2];
  const id = match[3];
  if (admin && state.session?.user.role !== 'Admin') return fail(403, 'AdminRequired');
  const icons = (state.icons ??= []);

  if (key.startsWith('GET') && !id)
    return ok(admin ? icons.filter((i) => i.scope === 'Global') : [...icons]);
  if (key.startsWith('GET')) return ok(null);

  const purposes = (body?.['purposes'] as IconPurpose[] | undefined) ?? [];
  const keywords = (body?.['keywords'] as string[] | undefined) ?? [];
  const invalidKeywords =
    keywords.length > 20 ||
    keywords.some((k) => k.trim().length === 0 || k.length > 32) ||
    new Set(keywords.map((k) => k.toLowerCase())).size !== keywords.length;
  const keywordViolation = invalidKeywords
    ? [{ field: 'keywords[0]', rule: { kind: 'maxLength', maxLength: 32 } }]
    : [];

  if (key.startsWith('PUT')) {
    const found = icons.find((i) => i.id === id && i.scope === (admin ? 'Global' : 'Wallet'));
    if (!found) return fail(404, 'IconNotFound', { id });
    if (keywordViolation.length) return fail(400, 'ValidationFailed', { fields: keywordViolation });
    const changed = { ...found, purposes, keywords };
    state.icons = icons.map((i) => (i === found ? changed : i));
    return ok(changed);
  }

  const contentType = String(body?.['contentType'] ?? '');
  const content = String(body?.['content'] ?? '');
  const violations = [
    ...(types.includes(contentType)
      ? []
      : [{ field: 'contentType', rule: { kind: 'oneOf', values: types } }]),
    ...(content.length === 0
      ? [{ field: 'content', rule: { kind: 'required' } }]
      : content.length * 0.75 > 102_400
        ? [{ field: 'content', rule: { kind: 'maxLength', maxLength: 102_400 } }]
        : []),
    ...keywordViolation,
  ];
  if (violations.length) return fail(400, 'ValidationFailed', { fields: violations });
  const hash = fakeIconId(content);
  const existing = icons.find((i) => i.id === hash && (admin ? i.scope === 'Global' : true));
  if (existing) return ok(existing);
  const own = icons.filter((i) => i.scope === (admin ? 'Global' : 'Wallet')).length;
  const max = admin ? 1000 : (state.iconLimit ?? 500);
  if (own >= max) return fail(409, 'IconLimitReached', { limit: max });
  const created: IconView = {
    id: hash,
    scope: admin ? 'Global' : 'Wallet',
    contentType,
    purposes,
    keywords,
    createdAt: '2026-11-27T10:00:00Z',
  };
  state.icons = [...icons, created];
  return ok(created, 201);
}

/** `IconNotFound` when the reference is not an icon the wallet can see; otherwise null. */
export function unknownIcon(state: FakeState, icon: string | null | undefined) {
  return icon && !(state.icons ?? []).some((i) => i.id === icon)
    ? fail(404, 'IconNotFound', { id: icon })
    : null;
}
