import {
  HttpErrorResponse,
  type HttpEvent,
  type HttpRequest,
  HttpResponse,
} from '@angular/common/http';
import { type Observable, delay, of, throwError } from 'rxjs';

import type {
  AssetId,
  CategoryRow,
  DaySpan,
  IncomeExpensesSeries,
  NetWorthSeries,
} from '../app/api/generated';
import { addAmounts, multiplyAmounts, signOf } from '../app/core/entries/decimal';
import { dayKey } from '../app/core/entries/entry-time';
import { shiftMonths } from '../app/core/format/months';
import type { FakeState } from './fake-api';
import { ledgerFilterOf } from './fake-entries';

const addDays = (iso: string, days: number): string => {
  const [y = 0, m = 1, d = 1] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};
const monthStart = (iso: string): string => `${iso.slice(0, 7)}-01`;
const monthEnd = (iso: string): string => addDays(shiftMonths(monthStart(iso), 1), -1);
const dayDiff = (a: string, b: string): number =>
  Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** The days a preset covers: `this-*` end today. */
function presetSpan(preset: string, today: string): DaySpan | null {
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'this-month':
      return { from: monthStart(today), to: today };
    case 'last-month': {
      const last = shiftMonths(monthStart(today), -1);
      return { from: last, to: monthEnd(last) };
    }
    case 'last-30-days':
      return { from: addDays(today, -29), to: today };
    case 'this-year':
      return { from: `${today.slice(0, 4)}-01-01`, to: today };
    case 'last-year': {
      const year = Number(today.slice(0, 4)) - 1;
      return { from: `${year}-01-01`, to: `${year}-12-31` };
    }
    default:
      return null;
  }
}

/** The previous period by the server's rule, for the periods the screens of the tests use. */
function previousOf(preset: string | null, span: DaySpan, today: string): DaySpan | null {
  const { from, to } = span;
  if (!from || !to) return null;
  switch (preset) {
    case 'this-month':
      return {
        from: shiftMonths(from, -1),
        to: shiftMonths(to, -1),
      };
    case 'last-month':
      return { from: shiftMonths(from, -1), to: monthEnd(shiftMonths(from, -1)) };
    case 'this-year':
      return { from: shiftMonths(from, -12), to: shiftMonths(to, -12) };
    case 'last-year':
      return { from: shiftMonths(from, -12), to: shiftMonths(to, -12) };
    case 'today':
      return { from: addDays(today, -1), to: addDays(today, -1) };
    default: {
      if (from === monthStart(from) && to === monthEnd(to)) {
        const months = monthCount(from, to);
        return { from: shiftMonths(from, -months), to: addDays(from, -1) };
      }
      const days = dayDiff(from, to) + 1;
      return { from: addDays(from, -days), to: addDays(from, -1) };
    }
  }
}

const monthCount = (from: string, to: string): number =>
  (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
  Number(to.slice(5, 7)) -
  Number(from.slice(5, 7)) +
  1;

/**
 * `GET /api/analytics/categories` with the server's counted postings for what the tests use (a posting on an income or
 * expense account that meets the categories, assets and amount; the entry meets the rest), the period rules of the
 * presets and the comparison. Unlike the server it does not look at the subjects and tags of a single posting.
 */
export function analyticsApi(
  state: FakeState,
  req: HttpRequest<unknown>,
  key: string,
): Observable<HttpEvent<unknown>> | undefined {
  if (key === 'GET /api/analytics/income-expenses' || key === 'GET /api/analytics/net-worth')
    return seriesApi(state, req, key);
  if (key !== 'GET /api/analytics/categories') return undefined;
  (state.analytics ??= []).push(req.params.toString());
  const compare = req.params.get('compare');
  if (compare !== null && compare !== 'previous')
    return throwError(
      () =>
        new HttpErrorResponse({
          status: 400,
          error: { error: 'ValidationFailed', message: 'ValidationFailed', details: {} },
        }),
    );
  const today = dayKey(Date.now(), state.zone);
  const preset = req.params.get('period');
  const period: DaySpan = preset
    ? (presetSpan(preset, today) ?? { from: null, to: null })
    : { from: req.params.get('from'), to: req.params.get('to') };
  const compareFrom = req.params.get('compareFrom');
  const compareTo = req.params.get('compareTo');
  const compared: DaySpan | null =
    req.params.get('compare') === 'previous'
      ? previousOf(preset, period, today)
      : compareFrom && compareTo
        ? { from: compareFrom, to: compareTo }
        : null;
  const { entryMatches, rowMatches, categories } = ledgerFilterOf(state, req);
  const categoryIds = new Set(
    state.accounts
      .filter((a) => !a.role && (a.type === 'Income' || a.type === 'Expense'))
      .map((a) => a.id),
  );
  const sums = (span: DaySpan): Map<string, string> => {
    const found = new Map<string, string>();
    for (const e of state.entries) {
      const day = dayKey(e.datetime, state.zone);
      if ((span.from && day < span.from) || (span.to && day > span.to) || !entryMatches(e))
        continue;
      for (const p of e.postings) {
        if (!categoryIds.has(p.account) || (categories && !categories.has(p.account))) continue;
        if (!rowMatches(p)) continue;
        const at = `${p.account}/${p.asset}`;
        found.set(at, addAmounts(found.get(at) ?? '0', p.amount));
      }
    }
    return found;
  };
  const into = req.params.get('in');
  /** With a currency, a sum in an asset that has a rate joins the sums of the currency; the others stay as rows. */
  const converted = (found: Map<string, string>): Map<string, string> => {
    if (!into) return found;
    const result = new Map<string, string>();
    for (const [at, amount] of found) {
      const [category = '', asset = ''] = at.split('/');
      const rate = asset === into ? '1' : state.rates?.[asset];
      const target = rate ? `${category}/${into}` : at;
      result.set(
        target,
        addAmounts(result.get(target) ?? '0', rate ? multiplyAmounts(amount, rate) : amount),
      );
    }
    return result;
  };
  const own = converted(sums(period));
  const before = compared ? converted(sums(compared)) : null;
  const rows: CategoryRow[] = [...new Set([...own.keys(), ...(before?.keys() ?? [])])]
    .map((at) => {
      const [category = '', asset = ''] = at.split('/');
      const amount = own.get(at) ?? '0';
      const comparedAmount = before ? (before.get(at) ?? '0') : null;
      return { category, asset, amount, comparedAmount };
    })
    .filter(
      (r) =>
        signOf(r.amount) !== 0 || (r.comparedAmount !== null && signOf(r.comparedAmount) !== 0),
    )
    .sort((a, b) => (a.category + a.asset).localeCompare(b.category + b.asset))
    .map((r) => ({
      category: r.category as CategoryRow['category'],
      asset: r.asset as AssetId,
      amount: r.amount,
      comparedAmount: r.comparedAmount,
    }));
  const answer = of(new HttpResponse({ status: 200, body: { period, compared, rows } }));
  const wait = state.analyticsDelay?.(req.params.toString()) ?? 0;
  return wait > 0 ? answer.pipe(delay(wait)) : answer;
}

/** A series the test provides, or an empty one; a body with `error` answers as that failure with a 400. */
function seriesApi(
  state: FakeState,
  req: HttpRequest<unknown>,
  key: string,
): Observable<HttpEvent<unknown>> {
  (state.seriesQueries ??= []).push(
    `${key.split(' ')[1]?.split('/').at(-1)}?${req.params.toString()}`,
  );
  const net = key.endsWith('net-worth');
  const given = (net ? state.series?.netWorth : state.series?.incomeExpenses)?.(req.params);
  if (given && 'error' in given)
    return throwError(
      () => new HttpErrorResponse({ status: 400, error: { ...given, message: given.error } }),
    );
  const asset = (req.params.get('in') ?? state.displayAsset ?? '') as AssetId;
  const empty: IncomeExpensesSeries | NetWorthSeries = net
    ? { asset, step: 'month', period: null, opening: null, points: [] }
    : { asset, step: 'month', period: null, points: [] };
  return of(new HttpResponse({ status: 200, body: given ?? empty }));
}
