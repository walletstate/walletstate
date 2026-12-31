import {
  HttpErrorResponse,
  type HttpEvent,
  HttpResponse,
  type HttpRequest,
} from '@angular/common/http';
import { type Observable, delay, of, throwError } from 'rxjs';

import type {
  AssetId,
  EntryId,
  PriceBody,
  PriceId,
  PriceSource,
  PriceView,
} from '../app/api/generated';
import { reciprocalAmount, signOf } from '../app/core/entries/decimal';
import { dayKey } from '../app/core/entries/entry-time';
import type { FakeState } from './fake-api';

let nextPrice = 20000;

/** A price for the fake server: manual unless `source` says otherwise (derived ones carry the entry). */
export function price(
  base: { id: AssetId },
  quote: { id: AssetId },
  value: string,
  at: string,
  source: PriceSource = 'Manual',
  entry?: EntryId,
): PriceView {
  return {
    id: source === 'Derived' ? null : (String(nextPrice++) as PriceId),
    base: base.id,
    quote: quote.id,
    at,
    value,
    source,
    ...(entry ? { entry } : {}),
  };
}

const fail = (status: number, error: string, details: object = {}) =>
  throwError(() => new HttpErrorResponse({ status, error: { error, message: error, details } }));

const newestFirst = (a: PriceView, b: PriceView) => Date.parse(b.at) - Date.parse(a.at);

/**
 * `GET /api/prices/series`: the last price of each day (of each week past 400 days) of one pair, seen from `asset`, as
 * the server answers it. `state.priceSeriesFails` makes it fail; `state.priceSeriesQueries` records what was asked.
 */
function series(
  state: FakeState,
  req: HttpRequest<unknown>,
  ok: <T>(value: T, status?: number) => Observable<HttpEvent<unknown>>,
): Observable<HttpEvent<unknown>> {
  (state.priceSeriesQueries ??= []).push(req.params.toString());
  if (state.priceSeriesFails) return fail(500, 'InternalError');
  const asset = req.params.get('asset') as AssetId;
  const asked = req.params.get('counter') as AssetId | null;
  const sources = req.params.getAll('source') ?? [];
  const from = req.params.get('from');
  const now = Date.now();
  const today = dayKey(now, state.zone);
  const all = state.prices.filter((p) => p.base === asset || p.quote === asset).sort(newestFirst);
  const other = (p: PriceView) => (p.base === asset ? p.quote : p.base);
  const past = (p: PriceView) => Date.parse(p.at) <= now;
  const counters = [...new Set([...all.filter(past), ...all].map(other))];
  const chosen = all.filter((p) => sources.length === 0 || sources.includes(p.source));
  const priced = counters.filter((c) => chosen.some((p) => past(p) && other(p) === c));
  const pool = priced.length ? priced : counters;
  const counter =
    asked ??
    pool.find((c) => c === state.displayAsset) ??
    pool.find((c) => state.assets.find((a) => a.id === c)?.ticker === 'USD') ??
    pool[0] ??
    null;
  const pair = chosen
    .filter((p) => counter && other(p) === counter && past(p))
    .reverse()
    .map((p) => ({
      at: p.at,
      day: dayKey(p.at, state.zone),
      value: p.base === asset ? p.value : reciprocalAmount(p.value, 30),
      source: p.source,
      entry: p.entry ?? null,
    }));
  const start = from ?? pair[0]?.day ?? null;
  const span = start ? (Date.parse(today) - Date.parse(start)) / 86_400_000 + 1 : 0;
  const step = span > 400 ? 'week' : 'day';
  const monday = (day: string) => {
    const at = new Date(`${day}T00:00:00Z`);
    at.setUTCDate(at.getUTCDate() - ((at.getUTCDay() + 6) % 7));
    return at.toISOString().slice(0, 10);
  };
  const steps = new Map<string, (typeof pair)[number]>();
  for (const p of pair) {
    if (start && p.day < start) continue;
    const key = step === 'week' ? monday(p.day) : p.day;
    steps.set(start && key < start ? start : key, p);
  }
  const before = from ? pair.filter((p) => p.day < from).at(-1) : undefined;
  return ok({
    asset,
    counter,
    counters,
    sources: [...new Set(all.map((p) => p.source))],
    step,
    period: start ? { from: start, to: today } : null,
    opening: before
      ? { at: before.at, value: before.value, source: before.source, entry: before.entry }
      : null,
    points: [...steps].map(([first, p]) => ({
      from: first,
      to: first,
      at: p.at,
      value: p.value,
      source: p.source,
      entry: p.entry,
    })),
  });
}

/** The price and valuation endpoints, wallet and admin: sources, filter, paging, uniqueness and asset checks. */
export function pricesApi(
  state: FakeState,
  req: HttpRequest<unknown>,
  key: string,
  body: Record<string, unknown> | null,
): Observable<HttpEvent<unknown>> | undefined {
  const ok = <T>(value: T, status = 200) => of(new HttpResponse({ status, body: value }));
  const one = /^(PUT|DELETE) \/api\/(admin\/)?prices\/([^/]+)$/.exec(key);
  const list = /^(GET|POST) \/api\/(admin\/)?prices$/.exec(key);
  if (key === 'GET /api/prices/series') {
    const wait = state.priceSeriesDelay?.(req.params.toString()) ?? 0;
    const answer = series(state, req, ok);
    return wait > 0 ? answer.pipe(delay(wait)) : answer;
  }
  if (key === 'GET /api/valuation') {
    const asked = req.params.get('in');
    if (asked && !state.assets.some((a) => a.id === asked))
      return fail(404, 'AssetNotFound', { id: asked });
    const at = req.params.get('at');
    (state.valuationQueries ??= []).push(req.params.toString());
    const answer =
      (req.params.get('prices') === 'market'
        ? state.valuationsMarket?.[asked ?? 'reporting']
        : undefined) ??
      (at ? state.valuationsAt?.[at] : undefined) ??
      (asked ? state.valuations?.[asked] : undefined) ??
      state.valuation;
    const reply =
      answer && (asked || state.displayAsset) ? ok(answer) : fail(409, 'ValuationAssetRequired');
    const wait = at ? (state.atDelay?.(at) ?? 0) : 0;
    return wait > 0 ? reply.pipe(delay(wait)) : reply;
  }
  const m = list ?? one;
  if (!m) return undefined;
  const admin = m[2] !== undefined;
  if (admin && state.session?.user.role !== 'Admin') return fail(403, 'AdminRequired');
  const source: PriceSource = admin ? 'Market' : 'Manual';
  const known = (id: string) => state.assets.find((a) => a.id === id);

  if (list && m[1] === 'GET') {
    const asset = req.params.get('asset');
    // The wallet route needs the asset; the admin list takes none and lists every market price.
    if (asset ? !known(asset) : !admin) return fail(404, 'AssetNotFound', { id: asset ?? '' });
    const counter = req.params.get('counter');
    const bases = req.params.getAll('base') ?? [];
    const quotes = req.params.getAll('quote') ?? [];
    const from = req.params.get('from');
    const to = req.params.get('to');
    const sources = req.params.getAll('source') ?? [];
    const rows = state.prices
      .filter((p) => (admin ? p.source === 'Market' : true))
      .filter((p) => !asset || p.base === asset || p.quote === asset)
      .filter((p) => !counter || p.base === counter || p.quote === counter)
      .filter((p) => sources.length === 0 || sources.includes(p.source))
      .filter((p) => bases.length === 0 || bases.includes(p.base))
      .filter((p) => quotes.length === 0 || quotes.includes(p.quote))
      .filter((p) => !from || Date.parse(p.at) >= Date.parse(from))
      .filter((p) => !to || Date.parse(p.at) < Date.parse(to))
      .sort(newestFirst);
    const size = Math.min(Number(req.params.get('limit') ?? state.pageSize), state.pageSize);
    const start = Number(req.params.get('cursor') ?? 0);
    const end = start + size;
    return ok({
      items: rows.slice(start, end),
      next: end < rows.length ? String(end) : null,
      prev: start > 0 ? String(Math.max(0, start - size)) : null,
    });
  }

  const data = body as unknown as PriceBody;
  if (m[1] === 'POST' || (one && m[1] === 'PUT')) {
    const fields = [
      ...(data.base === data.quote ? [{ field: 'quote', rule: { kind: 'unique' } }] : []),
      ...(signOf(data.value) <= 0 ? [{ field: 'value', rule: { kind: 'positive' } }] : []),
    ];
    if (fields.length) return fail(400, 'ValidationFailed', { fields });
    for (const id of [data.base, data.quote]) {
      if (admin) {
        if (known(id)?.scope !== 'Global') return fail(409, 'PriceAssetNotGlobal', { asset: id });
      } else if (!state.walletAssets.some((w) => w.asset.id === id && w.isActive)) {
        return fail(409, 'PriceAssetNotEnabled', { asset: id });
      }
    }
  }
  const taken = (except?: string) =>
    state.prices.some(
      (p) =>
        p.id !== except &&
        p.source === source &&
        p.base === data.base &&
        p.quote === data.quote &&
        Date.parse(p.at) === Date.parse(data.at),
    );
  if (list) {
    if (taken())
      return fail(409, 'PriceTaken', { base: data.base, quote: data.quote, at: data.at });
    const created: PriceView = {
      id: String(nextPrice++) as PriceId,
      base: data.base,
      quote: data.quote,
      at: data.at,
      value: data.value,
      source,
    };
    state.prices.push(created);
    return ok(created, 201);
  }
  const id = one?.[3] ?? '';
  const found = state.prices.find((p) => p.id === id && p.source === source);
  if (!found) return fail(404, 'PriceNotFound', { id });
  if (one?.[1] === 'DELETE') {
    state.prices = state.prices.filter((p) => p !== found);
    return ok(null, 204);
  }
  if (taken(id))
    return fail(409, 'PriceTaken', { base: data.base, quote: data.quote, at: data.at });
  const changed = { ...found, base: data.base, quote: data.quote, at: data.at, value: data.value };
  state.prices = state.prices.map((p) => (p === found ? changed : p));
  return ok(changed);
}
