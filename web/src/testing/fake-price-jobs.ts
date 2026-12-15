import {
  HttpErrorResponse,
  type HttpEvent,
  HttpResponse,
  type HttpRequest,
} from '@angular/common/http';
import { type Observable, delay, of, throwError } from 'rxjs';

import type {
  AssetId,
  MappingView,
  PriceJobKey,
  PriceJobView,
  PriceRunId,
  PriceRunSummary,
  PriceRunView,
  RunBody,
  RunProblem,
  UserId,
} from '../app/api/generated';
import type { FakeState } from './fake-api';

const fail = (status: number, error: string, details: object = {}) =>
  throwError(() => new HttpErrorResponse({ status, error: { error, message: error, details } }));

/** The four jobs as the server lists them, before any run. */
export function priceJobs(): PriceJobView[] {
  return [
    {
      key: 'NbuRates',
      hasMapping: false,
      hasKey: false,
      assetTypes: ['Fiat'],
      takesRange: true,
      historyDays: null,
      nextRunAt: '2026-12-16T01:00:00Z',
    },
    {
      key: 'CoinGecko',
      hasMapping: true,
      hasKey: true,
      assetTypes: ['Crypto'],
      takesRange: true,
      historyDays: 365,
      nextRunAt: '2026-12-16T01:00:00Z',
    },
    {
      key: 'Inzhur',
      hasMapping: true,
      hasKey: true,
      assetTypes: ['Fund'],
      takesRange: false,
      historyDays: 0,
      nextRunAt: '2026-12-16T01:00:00Z',
    },
    {
      key: 'BondAccrual',
      hasMapping: true,
      hasKey: false,
      assetTypes: ['Bond'],
      takesRange: true,
      historyDays: null,
      nextRunAt: '2026-12-16T01:00:00Z',
    },
  ];
}

let nextRun = 70000;

/** A run for the fake server: succeeded unless `more` says otherwise; its problems are the first `problems`. */
export function priceRun(
  job: PriceJobKey,
  from: string,
  to: string,
  more: Partial<PriceRunView> = {},
): PriceRunView {
  const problems: readonly RunProblem[] = more.problems ?? [];
  return {
    id: String(nextRun++) as PriceRunId,
    job,
    trigger: 'Schedule',
    from,
    to,
    startedAt: '2026-12-15T01:00:00Z',
    finishedAt: '2026-12-15T01:00:02Z',
    status: 'Succeeded',
    pricesWritten: 1,
    problemCount: problems.length,
    ...more,
    problems,
  };
}

const summary = ({ problems: _problems, ...run }: PriceRunView): PriceRunSummary => run;

/** The date the fake server calls today (its market-data zone). */
export const serverToday = '2026-12-15';

const dayMs = 86_400_000;
const dayOf = (date: string): number => Date.parse(`${date}T00:00:00Z`);

/** The price job admin endpoints: jobs, runs (paged newest first, starting one), the mapping. */
export function priceJobsApi(
  state: FakeState,
  req: HttpRequest<unknown>,
  key: string,
  body: Record<string, unknown> | null,
): Observable<HttpEvent<unknown>> | undefined {
  const ok = <T>(value: T, status = 200) => of(new HttpResponse({ status, body: value }));
  const runs = /^(GET|POST) \/api\/admin\/price-jobs\/([^/]+)\/runs$/.exec(key);
  const run = /^GET \/api\/admin\/price-runs\/([^/]+)$/.exec(key);
  const list = /^(GET|POST) \/api\/admin\/price-jobs\/([^/]+)\/assets$/.exec(key);
  const one = /^(PUT|DELETE) \/api\/admin\/price-jobs\/([^/]+)\/assets\/([^/]+)$/.exec(key);
  if (key !== 'GET /api/admin/price-jobs' && !runs && !run && !list && !one) return undefined;
  if (state.session?.user.role !== 'Admin') return fail(403, 'AdminRequired');
  const jobs = (state.priceJobs ??= priceJobs());
  const all = (state.priceRuns ??= {});
  const maps = (state.priceMappings ??= {});

  if (key === 'GET /api/admin/price-jobs') {
    return ok({
      today: serverToday,
      jobs: jobs.map((j) => ({ ...j, lastRun: (all[j.key] ?? [])[0] ?? j.lastRun ?? null })),
    });
  }
  if (run) {
    const found = Object.values(all)
      .flat()
      .find((r) => r.id === run[1]);
    if (!found) return fail(404, 'PriceRunNotFound', { id: run[1] });
    return state.runReadDelay ? ok(found).pipe(delay(state.runReadDelay)) : ok(found);
  }
  const jobKey = (runs?.[2] ?? list?.[2] ?? one?.[2] ?? '') as PriceJobKey;
  const job = jobs.find((j) => j.key === jobKey);
  if (!job) return fail(404, 'PriceJobNotFound', { job: jobKey });

  if (runs?.[1] === 'GET') {
    const rows = all[job.key] ?? [];
    const size = Math.min(Number(req.params.get('limit') ?? state.runPageSize ?? 20), 100);
    const from = Number(req.params.get('cursor') ?? 0);
    const end = from + (state.runPageSize ?? size);
    return ok({
      items: rows.slice(from, end).map(summary),
      next: end < rows.length ? String(end) : null,
      prev: null,
    });
  }
  if (runs) {
    const asked = (body ?? {}) as RunBody;
    const today = serverToday;
    const from = asked.from ?? today;
    const to = asked.to ?? today;
    state.runRequests = [...(state.runRequests ?? []), { job: job.key, from, to }];
    const field = (name: string) =>
      fail(400, 'ValidationFailed', { fields: [{ field: name, rule: { kind: 'required' } }] });
    if (from > to) return field('from');
    if (to > today) return field('to');
    const days = job.historyDays;
    if (days === 0 && (from !== today || to !== today))
      return fail(409, 'PriceJobRangeUnsupported', { job: job.key });
    if (days && dayOf(from) < dayOf(today) - days * dayMs) return field('from');
    if ((all[job.key] ?? []).some((r) => r.status === 'Running'))
      return fail(409, 'PriceJobRunning', { job: job.key });
    const started = priceRun(job.key, from, to, {
      trigger: 'Manual',
      requestedBy: state.session.user.id as UserId,
      startedAt: '2026-12-15T10:42:00Z',
      finishedAt: null,
      status: 'Running',
      pricesWritten: 0,
    });
    all[job.key] = [started, ...(all[job.key] ?? [])];
    return ok(started, 202);
  }

  const mapping = maps[job.key] ?? [];
  if (!job.hasMapping) return fail(409, 'PriceJobHasNoMapping', { job: job.key });
  if (list?.[1] === 'GET') {
    return ok([...mapping].sort((a, b) => a.ticker.localeCompare(b.ticker)));
  }
  const keyOf = (value: unknown): string | null => {
    const text = typeof value === 'string' ? value.trim() : '';
    return job.hasKey ? text : null;
  };
  const keyMissing = () =>
    fail(400, 'ValidationFailed', { fields: [{ field: 'key', rule: { kind: 'required' } }] });
  const taken = (field: string) => fail(409, 'PriceJobAssetTaken', { job: job.key, field });
  if (list) {
    const asset = state.assets.find((a) => a.id === body?.['asset']);
    const text = keyOf(body?.['key']);
    if (job.hasKey && !text) return keyMissing();
    if (
      !asset ||
      asset.scope !== 'Global' ||
      !asset.isActive ||
      !job.assetTypes.includes(asset.type)
    )
      return fail(409, 'PriceJobAssetInvalid', { job: job.key, asset: String(body?.['asset']) });
    if (mapping.some((m) => m.asset === asset.id)) return taken('asset');
    if (text && mapping.some((m) => m.key === text)) return taken('key');
    const added: MappingView = {
      asset: asset.id,
      ticker: asset.ticker,
      name: asset.name,
      type: asset.type,
      isActive: asset.isActive,
      key: text,
    };
    maps[job.key] = [...mapping, added];
    return ok(added, 201);
  }
  const id = one?.[3] as AssetId;
  const found = mapping.find((m) => m.asset === id);
  if (!found) return fail(404, 'PriceJobAssetNotFound', { job: job.key, asset: id });
  if (one?.[1] === 'DELETE') {
    maps[job.key] = mapping.filter((m) => m !== found);
    return ok(null, 204);
  }
  const text = keyOf(body?.['key']);
  if (job.hasKey && !text) return keyMissing();
  if (text && mapping.some((m) => m.key === text && m.asset !== id)) return taken('key');
  const changed: MappingView = { ...found, key: text };
  maps[job.key] = mapping.map((m) => (m === found ? changed : m));
  return ok(changed);
}
