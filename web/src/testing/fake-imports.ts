import {
  HttpErrorResponse,
  type HttpEvent,
  HttpResponse,
  type HttpRequest,
} from '@angular/common/http';
import { type Observable, of, throwError } from 'rxjs';

import type {
  Bindings,
  LookupBody,
  LookupId,
  LookupUpdateBody,
  LookupView,
  MapperBody,
  MapperId,
  MapperPreview,
  MapperView,
  PreviewBody,
  TargetId,
} from '../app/api/generated';
import type { FakeState } from './fake-api';

let nextLookup = 21000;
let nextMapper = 22000;

/** A lookup for the fake wallet. */
export function lookup(
  name: string,
  target: LookupView['target'] = 'Account',
  more: Partial<LookupView> = {},
): LookupView {
  return {
    id: String(nextLookup++) as LookupId,
    name,
    target,
    entries: [],
    default: null,
    ...more,
  };
}

const noBindings: Bindings = {
  account: { fixed: null },
  amount: '',
  datetime: '',
  fees: [],
  tags: [],
};

/** A mapper for the fake wallet. */
export function mapper(name: string, more: Partial<MapperView> = {}): MapperView {
  return {
    id: String(nextMapper++) as MapperId,
    name,
    format: 'Json',
    extract: { itemsPath: '', fields: [] },
    bindings: noBindings,
    ...more,
  };
}

/** What a preview request is answered with: the preview, or the unreadable-sample reason. */
export type PreviewReply = MapperPreview | { readonly unreadable: string };

const fail = (status: number, error: string, details: object = {}) =>
  throwError(() => new HttpErrorResponse({ status, error: { error, message: error, details } }));

const taken = (list: readonly { id: string; name: string }[], name: string, except?: string) =>
  list.some((x) => x.id !== except && x.name.trim().toLowerCase() === name.trim().toLowerCase());

const required = (field: string) =>
  fail(400, 'ValidationFailed', { fields: [{ field, rule: { kind: 'required' } }] });

/** The lookups a mapper's bindings use. */
const lookupsOf = (b: Bindings): string[] =>
  [b.account.lookup, b.asset?.lookup, b.counterpart?.lookup].filter((l): l is LookupId => !!l);

/** The lookup, mapper and preview endpoints with the rules the screens show: unique names, `LookupInUse`, ordered ranges. */
export function importsApi(
  state: FakeState,
  req: HttpRequest<unknown>,
  key: string,
): Observable<HttpEvent<unknown>> | undefined {
  const ok = <T>(value: T, status = 200) => of(new HttpResponse({ status, body: value }));
  const match = /^(GET|POST|PUT|DELETE) \/api\/imports\/(lookups|mappers)(?:\/([^/]+))?$/.exec(key);
  if (!match) return undefined;
  const [, method, kind, id] = match;
  state.lookups ??= [];
  state.mappers ??= [];

  if (kind === 'mappers' && id === 'preview' && method === 'POST') {
    const body = req.body as PreviewBody;
    (state.previews ??= []).push(body);
    const reply = state.previewReply?.(body) ?? { total: 0, rows: [] };
    if ('unreadable' in reply)
      return fail(400, 'MapperSampleUnreadable', { reason: reply.unreadable });
    return ok(reply);
  }

  if (kind === 'lookups') {
    const list = state.lookups;
    const found = list.find((l) => l.id === id);
    if (id && !found) return fail(404, 'LookupNotFound', { lookup: id });
    if (method === 'GET')
      return ok(found ?? [...list].sort((a, b) => a.name.localeCompare(b.name)));
    if (method === 'DELETE' && found) {
      const users = state.mappers.filter((m) => lookupsOf(m.bindings).includes(found.id));
      if (users.length)
        return fail(409, 'LookupInUse', { lookup: id, mappers: users.map((m) => m.id) });
      state.lookups = list.filter((l) => l !== found);
      return ok(null, 204);
    }
    const body = req.body as LookupBody | LookupUpdateBody;
    if (state.importsFailure)
      return fail(400, state.importsFailure.error, state.importsFailure.details);
    const name = body.name.trim();
    if (!name) return required('name');
    if (taken(list, name, found?.id)) return fail(409, 'LookupNameTaken', { name });
    const bad = body.entries.findIndex(
      (e) => e.match.kind === 'Range' && Number(e.match.from) > Number(e.match.to),
    );
    if (bad >= 0)
      return fail(400, 'ValidationFailed', {
        fields: [{ field: `entries[${bad}].match`, rule: { kind: 'notBefore', field: 'from' } }],
      });
    const rest = {
      name,
      entries: body.entries.map((e) => ({ match: e.match, target: e.target })),
      default: (body.default ?? null) as TargetId | null,
    };
    if (!found) {
      const created: LookupView = {
        id: String(nextLookup++) as LookupId,
        target: (body as LookupBody).target as LookupView['target'],
        ...rest,
      };
      list.push(created);
      return ok(created, 201);
    }
    const updated = { ...found, ...rest };
    state.lookups = list.map((l) => (l === found ? updated : l));
    return ok(updated);
  }

  const list = state.mappers;
  const found = list.find((m) => m.id === id);
  if (id && !found) return fail(404, 'MapperNotFound', { mapper: id });
  if (method === 'GET') return ok(found ?? [...list].sort((a, b) => a.name.localeCompare(b.name)));
  const users = (state.sources ?? []).filter((s) => s.mapper === found?.id);
  if (method === 'DELETE' && found) {
    if (users.length)
      return fail(409, 'MapperInUse', { mapper: found.id, sources: users.map((s) => s.id) });
    state.mappers = list.filter((m) => m !== found);
    return ok(null, 204);
  }
  const body = req.body as MapperBody;
  if (state.importsFailure)
    return fail(400, state.importsFailure.error, state.importsFailure.details);
  const name = body.name.trim();
  if (!name) return required('name');
  if (taken(list, name, found?.id)) return fail(409, 'MapperNameTaken', { name });
  if (found) {
    const kept = new Set(
      body.extract.fields.filter((x) => x.type !== 'DateTime').map((x) => x.name),
    );
    for (const s of users) {
      const key =
        s.dedup.kind === 'Field'
          ? [s.dedup.field]
          : s.dedup.kind === 'Fields'
            ? s.dedup.fields
            : [];
      const lost = key.find((k) => !kept.has(k));
      if (lost)
        return fail(409, 'MapperFieldInUse', {
          field: lost,
          sources: users.filter((u) => u.dedup.kind !== 'RowHash').map((u) => u.id),
        });
    }
  }
  const view = {
    name,
    format: body.format as MapperView['format'],
    extract: body.extract,
    bindings: body.bindings,
  } as Omit<MapperView, 'id'>;
  if (!found) {
    const created: MapperView = { id: String(nextMapper++) as MapperId, ...view };
    list.push(created);
    return ok(created, 201);
  }
  const updated = { ...found, ...view };
  state.mappers = list.map((m) => (m === found ? updated : m));
  return ok(updated);
}
