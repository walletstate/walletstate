import { HttpErrorResponse, type HttpEvent, HttpResponse } from '@angular/common/http';
import { type Observable, of, throwError } from 'rxjs';

import type { Card, CardBody, DashboardId, DashboardView } from '../app/api/generated';
import type { FakeState } from './fake-api';

let nextDashboard = 7000;

/** A dashboard for the fake server: at the end of the list unless `idx` says otherwise. */
export function dashboard(
  name: string,
  cards: DashboardView['cards'] = [],
  more: Partial<DashboardView> = {},
): DashboardView {
  return {
    id: String(nextDashboard++) as DashboardId,
    name,
    idx: 0,
    version: 1,
    cards,
    ...more,
  };
}

const fail = (status: number, error: string, details: object = {}) =>
  throwError(() => new HttpErrorResponse({ status, error: { error, message: error, details } }));

const numbered = (list: readonly DashboardView[]): DashboardView[] =>
  list.map((d, idx) => ({ ...d, idx }));

/** The dashboard endpoints over `state.dashboards`; undefined for any other request. */
export function dashboardsApi(
  state: FakeState,
  key: string,
  body: unknown,
): Observable<HttpEvent<unknown>> | undefined {
  const ok = <T>(value: T, status = 200) => of(new HttpResponse({ status, body: value }));
  const one = /^(PUT|DELETE|POST) \/api\/dashboards\/([^/]+)(\/move)?$/.exec(key);
  const list = state.dashboards ?? (state.dashboards = []);
  const data = (body ?? {}) as {
    name?: string;
    version?: number;
    index?: number;
    cards?: CardBody[];
  };

  if (key === 'GET /api/dashboards') return ok(list.map((d) => ({ ...d })));
  if (key === 'POST /api/dashboards') {
    if (list.length >= (state.dashboardLimit ?? 20))
      return fail(409, 'DashboardLimitReached', { limit: state.dashboardLimit ?? 20 });
    if (!data.name?.trim())
      return fail(400, 'ValidationFailed', {
        fields: [{ field: 'name', rule: { kind: 'required' } }],
      });
    const created = {
      ...dashboard(data.name.trim(), (data.cards ?? []) as unknown as readonly Card[]),
      idx: list.length,
    };
    list.push(created);
    return ok(created, 201);
  }
  if (!one) return undefined;
  const [, method, id, move] = one;
  const at = list.findIndex((d) => d.id === id);
  const found = list[at];
  if (!found) return fail(404, 'DashboardNotFound', { id });
  if (method === 'DELETE') {
    list.splice(at, 1);
    state.dashboards = numbered(list);
    return ok(null, 204);
  }
  if (method === 'POST' && move) {
    if ((data.index ?? 0) < 0)
      return fail(400, 'ValidationFailed', {
        fields: [{ field: 'index', rule: { kind: 'min', min: 0 } }],
      });
    const rest = list.filter((d) => d.id !== id);
    rest.splice(Math.min(data.index ?? 0, rest.length), 0, found);
    state.dashboards = numbered(rest);
    return ok(state.dashboards.map((d) => ({ ...d })));
  }
  if (method === 'PUT') {
    if (data.version !== found.version)
      return fail(409, 'DashboardVersionConflict', { id, current: found.version });
    if (!data.name?.trim())
      return fail(400, 'ValidationFailed', {
        fields: [{ field: 'name', rule: { kind: 'required' } }],
      });
    const updated: DashboardView = {
      ...found,
      name: data.name.trim(),
      version: found.version + 1,
      cards: (data.cards ?? []) as DashboardView['cards'],
    };
    list[at] = updated;
    return ok(updated);
  }
  return undefined;
}
