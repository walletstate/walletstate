import {
  HttpErrorResponse,
  type HttpEvent,
  HttpResponse,
  type HttpRequest,
} from '@angular/common/http';
import { type Observable, of, throwError } from 'rxjs';

import type {
  DeliveryId,
  DeliveryView,
  EntryId,
  ItemId,
  ItemStatus,
  ItemView,
  MapperId,
  NewSourceBody,
  SourceBody,
  SourceId,
  SourceView,
  UserId,
} from '../app/api/generated';
import type { FakeState } from './fake-api';

let nextSource = 31000;
let nextItem = 32000;
let nextDelivery = 33000;
let nextEntry = 34000;

/** A webhook source for the fake wallet. */
export function source(name: string, mapper: MapperId, more: Partial<SourceView> = {}): SourceView {
  const n = nextSource++;
  return {
    id: String(n) as SourceId,
    kind: 'Webhook',
    name,
    mapper,
    dedup: { kind: 'RowHash' },
    commitMode: 'Review',
    isActive: true,
    updatedBy: '1' as UserId,
    updatedAt: '2026-12-11T10:00:00Z',
    pending: 0,
    counts: [],
    lastDeliveryAt: null,
    webhook: { secret: `secret${String(n).padStart(37, 'x')}` },
    ...more,
  };
}

/** An item of the fake wallet: drafted to one account and a counterpart unless `more` says otherwise. */
export function item(
  status: ItemStatus,
  more: Partial<ItemView> & { delivery?: DeliveryId } = {},
): ItemView {
  const n = nextItem++;
  return {
    id: String(n) as ItemId,
    delivery: '33000' as DeliveryId,
    index: 0,
    receivedAt: '2026-12-11T12:00:00Z',
    dedupKey: `Zx${n}`,
    status,
    fields: [],
    problems: [],
    outcome: { kind: 'Skipped', reason: { kind: 'ZeroAmount' } },
    entry: null,
    ...more,
  };
}

/** A delivery of the fake wallet. */
export function delivery(more: Partial<DeliveryView> = {}): DeliveryView {
  return {
    id: String(nextDelivery++) as DeliveryId,
    receivedAt: '2026-12-11T12:00:00Z',
    counts: [],
    ...more,
  };
}

const fail = (status: number, error: string, details: object = {}) =>
  throwError(() => new HttpErrorResponse({ status, error: { error, message: error, details } }));

const required = (field: string) =>
  fail(400, 'ValidationFailed', { fields: [{ field, rule: { kind: 'required' } }] });

const typeSource = (s: SourceView, p: Partial<SourceView>): SourceView => ({ ...s, ...p });

const withPending = (state: FakeState, s: SourceView): SourceView => {
  const items = state.sourceItems?.[s.id] ?? [];
  const counts = [...new Set(items.map((i) => i.status))].map((status) => ({
    status,
    count: items.filter((i) => i.status === status).length,
  }));
  return { ...s, pending: items.filter((i) => i.status === 'Pending').length, counts };
};

/** The webhook source endpoints: sources, their items and deliveries, commit, discard, re-map and the raw payloads. */
export function sourcesApi(
  state: FakeState,
  req: HttpRequest<unknown>,
  key: string,
): Observable<HttpEvent<unknown>> | undefined {
  const ok = <T>(value: T, status = 200) => of(new HttpResponse({ status, body: value }));
  const payload = /^GET \/api\/imports\/deliveries\/([^/]+)\/payload$/.exec(key);
  const match =
    /^(GET|POST|PUT|DELETE) \/api\/imports\/sources(?:\/([^/]+)(?:\/(rotate-secret|commit|discard|remap|items|deliveries))?)?$/.exec(
      key,
    );
  if (!payload && !match) return undefined;
  state.sources ??= [];
  state.sourceItems ??= {};
  state.sourceDeliveries ??= {};
  state.payloads ??= {};
  state.mappers ??= [];

  if (payload) {
    const id = payload[1] as DeliveryId;
    const known = Object.values(state.sourceDeliveries).some((l) => l.some((d) => d.id === id));
    if (!known) return fail(404, 'DeliveryNotFound', { delivery: id });
    return ok({ payload: state.payloads[id] ?? null });
  }

  const [, method, id, action] = match as RegExpExecArray;
  const list = state.sources;
  const found = list.find((s) => s.id === id);

  if (!id) {
    if (method === 'GET')
      return ok(
        [...list].sort((a, b) => a.name.localeCompare(b.name)).map((s) => withPending(state, s)),
      );
    const body = req.body as NewSourceBody;
    return write(state, body, undefined);
  }
  if (!found) return fail(404, 'SourceNotFound', { source: id });
  const items = state.sourceItems[found.id] ?? [];

  if (!action) {
    if (method === 'GET') return ok(withPending(state, found));
    if (method === 'PUT') return write(state, req.body as SourceBody, found);
    if (items.some((i) => i.status === 'Committed'))
      return fail(409, 'SourceHasEntries', { source: found.id });
    state.sources = list.filter((s) => s !== found);
    return ok(null, 204);
  }

  if (action === 'rotate-secret') {
    const rotated = typeSource(found, {
      webhook: { secret: `rotated${nextSource++}`.padEnd(43, 'y') },
    });
    state.sources = list.map((s) => (s === found ? rotated : s));
    return ok(withPending(state, rotated));
  }

  if (action === 'items') {
    const statuses = req.params.getAll('status') ?? [];
    const shown = items.filter((i) => statuses.length === 0 || statuses.includes(i.status));
    const size = state.itemsPageSize ?? 50;
    const from = Number(req.params.get('cursor') ?? 0);
    const page = shown.slice(from, from + size);
    return ok({ items: page, next: from + size < shown.length ? String(from + size) : null });
  }

  if (action === 'deliveries') {
    const all = state.sourceDeliveries[found.id] ?? [];
    const size = state.itemsPageSize ?? 50;
    const from = Number(req.params.get('cursor') ?? 0);
    return ok({
      items: all.slice(from, from + size),
      next: from + size < all.length ? String(from + size) : null,
    });
  }

  if (action === 'remap') {
    state.remaps = (state.remaps ?? 0) + 1;
    const remapped = items.map((i) =>
      ['Skipped', 'Failed', 'Duplicate', 'Pending'].includes(i.status)
        ? (state.remapItem?.(i) ?? i)
        : i,
    );
    state.sourceItems[found.id] = remapped;
    const counts = (['Pending', 'Skipped', 'Failed', 'Duplicate'] as const).map((status) => ({
      status,
      count: remapped.filter((i) => i.status === status).length,
    }));
    return ok({ counts });
  }

  // commit and discard
  const body = (req.body ?? {}) as { items?: ItemId[] | null };
  const named = body.items ?? items.filter((i) => i.status === 'Pending').map((i) => i.id);
  const missing = named.filter((n) => !items.some((i) => i.id === n));
  if (missing.length) return fail(404, 'ItemsNotFound', { items: missing });
  const notPending = items.filter(
    (i) =>
      named.includes(i.id) &&
      i.status !== 'Pending' &&
      !(action === 'discard' && i.status === 'Committing'),
  );
  if (notPending.length)
    return fail(409, 'ItemsNotPending', { items: notPending.map((i) => i.id) });
  const changed: ItemView[] = [];
  state.sourceItems[found.id] = items.map((i) => {
    if (!named.includes(i.id)) return i;
    const next: ItemView =
      action === 'discard'
        ? { ...i, status: 'Discarded' }
        : state.commitFails?.includes(i.id)
          ? { ...i, status: 'Failed' }
          : { ...i, status: 'Committed', entry: String(nextEntry++) as EntryId };
    changed.push(next);
    return next;
  });
  if (action === 'commit') (state.commits ??= []).push(named);
  return ok(changed);
}

function write(
  state: FakeState,
  body: NewSourceBody | SourceBody,
  found: SourceView | undefined,
): Observable<HttpEvent<unknown>> {
  const ok = <T>(value: T, status = 200) => of(new HttpResponse({ status, body: value }));
  const list = state.sources ?? [];
  const name = body.name.trim();
  if (!name) return required('name');
  if (!found && list.length >= 20) return fail(409, 'SourceLimitReached', { limit: 20 });
  if (list.some((s) => s !== found && s.name.toLowerCase() === name.toLowerCase()))
    return fail(409, 'SourceNameTaken', { name });
  const mapper = (state.mappers ?? []).find((m) => m.id === body.mapper);
  if (!mapper) return fail(404, 'SourceMapperNotFound', { mapper: body.mapper });
  const single = new Set(
    mapper.extract.fields.filter((f) => f.type !== 'DateTime').map((f) => f.name),
  );
  const every = new Set(mapper.extract.fields.map((f) => f.name));
  const bad =
    body.dedup.kind === 'Field'
      ? [body.dedup.field].find((f) => !single.has(f))
      : body.dedup.kind === 'Fields'
        ? body.dedup.fields.find((f) => !every.has(f))
        : undefined;
  if (bad) return fail(400, 'SourceDedupFieldInvalid', { field: bad });
  const view = {
    name,
    mapper: body.mapper,
    dedup: body.dedup,
    commitMode: body.commitMode as SourceView['commitMode'],
    isActive: body.isActive,
  };
  if (!found) {
    const n = nextSource++;
    const created: SourceView = {
      id: String(n) as SourceId,
      kind: 'Webhook',
      updatedBy: '1' as UserId,
      updatedAt: '2026-12-11T10:00:00Z',
      pending: 0,
      counts: [],
      lastDeliveryAt: null,
      webhook: { secret: `created${String(n).padStart(36, 'z')}` },
      ...view,
    };
    list.push(created);
    return ok(created, 201);
  }
  const updated = { ...found, ...view };
  state.sources = list.map((s) => (s === found ? updated : s));
  return ok(withPending(state, updated));
}
