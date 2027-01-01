import {
  HttpErrorResponse,
  type HttpEvent,
  type HttpRequest,
  HttpResponse,
} from '@angular/common/http';
import { type Observable, delay, of, throwError } from 'rxjs';

import type {
  AccountRow,
  AssetId,
  CategoryRow,
  DaySpan,
  IncomeExpensesSeries,
  NetWorthSeries,
  SubjectRow,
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
    case 'last-12-months':
      return { from: shiftMonths(monthStart(today), -11), to: today };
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
    case 'last-12-months':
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
  if (key === 'GET /api/analytics/placements') {
    (state.placementQueries ??= []).push(req.params.toString());
    return of(
      new HttpResponse({
        status: 200,
        body: {
          period: { from: null, to: null },
          compared: null,
          rows: state.placements?.(req.params) ?? [],
        },
      }),
    );
  }
  const grouping =
    key === 'GET /api/analytics/categories'
      ? 'categories'
      : key === 'GET /api/analytics/accounts'
        ? 'accounts'
        : key === 'GET /api/analytics/subjects'
          ? 'subjects'
          : null;
  if (grouping === null) return undefined;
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
  const asked = req.params.get('in');
  if (asked && asked !== 'own' && !state.assets.some((a) => a.id === asked))
    return throwError(
      () =>
        new HttpErrorResponse({
          status: 404,
          error: { error: 'AssetNotFound', message: 'AssetNotFound', details: { id: asked } },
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
        const group =
          grouping === 'accounts'
            ? accountOfSum(state, e.postings, p)
            : grouping === 'subjects'
              ? `s:${p.subject ?? ''}`
              : `${p.account}`;
        const type = state.accounts.find((a) => a.id === p.account)?.type;
        const at = `${grouping === 'categories' ? p.account : `${group}|${type}`}/${p.asset}`;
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
  const grouped = (): (AccountRow | SubjectRow)[] =>
    rows.map((r) => {
      const [group = '', type = ''] = r.category.split('|');
      const base = {
        type: type as AccountRow['type'],
        asset: r.asset,
        amount: r.amount,
        comparedAmount: r.comparedAmount,
      };
      if (grouping === 'subjects') {
        const id = group.slice(2);
        return { subject: (id || null) as SubjectRow['subject'], ...base };
      }
      const source = group === 'several' ? 'Several' : group === 'none' ? 'None' : 'Account';
      return {
        source,
        account: (source === 'Account' ? group.slice(2) : null) as AccountRow['account'],
        ...base,
      };
    });
  const answer = of(
    new HttpResponse({
      status: 200,
      body: { period, compared, rows: grouping === 'categories' ? rows : grouped() },
    }),
  );
  const wait = state.analyticsDelay?.(req.params.toString()) ?? 0;
  return wait > 0 ? answer.pipe(delay(wait)) : answer;
}

/**
 * The account of a counted posting, as `Account of a sum` says: among the entry's own accounts (Asset, Liability and
 * Equity without a system role) those whose sum in the posting's asset has the opposite sign, else those with an
 * opposite sum in any asset, else all of them. «a:id», «several» or «none».
 */
function accountOfSum(
  state: FakeState,
  postings: readonly { account: string; asset: string; amount: string }[],
  posting: { asset: string; amount: string },
): string {
  const own = new Map<string, Map<string, string>>();
  for (const q of postings) {
    const account = state.accounts.find((a) => a.id === q.account);
    if (!account || account.role || !['Asset', 'Liability', 'Equity'].includes(account.type))
      continue;
    const sums = own.get(q.account) ?? new Map<string, string>();
    sums.set(q.asset, addAmounts(sums.get(q.asset) ?? '0', q.amount));
    own.set(q.account, sums);
  }
  const opposite = signOf(posting.amount) * -1;
  const withSign = (sums: Map<string, string>, asset?: string) =>
    [...sums].some(([a, v]) => (asset === undefined || a === asset) && signOf(v) === opposite);
  const all = [...own];
  const found = [
    all.filter(([, sums]) => withSign(sums, posting.asset)),
    all.filter(([, sums]) => withSign(sums)),
    all,
  ].find((step) => step.length > 0);
  if (!found) return 'none';
  const [first] = found;
  return found.length === 1 && first ? `a:${first[0]}` : 'several';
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
  const today = dayKey(Date.now(), state.zone);
  const preset = req.params.get('period');
  const span: DaySpan = preset
    ? (presetSpan(preset, today) ?? { from: null, to: null })
    : { from: req.params.get('from'), to: req.params.get('to') };
  const covered = net ? coveredPostings(state, req, today) : [];
  const started = !span.from || span.from <= today;
  const given = (net ? state.series?.netWorth : state.series?.incomeExpenses)?.(req.params);
  if (given && 'error' in given)
    return throwError(
      () => new HttpErrorResponse({ status: 400, error: { ...given, message: given.error } }),
    );
  const asset = (req.params.get('in') ?? state.displayAsset ?? '') as AssetId;
  if (net && started && covered.length > 0 && !given)
    return of(
      new HttpResponse({
        status: 200,
        body: netWorthOf(state, asset, covered, span, today),
      }),
    );
  const empty: IncomeExpensesSeries | NetWorthSeries = net
    ? { asset, step: 'month', period: null, opening: null, points: [] }
    : { asset, step: 'month', period: null, points: [] };
  return of(
    new HttpResponse({
      status: 200,
      body: net && !(started && covered.length > 0) ? empty : (given ?? empty),
    }),
  );
}

interface Posting {
  readonly day: string;
  readonly asset: string;
  readonly amount: string;
}

/**
 * The postings of the covered accounts up to today, as the server covers them: the Asset and Liability accounts among
 * the chosen ones and those in the chosen folders and their sub-folders, all of them when nothing is chosen, none
 * when what is chosen is not there.
 */
function coveredPostings(state: FakeState, req: HttpRequest<unknown>, today: string): Posting[] {
  const chosen = req.params.getAll('account') ?? [];
  const chosenFolders = req.params.getAll('folder') ?? [];
  const inside = new Set<string>(chosenFolders);
  for (let grew = true; grew;) {
    grew = false;
    for (const f of state.folders)
      if (f.parent && inside.has(f.parent) && !inside.has(f.id)) {
        inside.add(f.id);
        grew = true;
      }
  }
  const asked = chosen.length + chosenFolders.length > 0;
  const accounts = new Set(
    state.accounts
      .filter((a) => !a.role && (a.type === 'Asset' || a.type === 'Liability'))
      .filter((a) => !asked || chosen.includes(a.id) || (a.folder != null && inside.has(a.folder)))
      .map((a) => a.id as string),
  );
  return state.entries.flatMap((e) => {
    const day = dayKey(e.datetime, state.zone);
    return day > today
      ? []
      : e.postings
          .filter((p) => accounts.has(p.account))
          .map((p) => ({ day, asset: p.asset as string, amount: p.amount }));
  });
}

/** One point from the first posting to today: the covered postings converted at the flat `rates` of the test. */
function netWorthOf(
  state: FakeState,
  into: AssetId,
  postings: readonly Posting[],
  span: DaySpan,
  today: string,
): NetWorthSeries {
  const unconverted = new Map<string, string>();
  let total = '0';
  for (const p of postings) {
    const rate = p.asset === into ? '1' : state.rates?.[p.asset];
    if (rate) total = addAmounts(total, multiplyAmounts(p.amount, rate));
    else unconverted.set(p.asset, addAmounts(unconverted.get(p.asset) ?? '0', p.amount));
  }
  const first = postings.map((p) => p.day).sort()[0] ?? today;
  const from = span.from && span.from > first ? span.from : first;
  return {
    asset: into,
    step: 'month',
    period: { from, to: span.to && span.to < today ? span.to : today },
    opening: { total: '0', unconverted: [], ownPriced: [] },
    points: [
      {
        from,
        to: today,
        complete: false,
        total,
        unconverted: [...unconverted].map(([asset, amount]) => ({
          asset: asset as AssetId,
          amount,
        })),
        ownPriced: [],
      },
    ],
  };
}
