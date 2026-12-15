import {
  HttpErrorResponse,
  type HttpEvent,
  HttpResponse,
  type HttpRequest,
} from '@angular/common/http';
import { type Observable, of, throwError } from 'rxjs';

import type {
  EntryId,
  EntryView,
  MergeView,
  PairView,
  PostingView,
  UserId,
} from '../app/api/generated';
import { addAmounts } from '../app/core/entries/decimal';
import { halfOf, pairOf } from '../app/core/entries/transfer-pair';
import type { FakeState } from './fake-api';

/** A merge the fake server remembers: the two entries as they were before it. */
export interface FakeMerge {
  readonly entry: EntryId;
  readonly absorbed: EntryId;
  readonly automatic: boolean;
  readonly mergedBy: UserId;
  readonly mergedAt: string;
  readonly outgoing: EntryView;
  readonly incoming: EntryView;
}

export const MergeTime = '2026-12-14T14:05:30Z';
const ThreeDays = 72 * 3600 * 1000;

const fail = (status: number, error: string, details: object = {}) =>
  throwError(() => new HttpErrorResponse({ status, error: { error, message: error, details } }));

const newest = (a: EntryView, b: EntryView) =>
  Date.parse(b.datetime) - Date.parse(a.datetime) || Number(b.id) - Number(a.id);

type Body = Record<string, unknown> | null;

/** The unsorted endpoints with the server's rules; undefined for any other request. */
export function unsortedApi(
  state: FakeState,
  req: HttpRequest<unknown>,
  key: string,
  body: Body,
): Observable<HttpEvent<unknown>> | undefined {
  if (!key.includes('/api/unsorted')) return undefined;
  const ok = <T>(value: T, status = 200) => of(new HttpResponse({ status, body: value }));
  const accounts = new Map(state.accounts.map((a) => [a.id, a] as const));
  const merges = (state.merges ??= []);
  const dismissed = (state.dismissed ??= []);
  const unsortedId = state.accounts.find((a) => a.role === 'Unsorted')?.id;
  const onUnsorted = (e: EntryView) => e.postings.some((p) => p.account === unsortedId);
  const user = state.session?.user.id ?? ('1' as UserId);
  const page = <T>(all: T[]) => {
    const limit = Number(req.params.get('limit') ?? state.pageSize);
    const cursor = Number(req.params.get('cursor') ?? 0);
    return {
      items: all.slice(cursor, cursor + limit),
      next: cursor + limit < all.length ? String(cursor + limit) : null,
      prev: cursor > 0 ? String(Math.max(0, cursor - limit)) : null,
    };
  };
  const entryOf = (id: unknown) => state.entries.find((e) => e.id === id);
  const view = (m: FakeMerge): MergeView[] => {
    const entry = entryOf(m.entry);
    return entry
      ? [
          {
            entry,
            absorbed: m.absorbed,
            automatic: m.automatic,
            mergedBy: m.mergedBy,
            mergedAt: m.mergedAt,
          },
        ]
      : [];
  };
  const dismissKey = (o: string, i: string) => `${o}|${i}`;

  if (key === 'GET /api/unsorted') return ok(page(state.entries.filter(onUnsorted).sort(newest)));

  if (key === 'GET /api/unsorted/summary') {
    const sums = new Map<string, string>();
    for (const e of state.entries)
      for (const p of e.postings)
        if (p.account === unsortedId)
          sums.set(p.asset, addAmounts(sums.get(p.asset) ?? '0', p.amount));
    return ok({
      entries: state.entries.filter(onUnsorted).length,
      balances: [...sums]
        .filter(([, amount]) => Number(amount) !== 0)
        .map(([asset, amount]) => ({ asset, amount })),
    });
  }

  if (key === 'GET /api/unsorted/pairs') {
    const halves = state.entries.filter((e) => halfOf(e, accounts) !== null);
    const found: PairView[] = [];
    for (const o of halves)
      for (const i of halves) {
        if (o.id === i.id || dismissed.includes(dismissKey(o.id, i.id))) continue;
        const v = pairOf(o, i, accounts);
        if (
          v.pair &&
          v.outgoing.entry.id === o.id &&
          Math.abs(Date.parse(o.datetime) - Date.parse(i.datetime)) <= ThreeDays
        )
          found.push({ outgoing: o, incoming: i });
      }
    found.sort(
      (a, b) =>
        Date.parse(b.outgoing.datetime) - Date.parse(a.outgoing.datetime) ||
        Math.abs(Date.parse(a.outgoing.datetime) - Date.parse(a.incoming.datetime)) -
          Math.abs(Date.parse(b.outgoing.datetime) - Date.parse(b.incoming.datetime)),
    );
    return ok(found.slice(0, 50));
  }

  if (key === 'GET /api/unsorted/merges') {
    const of = req.params.get('of');
    const list = merges
      .filter((m) => of === null || m.entry === of || m.absorbed === of)
      .sort((a, b) => Date.parse(b.mergedAt) - Date.parse(a.mergedAt))
      .flatMap(view);
    return ok(page(list));
  }

  if (key === 'POST /api/unsorted/dismissals') {
    const o = entryOf((body?.['outgoing'] as string) ?? '');
    const i = entryOf((body?.['incoming'] as string) ?? '');
    if (!o || !i) return fail(404, 'EntryNotFound', { id: body?.['outgoing'] });
    const v = pairOf(o, i, accounts);
    if (!v.pair || v.outgoing.entry.id !== o.id)
      return fail(409, 'UnsortedPairInvalid', { outgoing: o.id, incoming: i.id });
    if (!dismissed.includes(dismissKey(o.id, i.id))) dismissed.push(dismissKey(o.id, i.id));
    return ok(null, 204);
  }

  if (key === 'POST /api/unsorted/merges') {
    const outgoingRef = body?.['outgoing'] as { entry: string; version: number };
    const incomingRef = body?.['incoming'] as { entry: string; version: number };
    const o = entryOf(outgoingRef.entry);
    const i = entryOf(incomingRef.entry);
    if (!o) return fail(404, 'EntryNotFound', { id: outgoingRef.entry });
    if (!i) return fail(404, 'EntryNotFound', { id: incomingRef.entry });
    if (o.version !== outgoingRef.version)
      return fail(409, 'EntryVersionConflict', { id: o.id, current: o.version });
    if (i.version !== incomingRef.version)
      return fail(409, 'EntryVersionConflict', { id: i.id, current: i.version });
    const v = pairOf(o, i, accounts);
    if (!v.pair || v.outgoing.entry.id !== o.id)
      return fail(409, 'UnsortedPairInvalid', { outgoing: o.id, incoming: i.id });
    const keep = (e: EntryView): PostingView[] =>
      e.postings.filter((p) => p.account !== unsortedId);
    const tags = [...o.tags, ...i.tags.filter((t) => !o.tags.some((x) => x.key === t.key))].slice(
      0,
      20,
    );
    const merged: EntryView = {
      ...o,
      version: o.version + 1,
      kind: 'Transfer',
      description: o.description ?? i.description ?? null,
      tags,
      updatedBy: user,
      updatedAt: MergeTime,
      postings: [...keep(o), ...keep(i)],
    };
    const was = (e: EntryView) => ({
      entry: e.id,
      view: {
        version: e.version,
        deleted: false,
        entry: e,
        updatedBy: e.updatedBy,
        updatedAt: e.updatedAt,
      },
    });
    state.history = [
      ...state.history,
      was(o),
      was(i),
      {
        entry: i.id,
        view: {
          version: i.version + 1,
          deleted: true,
          entry: null,
          updatedBy: user,
          updatedAt: MergeTime,
        },
      },
    ];
    state.entries = state.entries
      .filter((e) => e.id !== i.id)
      .map((e) => (e.id === o.id ? merged : e));
    merges.push({
      entry: o.id,
      absorbed: i.id,
      automatic: false,
      mergedBy: user,
      mergedAt: MergeTime,
      outgoing: o,
      incoming: i,
    });
    return ok(merged, 201);
  }

  const undo = /^POST \/api\/unsorted\/merges\/([^/]+)\/undo$/.exec(key);
  if (undo) {
    const id = undo[1] as string;
    const m = merges.find((x) => x.entry === id);
    const current = entryOf(id);
    if (!m || !current) return fail(404, 'UnsortedMergeNotFound', { entry: id });
    if (body?.['version'] !== current.version)
      return fail(409, 'EntryVersionConflict', { id, current: current.version });
    const at = '2026-12-14T15:00:00Z';
    const outgoing: EntryView = {
      ...m.outgoing,
      version: current.version + 1,
      updatedBy: user,
      updatedAt: at,
    };
    const incoming: EntryView = {
      ...m.incoming,
      version: m.incoming.version + 2,
      updatedBy: user,
      updatedAt: at,
    };
    state.history = [
      ...state.history,
      {
        entry: current.id,
        view: {
          version: current.version,
          deleted: false,
          entry: current,
          updatedBy: current.updatedBy,
          updatedAt: current.updatedAt,
        },
      },
    ];
    state.entries = [...state.entries.map((e) => (e.id === id ? outgoing : e)), incoming];
    state.merges = merges.filter((x) => x !== m);
    dismissed.push(dismissKey(m.outgoing.id, m.incoming.id));
    return ok({ outgoing, incoming });
  }
  return undefined;
}
