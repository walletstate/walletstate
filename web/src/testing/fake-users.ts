import { HttpErrorResponse, type HttpEvent, HttpResponse } from '@angular/common/http';
import { type Observable, of, throwError } from 'rxjs';

import type { User } from '../app/api/generated';
import type { FakeState } from './fake-api';

const fail = (status: number, error: string, details: object = {}) =>
  throwError(() => new HttpErrorResponse({ status, error: { error, message: error, details } }));

/** The profile, own password and administrator user endpoints; undefined for any other request.
 * "taken" is the one taken username and "right password" the only correct current password. */
export function usersApi(
  state: FakeState,
  key: string,
  body: Record<string, string> | null,
): Observable<HttpEvent<unknown>> | undefined {
  const ok = <T>(value: T, status = 200) => of(new HttpResponse({ status, body: value }));
  const session = state.session;
  const role = /^PUT \/api\/admin\/users\/([^/]+)\/role$/.exec(key);
  const password = /^POST \/api\/admin\/users\/([^/]+)\/password$/.exec(key);

  if (key === 'PUT /api/users/me' && session) {
    if (body?.['username'] === 'taken') return fail(409, 'UsernameTaken', { username: 'taken' });
    const user: User = {
      ...session.user,
      username: body?.['username'] ?? session.user.username,
      displayName: body?.['displayName'] ?? session.user.displayName,
    };
    state.session = { ...session, user };
    state.users = (state.users ?? []).map((u) => (u.id === user.id ? user : u));
    return ok(user);
  }
  if (key === 'POST /api/users/me/password') {
    if (body?.['currentPassword'] !== 'right password') return fail(403, 'InvalidCredentials');
    state.passwordChanges = [...(state.passwordChanges ?? []), body['newPassword'] ?? ''];
    return ok(null, 204);
  }
  if (!key.includes('/api/admin/users') || !session) return undefined;
  if (session.user.role !== 'Admin') return fail(403, 'AdminRequired');
  const users = state.users ?? [];
  if (key === 'GET /api/admin/users') return ok([...users]);
  const id = role?.[1] ?? password?.[1] ?? '';
  const target = users.find((u) => u.id === id);
  if (!target) return fail(404, 'UserNotFound', { id });
  if (role) {
    const next = body?.['role'] === 'Admin' ? ('Admin' as const) : ('User' as const);
    if (
      target.role === 'Admin' &&
      next === 'User' &&
      users.filter((u) => u.role === 'Admin').length === 1
    )
      return fail(409, 'LastAdmin');
    const changed: User = { ...target, role: next };
    state.users = users.map((u) => (u.id === target.id ? changed : u));
    if (session.user.id === target.id) state.session = { ...session, user: changed };
    return ok(changed);
  }
  if (target.id === session.user.id) return fail(409, 'OwnPasswordReset');
  state.passwordsSet = [
    ...(state.passwordsSet ?? []),
    `${target.username}:${body?.['newPassword'] ?? ''}`,
  ];
  return ok(null, 204);
}
