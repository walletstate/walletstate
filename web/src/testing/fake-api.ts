import {
  type HttpEvent,
  HttpErrorResponse,
  type HttpInterceptorFn,
  type HttpRequest,
  HttpResponse,
  type HttpParams,
} from '@angular/common/http';
import { type Observable, of, throwError } from 'rxjs';

import { leavesIn, placed as placedLeaf } from '../app/core/folders/folder-leaves';
import { walletAssetPlacing } from '../app/core/wallet-assets/wallet-asset-order';
import { inFolder, placed, treeOf } from '../app/features/accounts/account/account-order';
import { FolderTree } from '../app/core/folders/folder-tree';
import { analyticsApi } from './fake-analytics';
import { type FakeVersion, entriesApi } from './fake-entries';
import { type FakeMerge, unsortedApi } from './fake-unsorted';
import { dashboardsApi } from './fake-dashboards';
import { depositsApi } from './fake-deposits';
import { bondsApi, distributionsApi, holdingsApi } from './fake-holdings';
import { pricesApi } from './fake-prices';
import { priceJobsApi } from './fake-price-jobs';
import { iconsApi, unknownIcon } from './fake-icons';
import { type PreviewReply, importsApi } from './fake-imports';
import { sourcesApi } from './fake-sources';
import { subjectsApi } from './fake-subjects';
import { tagsApi } from './fake-tags';
import { accessTokensApi } from './fake-access-tokens';
import { usersApi } from './fake-users';
import type {
  PlacementRow,
  AccessTokenView,
  AccountId,
  AccountRole,
  AccountType,
  AccountView,
  AssetId,
  DashboardView,
  FolderView,
  FolderId,
  FolderKind,
  BondTerms,
  Distributions,
  DepositTerms,
  DeliveryView,
  ItemId,
  ItemView,
  LookupView,
  MapperView,
  PreviewBody,
  SourceView,
  HoldingScheduleView,
  IncomeExpensesSeries,
  NetWorthSeries,
  PaymentPart,
  HoldingSettings,
  SchedulePeriod,
  SubjectView,
  IconView,
  PriceView,
  PriceJobKey,
  PriceJobView,
  PriceRunView,
  MappingView,
  Valuation,
  AssetIdentifier,
  EntryView,
  AssetType,
  AssetUpdate,
  AssetView,
  Session,
  User,
  UserId,
  WalletAssetView,
  WalletId,
  WalletSummary,
  ZoneList,
} from '../app/api/generated';

/** In-memory server state for component and routing tests. */
export interface FakeState {
  session: Session | null;
  wallets: WalletSummary[];
  registrationEnabled: boolean;
  calls: string[];
  /** The catalogue the asset endpoints work on: global and own assets, in listing order. */
  assets: AssetView[];
  /** Assets per page, so tests can see «Показати ще» without making 50 assets. */
  pageSize: number;
  /** The folders of every kind in the current wallet; the endpoints keep them numbered like the server. */
  folders: FolderView[];
  /** The accounts of the current wallet, system ones included; the endpoints keep them numbered like the server. */
  accounts: AccountView[];
  /** The assets enabled in the current wallet, disabled ones included; the endpoints keep them numbered like the server. */
  walletAssets: WalletAssetView[];
  /** The subjects of the current wallet (retired ones included); the endpoints keep them numbered like the server. */
  subjects: SubjectView[];
  /** The icons the current wallet sees (global and own, in listing order); the endpoints keep them. */
  icons?: IconView[];
  /** The most icons a wallet can hold of its own; the server's is 500. */
  iconLimit?: number;
  /** The deposit terms of the current wallet, and the schedule each deposit's periods have (a test sets them). */
  deposits?: DepositTerms[];
  schedules?: Record<string, SchedulePeriod[]>;
  /** The payout settings of the current wallet's holdings, the schedule each has, and the terms of the bonds (a test sets them). */
  holdings?: HoldingSettings[];
  holdingSchedules?: Record<string, HoldingScheduleView>;
  /** What the fake server remembers of closed parts, by `subject|date|type|account`: the part as computed, and an entry as it was before linking. */
  partOrigins?: Record<string, PaymentPart>;
  linkedBefore?: Record<string, EntryView>;
  bondTerms?: BondTerms[];
  /** The announced payments of the fund and stock assets (a test sets them). */
  distributions?: Distributions[];
  /** A failure `PUT /api/subjects/{id}/deposit` answers with (409), to see how the dialog shows it. */
  depositFailure?: { error: string; details: object };
  /** The import lookups and mappers of the current wallet (a test sets them), the preview requests received and how a test answers them. */
  lookups?: LookupView[];
  mappers?: MapperView[];
  previews?: PreviewBody[];
  previewReply?: (body: PreviewBody) => PreviewReply;
  /** A refusal the next lookup or mapper save answers with (400), to see where the page shows it. */
  importsFailure?: { error: string; details: object };
  /** The import sources of the current wallet, their items and deliveries by source id, the raw payloads by delivery id (a test sets them). */
  sources?: SourceView[];
  sourceItems?: Record<string, ItemView[]>;
  sourceDeliveries?: Record<string, DeliveryView[]>;
  payloads?: Record<string, string>;
  /** Items per page of the items and deliveries lists (default 50). */
  itemsPageSize?: number;
  /** What a re-mapping makes of an item (default: unchanged), the number of re-mappings, the item ids written, and the ids whose writing fails. */
  remapItem?: (item: ItemView) => ItemView;
  remaps?: number;
  commits?: ItemId[][];
  commitFails?: ItemId[];
  /** The most subjects a wallet can have; the server's is 1000. */
  subjectLimit?: number;
  /** The entries of the current wallet (current versions) and the history of the changed and deleted ones. */
  entries: EntryView[];
  history: FakeVersion[];
  /** The merges of the unsorted queue the fake server remembers, and the dismissed pairs as `outgoing|incoming`. */
  merges?: FakeMerge[];
  dismissed?: string[];
  /** Invitations by code (letters and digits, upper case): the wallet they open and whether they have expired. */
  invites?: { code: string; wallet: WalletSummary; expired?: boolean }[];
  /** The code the next invitation gets (default `K7MPQ2RTX9AB`). */
  nextInviteCode?: string;
  /** The current wallet's reporting currency. */
  displayAsset: AssetId | null;
  /** The current wallet's zone, in which the fake server counts days. */
  zone: string;
  /** What `GET /api/zones` answers. */
  zoneList: ZoneList;
  /** The zones the wallets were created with, in order. */
  createdZones: string[];
  /** The prices of every source (market ones are shared); derived ones are placed by the test. */
  prices: PriceView[];
  /** The price series answers with a failure, and the queries it was asked with. */
  priceSeriesFails?: boolean;
  priceSeriesQueries?: string[];
  /** How long the answer to a price series query waits, in ms. */
  priceSeriesDelay?: (query: string) => number;
  /** What `GET /api/valuation` answers (with a reporting currency); a test changes it to see a refresh. */
  valuation: Valuation | null;
  /** What `GET /api/valuation?in=` answers, by the asset asked for; one not listed here answers `valuation`. */
  valuations?: Record<string, Valuation>;
  /** What `GET /api/valuation?prices=market` answers, by the asset asked for (`reporting` without `in`). */
  valuationsMarket?: Record<string, Valuation>;
  /** The query strings of the valuation requests received, in order. */
  valuationQueries?: string[];
  /** What `GET /api/valuation?at=` answers, by the instant asked for; one not listed here answers `valuation`. */
  valuationsAt?: Record<string, Valuation>;
  /** Milliseconds a balances or valuation request with `at` waits before it is answered (a test makes a late answer). */
  atDelay?: (at: string) => number;
  /** The dashboards of the current wallet in order; the endpoints keep them numbered like the server. */
  dashboards?: DashboardView[];
  /** The most dashboards a wallet can have; the server's is 20. */
  dashboardLimit?: number;
  /** The query strings of the analytics requests received, in order. */
  analytics?: string[];
  /** The query strings (`income-expenses?…`, `net-worth?…`) of the series requests received, in order. */
  seriesQueries?: string[];
  /** What the series endpoints answer, by the query; none answers an empty series. A body with `error` is a 400 failure. */
  series?: {
    incomeExpenses?: (
      query: HttpParams,
    ) => IncomeExpensesSeries | { error: string; details: object };
    netWorth?: (query: HttpParams) => NetWorthSeries | { error: string; details: object };
  };
  /** What one unit of an asset is worth in any currency asked for (`in`) by the totals; an asset without one is not priced. */
  rates?: Record<string, string>;
  /** How long (ms) the answer to an analytics request takes, by its query string; none answers at once. */
  analyticsDelay?: (query: string) => number;
  /** What `GET /api/analytics/placements` answers: the rows are given, not derived from the entries. */
  placements?: (query: HttpParams) => readonly PlacementRow[];
  /** The queries of `GET /api/analytics/placements`. */
  placementQueries?: string[];
  /** Requests (`GET /api/wallet-assets`) the server fails with a 500, to see error states. */
  failing?: string[];
  /** Requests (`METHOD /path`) that never reach the server: the network fails and no answer comes. */
  offline?: string[];
  /** The most assets a wallet can enable; the server's is 500. */
  walletAssetLimit?: number;
  /** Every account of the server, for the administrator's users list. */
  users?: User[];
  /** New passwords the own-password endpoint accepted, and `login:password` pairs administrators set. */
  passwordChanges?: string[];
  passwordsSet?: string[];
  /** The signed-in user's access tokens (newest first), the most the server allows (20), and the secrets it handed out. */
  accessTokens?: AccessTokenView[];
  accessTokenLimit?: number;
  /** Makes creating a token fail with `ValidationFailed` on this request field. */
  accessTokenInvalidField?: string;
  /** The bodies of the accepted create requests, in order. */
  accessTokenBodies?: unknown[];
  accessSecrets?: string[];
  /** The price jobs (default: the four of the server), their runs newest first by job key, and their mapping by job key. */
  priceJobs?: PriceJobView[];
  priceRuns?: Partial<Record<PriceJobKey, PriceRunView[]>>;
  priceMappings?: Partial<Record<PriceJobKey, MappingView[]>>;
  /** Runs per page of the runs list (default: the requested limit) and the runs requested to start. */
  runPageSize?: number;
  /** Milliseconds the answer of `GET /api/admin/price-runs/{id}` takes (default: at once). */
  runReadDelay?: number;
  runRequests?: { job: PriceJobKey; from: string; to: string }[];
}

export const john = {
  id: '1' as UserId,
  username: 'john',
  displayName: 'John',
  role: 'User' as const,
  createdAt: '2026-11-23T10:00:00Z',
};

export const johnAdmin = { ...john, role: 'Admin' as const };

export const olena = {
  id: '2' as UserId,
  username: 'olena',
  displayName: 'Олена',
  role: 'User' as const,
  createdAt: '2026-11-23T10:00:00Z',
};

export function wallet(
  id: string,
  name: string,
  role: WalletSummary['role'] = 'Owner',
): WalletSummary {
  return { id: id as WalletId, name, role };
}

/** The zones the fake server supports; a few of each kind are enough for tests. */
export const defaultZones: ZoneList = {
  zones: [
    'Africa/Cairo',
    'America/New_York',
    'Asia/Tokyo',
    'Etc/UTC',
    'Europe/Kyiv',
    'Europe/Lisbon',
    'Europe/London',
    'Europe/Warsaw',
  ],
  links: { 'Europe/Kiev': 'Europe/Kyiv', UTC: 'Etc/UTC', 'US/Eastern': 'America/New_York' },
};

export function fakeState(overrides: Partial<FakeState> = {}): FakeState {
  return {
    session: { user: john, walletId: null, expiresAt: '2026-11-23T18:00:00Z' },
    wallets: [],
    registrationEnabled: true,
    calls: [],
    pageSize: 50,
    ...overrides,
    assets: (overrides.assets ?? []).map((a) => ({ ...a })),
    folders: (overrides.folders ?? []).map((f) => ({ ...f })),
    accounts: (overrides.accounts ?? []).map((a) => ({ ...a })),
    walletAssets: (overrides.walletAssets ?? []).map((w) => ({ ...w })),
    subjects: (overrides.subjects ?? []).map((s) => ({ ...s })),
    icons: (overrides.icons ?? []).map((i) => ({ ...i })),
    deposits: (overrides.deposits ?? []).map((d) => ({ ...d })),
    schedules: { ...(overrides.schedules ?? {}) },
    holdings: (overrides.holdings ?? []).map((h) => ({ ...h })),
    holdingSchedules: { ...(overrides.holdingSchedules ?? {}) },
    bondTerms: (overrides.bondTerms ?? []).map((t) => ({ ...t })),
    distributions: (overrides.distributions ?? []).map((d) => ({ ...d })),
    lookups: (overrides.lookups ?? []).map((l) => ({ ...l })),
    mappers: (overrides.mappers ?? []).map((m) => ({ ...m })),
    previews: [],
    entries: (overrides.entries ?? []).map((e) => ({ ...e })),
    history: [...(overrides.history ?? [])],
    accessTokens: (overrides.accessTokens ?? []).map((t) => ({ ...t })),
    displayAsset: overrides.displayAsset ?? null,
    zone: overrides.zone ?? 'Europe/Kyiv',
    zoneList: overrides.zoneList ?? defaultZones,
    createdZones: [],
    prices: (overrides.prices ?? []).map((p) => ({ ...p })),
    valuation: overrides.valuation ?? null,
    dashboards: (overrides.dashboards ?? []).map((d) => ({ ...d })),
  };
}

let nextAsset = 1000;

/** An asset for the fake catalogue; global unless `scope` says otherwise. */
export function asset(
  ticker: string,
  name: string,
  type: AssetType = 'Fiat',
  more: Partial<AssetView> = {},
): AssetView {
  return {
    id: String(nextAsset++) as AssetId,
    scope: 'Global',
    type,
    ticker,
    name,
    identifiers: {},
    isActive: true,
    ...more,
  };
}

const fail = (status: number, error: string, details: object = {}) =>
  throwError(() => new HttpErrorResponse({ status, error: { error, message: error, details } }));

/** Answers the generated client's requests from `state`; the password "right password" is the only correct one,
 * and signing in as "olena" switches to a second user (the test sets `wallets` to hers). */
export function fakeApi(state: FakeState): HttpInterceptorFn {
  return (req) => {
    const key = `${req.method} ${req.url}`;
    state.calls.push(key);
    const ok = <T>(body: T, status = 200) => of(new HttpResponse({ status, body }));
    const body = req.body as Record<string, string> | null;
    const enter = /^POST \/api\/wallets\/([^/]+)\/enter$/.exec(key);

    if (state.failing?.includes(key)) return fail(500, 'InternalError');
    if (state.offline?.includes(key)) return throwError(() => new HttpErrorResponse({ status: 0 }));
    if (key === 'GET /version') return ok({ version: '1.2.3' });
    if (key === 'GET /api/auth/options')
      return ok({ registrationEnabled: state.registrationEnabled, rememberMeDays: 30 });
    if (key === 'GET /api/auth/session')
      return state.session ? ok(state.session) : fail(401, 'NoToken');
    if (key === 'POST /api/auth/sign-in') {
      if (body?.['password'] !== 'right password') return fail(403, 'InvalidCredentials');
      const user = body['username'] === olena.username ? olena : john;
      state.session = { user, walletId: null, expiresAt: '2026-11-23T18:00:00Z' };
      return ok(state.session);
    }
    if (key === 'POST /api/auth/register') {
      if (!state.registrationEnabled) return fail(403, 'RegistrationClosed');
      if (body?.['username'] === 'taken') return fail(409, 'UsernameTaken', { username: 'taken' });
      if ((body?.['username'] ?? '').length < 3)
        return fail(400, 'ValidationFailed', {
          fields: [{ field: 'username', rule: { kind: 'minLength', minLength: 3 } }],
        });
      state.session = {
        user: { ...john, displayName: body?.['displayName'] ?? '' },
        walletId: null,
        expiresAt: '2026-11-23T18:00:00Z',
      };
      return ok(state.session, 201);
    }
    if (key === 'POST /api/auth/sign-out') {
      state.session = null;
      return ok(null, 204);
    }
    if (!state.session) return fail(401, 'NoToken');
    if (key === 'GET /api/wallets') return ok([...state.wallets]);
    if (key === 'GET /api/zones') return ok(state.zoneList);
    if (key === 'POST /api/wallets/current/invites') {
      const current = state.wallets.find((w) => w.id === state.session?.walletId);
      if (!current) return fail(401, 'WalletContextRequired');
      const code = state.nextInviteCode ?? 'K7MPQ2RTX9AB';
      (state.invites ??= []).push({ code, wallet: current });
      return ok({ code, validTo: new Date(Date.now() + 24 * 3600 * 1000).toISOString() }, 201);
    }
    if (key === 'POST /api/wallets/join') {
      const code = String(body?.['code'] ?? '')
        .replace(/[\s-]/g, '')
        .toUpperCase();
      const rule = !code
        ? { kind: 'required' }
        : code.length < 12
          ? { kind: 'minLength', minLength: 12 }
          : code.length > 12
            ? { kind: 'maxLength', maxLength: 12 }
            : /^[A-HJ-NP-Z2-9]{12}$/.test(code)
              ? null
              : { kind: 'pattern', format: 'inviteCode' };
      if (rule) return fail(400, 'ValidationFailed', { fields: [{ field: 'code', rule }] });
      const invite = state.invites?.find((i) => i.code === code);
      if (!invite) return fail(404, 'InviteNotFound');
      if (invite.expired) return fail(403, 'InviteExpired');
      if (state.wallets.some((w) => w.id === invite.wallet.id))
        return fail(409, 'AlreadyWalletMember', { wallet: invite.wallet.id });
      state.invites = state.invites?.filter((i) => i !== invite);
      state.wallets.push({ ...invite.wallet, role: 'Member' });
      state.session = { ...state.session, walletId: invite.wallet.id };
      return ok({
        id: invite.wallet.id,
        name: invite.wallet.name,
        zone: state.zone,
        displayAsset: state.displayAsset,
        createdBy: olena.id,
        createdAt: '2026-11-23T10:00:00Z',
      });
    }
    if (key === 'POST /api/wallets') {
      const name = (body?.['name'] ?? '').trim();
      if (!name)
        return fail(400, 'ValidationFailed', {
          fields: [{ field: 'name', rule: { kind: 'required' } }],
        });
      const zone = String(body?.['zone'] ?? '');
      if (!state.zoneList.zones.includes(zone))
        return fail(400, 'ValidationFailed', {
          fields: [{ field: 'zone', rule: { kind: 'pattern', format: 'zone' } }],
        });
      state.createdZones.push(zone);
      state.zone = zone;
      const created = wallet(String(100 + state.wallets.length), name);
      state.wallets.push(created);
      state.session = { ...state.session, walletId: created.id };
      return ok(
        { id: created.id, name, zone, createdBy: john.id, createdAt: '2026-11-23T10:00:00Z' },
        201,
      );
    }
    if (enter) {
      const found = state.wallets.find((w) => w.id === enter[1]);
      if (!found) return fail(404, 'WalletNotFound', { id: enter[1] });
      state.session = { ...state.session, walletId: found.id };
      return ok({
        id: found.id,
        name: found.name,
        zone: state.zone,
        displayAsset: state.displayAsset,
        createdBy: john.id,
        createdAt: '2026-11-23T10:00:00Z',
      });
    }
    if (key === 'GET /api/wallets/current' || key === 'PUT /api/wallets/current') {
      const current = state.wallets.find((w) => w.id === state.session?.walletId);
      if (!current) return fail(404, 'WalletNotFound', { id: state.session?.walletId ?? '' });
      if (key.startsWith('PUT')) {
        const name = String(body?.['name'] ?? '').trim();
        if (current.role !== 'Owner' && name && name !== current.name)
          return fail(403, 'NotWalletOwner');
        const zone = String(body?.['zone'] ?? '');
        const violations: { field: string; rule: object }[] = [];
        if (!name) violations.push({ field: 'name', rule: { kind: 'required' } });
        if (!state.zoneList.zones.includes(zone))
          violations.push({ field: 'zone', rule: { kind: 'pattern', format: 'zone' } });
        if (violations.length) return fail(400, 'ValidationFailed', { fields: violations });
        const asked = (body?.['displayAsset'] as AssetId | null | undefined) ?? null;
        const enabled = state.walletAssets.find((w) => w.asset.id === asked);
        if (asked && !enabled?.isActive)
          return fail(409, 'DisplayAssetNotEnabled', { asset: asked });
        state.displayAsset = asked;
        state.zone = zone;
        state.wallets[state.wallets.indexOf(current)] = { ...current, name };
      }
      const named = state.wallets.find((w) => w.id === current.id) ?? current;
      return ok({
        id: current.id,
        name: named.name,
        zone: state.zone,
        displayAsset: state.displayAsset,
        createdBy: john.id,
        createdAt: '2026-11-23T10:00:00Z',
      });
    }
    const tokensReply = accessTokensApi(state, key, body);
    if (tokensReply) return tokensReply;
    const usersReply = usersApi(state, key, body);
    if (usersReply) return usersReply;
    const iconsReply = iconsApi(state, req, key, body);
    if (iconsReply) return iconsReply;
    const bondsReply = bondsApi(state, key, body);
    if (bondsReply) return bondsReply;
    const distributionsReply = distributionsApi(state, key, body);
    if (distributionsReply) return distributionsReply;
    const assets = assetsApi(state, req, key, body);
    if (assets) return assets;
    const folderReply = foldersApi(state, req, key, body);
    if (folderReply) return folderReply;
    const accountReply = accountsApi(state, key, body);
    if (accountReply) return accountReply;
    const walletAssetReply = walletAssetsApi(state, key, body);
    if (walletAssetReply) return walletAssetReply;
    const subjectsReply = subjectsApi(state, req, key, body);
    if (subjectsReply) return subjectsReply;
    const depositsReply = depositsApi(state, req, key, body);
    if (depositsReply) return depositsReply;
    const holdingsReply = holdingsApi(state, req, key, body);
    if (holdingsReply) return holdingsReply;
    const importsReply = sourcesApi(state, req, key) ?? importsApi(state, req, key);
    if (importsReply) return importsReply;
    const tagsReply = tagsApi(state, req, key);
    if (tagsReply) return tagsReply;
    const unsortedReply = unsortedApi(state, req, key, body);
    if (unsortedReply) return unsortedReply;
    const entriesReply = entriesApi(state, req, key, body);
    if (entriesReply) return entriesReply;
    const analyticsReply = analyticsApi(state, req, key);
    if (analyticsReply) return analyticsReply;
    const jobsReply = priceJobsApi(state, req, key, body);
    if (jobsReply) return jobsReply;
    const dashboardsReply = dashboardsApi(state, key, req.body);
    if (dashboardsReply) return dashboardsReply;
    const pricesReply = pricesApi(state, req, key, body);
    if (pricesReply) return pricesReply;
    return fail(404, 'RouteNotFound');
  };
}

type AssetBody = Record<string, unknown> | null;

/** The asset and admin endpoints; undefined for any other request. */
function assetsApi(
  state: FakeState,
  req: HttpRequest<unknown>,
  key: string,
  body: AssetBody,
): Observable<HttpEvent<unknown>> | undefined {
  const ok = <T>(value: T, status = 200) => of(new HttpResponse({ status, body: value }));
  const one = /^(GET|PUT) \/api\/(admin\/)?assets\/([^/]+)$/.exec(key);
  const isAdmin = state.session?.user.role === 'Admin';
  const admin = key.includes('/api/admin/');
  if (!/^(GET|POST|PUT) \/api\/(admin\/)?assets/.test(key)) return undefined;
  if (admin && !isAdmin) return fail(403, 'AdminRequired');

  if (key === 'GET /api/assets' || key === 'GET /api/admin/assets') {
    const q = (req.params.get('q') ?? '').toLowerCase();
    const types = req.params.getAll('type') ?? [];
    const scope = req.params.get('scope');
    const retired = req.params.get('includeRetired') === 'true';
    const rows = state.assets.filter(
      (a) =>
        (!admin || a.scope === 'Global') &&
        (retired || a.isActive) &&
        (types.length === 0 || types.includes(a.type)) &&
        (!scope || a.scope === scope) &&
        (q === '' ||
          [a.ticker, a.name, ...Object.values(a.identifiers)].some((t) =>
            t.toLowerCase().includes(q),
          )),
    );
    const from = Number(req.params.get('cursor') ?? 0);
    const items = rows.slice(from, from + state.pageSize);
    const end = from + state.pageSize;
    return ok({
      items,
      next: end < rows.length ? String(end) : null,
      prev: from > 0 ? String(Math.max(0, from - state.pageSize)) : null,
    });
  }
  if (one) {
    const found = state.assets.find((a) => a.id === one[3]);
    if (!found || (admin && found.scope !== 'Global'))
      return fail(404, 'AssetNotFound', { id: one[3] });
    if (one[1] === 'GET') return ok(found);
    if (!admin && found.scope === 'Global')
      return fail(403, 'GlobalAssetReadOnly', { id: found.id });
    const invalid = invalidAsset(body);
    if (invalid) return invalid;
    const update = body as unknown as AssetUpdate;
    if (admin && update.type !== found.type) return fail(409, 'AssetTypeLocked', { id: found.id });
    const usedByBonds =
      (found.type === 'Bond' &&
        update.type !== 'Bond' &&
        (state.bondTerms ?? []).some((t) => t.asset === found.id)) ||
      (update.type === 'Bond' && (state.bondTerms ?? []).some((t) => t.faceAsset === found.id));
    const usedByDistributions =
      (state.distributions ?? []).some((d) => d.asset === found.id) && update.type !== found.type;
    if (usedByBonds || usedByDistributions) return fail(409, 'AssetTypeLocked', { id: found.id });
    const missing = unknownAssetIcon(state, update.icon, admin);
    if (missing) return missing;
    const taken = admin ? takenIdentifier(state, update.identifiers, found.id) : null;
    if (taken) return taken;
    Object.assign(found, update, {
      identifiers: toMap(update.identifiers),
      icon: update.icon ?? null,
    });
    return ok(found);
  }
  if (key === 'POST /api/assets' || key === 'POST /api/admin/assets') {
    const invalid = invalidAsset(body);
    if (invalid) return invalid;
    const data = body as unknown as AssetUpdate;
    const missing = unknownAssetIcon(state, data.icon, admin);
    if (missing) return missing;
    const taken = admin ? takenIdentifier(state, data.identifiers, null) : null;
    if (taken) return taken;
    if (!admin && state.walletAssets.length >= (state.walletAssetLimit ?? 500))
      return fail(409, 'WalletAssetLimitReached', { limit: 500 });
    const created = asset(data.ticker, data.name, data.type as AssetType, {
      scope: admin ? 'Global' : 'Wallet',
      symbol: data.symbol,
      scale: data.scale,
      icon: data.icon ?? null,
      identifiers: toMap(data.identifiers),
    });
    state.assets.push(created);
    if (!admin)
      state.walletAssets.push({
        asset: created,
        folder: null,
        idx: leavesIn(state.walletAssets, walletAssetPlacing, null).length,
        isActive: true,
      });
    return ok(created, 201);
  }
  return undefined;
}

/** `IconNotFound` for an icon the asset's scope cannot see: a global asset sees global icons only. */
function unknownAssetIcon(state: FakeState, icon: string | null | undefined, global: boolean) {
  if (!icon) return null;
  const found = (state.icons ?? []).find((i) => i.id === icon);
  return found && (!global || found.scope === 'Global')
    ? null
    : fail(404, 'IconNotFound', { id: icon });
}

/** The server's refusals the client does not make itself: the name «Rejected» and the identifier value «rejected». */
function invalidAsset(body: AssetBody): Observable<never> | null {
  const identifiers = ((body?.['identifiers'] as AssetIdentifier[] | undefined) ?? []).map(
    (i) => i.value,
  );
  const fields = [
    ...(body?.['name'] === 'Rejected'
      ? [{ field: 'name', rule: { kind: 'maxLength', maxLength: 64 } }]
      : []),
    ...identifiers.flatMap((v, i) =>
      v === 'rejected'
        ? [{ field: `identifiers[${i}].value`, rule: { kind: 'maxLength', maxLength: 128 } }]
        : [],
    ),
  ];
  return fields.length ? fail(400, 'ValidationFailed', { fields }) : null;
}

const toMap = (list: readonly AssetIdentifier[]) =>
  Object.fromEntries(list.map((i) => [i.key, i.value]));

function takenIdentifier(
  state: FakeState,
  identifiers: readonly AssetIdentifier[],
  except: AssetId | null,
): Observable<never> | null {
  for (const { key, value } of identifiers) {
    const holder = state.assets.find(
      (a) => a.scope === 'Global' && a.id !== except && a.identifiers[key] === value,
    );
    if (holder) return fail(409, 'AssetIdentifierTaken', { key, value });
  }
  return null;
}

let nextFolder = 5000;

/** A folder for the fake wallet; `folders(...)` numbers a list of them. */
export function folder(
  name: string,
  parent: FolderView | null = null,
  more: Partial<FolderView> = {},
): FolderView {
  return {
    id: String(nextFolder++) as FolderId,
    kind: 'Accounts',
    parent: parent?.id ?? null,
    name,
    idx: 0,
    ...more,
  };
}

/** Folders in the given order, numbered among their siblings like the server does. */
export function folders(...list: FolderView[]): FolderView[] {
  const seen = new Map<string, number>();
  return list.map((f) => {
    const key = `${f.kind}/${f.parent ?? ''}`;
    const idx = seen.get(key) ?? 0;
    seen.set(key, idx + 1);
    return { ...f, idx };
  });
}

/** The folder endpoints with the server's rules: sibling names are unique without case, 5 levels, 500 folders. */
function foldersApi(
  state: FakeState,
  req: HttpRequest<unknown>,
  key: string,
  body: AssetBody,
): Observable<HttpEvent<unknown>> | undefined {
  const ok = <T>(value: T, status = 200) => of(new HttpResponse({ status, body: value }));
  const one = /^(PUT|DELETE|POST) \/api\/folders\/([^/]+)(\/move)?$/.exec(key);
  if (key !== 'GET /api/folders' && key !== 'POST /api/folders' && !one) return undefined;
  const tree = (kind: FolderKind) => new FolderTree(state.folders.filter((f) => f.kind === kind));
  const apply = (kind: FolderKind, next: FolderTree) => {
    state.folders = [...state.folders.filter((f) => f.kind !== kind), ...next.ordered()];
  };
  const taken = (kind: FolderKind, parent: string | null, name: string, except?: string) =>
    state.folders.some(
      (f) =>
        f.kind === kind &&
        (f.parent ?? null) === parent &&
        f.id !== except &&
        f.name.toLowerCase() === name.toLowerCase(),
    );
  const invalidName = (name: string) =>
    name.length === 0 || name.length > 64
      ? fail(400, 'ValidationFailed', {
          fields: [
            {
              field: 'name',
              rule: name ? { kind: 'maxLength', maxLength: 64 } : { kind: 'required' },
            },
          ],
        })
      : null;

  if (key === 'GET /api/folders') {
    return ok(tree((req.params.get('kind') ?? 'Accounts') as FolderKind).ordered());
  }
  if (key === 'POST /api/folders') {
    const kind = (body?.['kind'] as FolderKind | undefined) ?? 'Accounts';
    const name = String(body?.['name'] ?? '').trim();
    const parent = (body?.['parent'] as FolderId | null | undefined) ?? null;
    const bad = invalidName(name);
    if (bad) return bad;
    const t = tree(kind);
    if (parent && !t.get(parent)) return fail(404, 'ParentFolderNotFound', { parent });
    if (t.size >= 500) return fail(409, 'FolderLimitReached', { limit: 500 });
    if (parent && t.depthOf(parent) >= 5) return fail(409, 'FolderTooDeep', { maxDepth: 5 });
    if (taken(kind, parent, name)) return fail(409, 'FolderNameTaken', { name });
    const created = folder(name, null, { kind, parent, idx: t.children(parent).length });
    state.folders.push(created);
    return ok(created, 201);
  }
  const [, method, id, move] = one ?? [];
  const found = state.folders.find((f) => f.id === id);
  if (!found) return fail(404, 'FolderNotFound', { id });
  const t = tree(found.kind);
  if (method === 'PUT') {
    const name = String(body?.['name'] ?? '').trim();
    const bad = invalidName(name);
    if (bad) return bad;
    if (taken(found.kind, found.parent ?? null, name, id))
      return fail(409, 'FolderNameTaken', { name });
    Object.assign(found, { name });
    return ok(found);
  }
  if (method === 'DELETE') {
    if (
      t.children(found.id).length ||
      state.walletAssets.some((w) => w.folder === found.id) ||
      state.subjects.some((s) => s.folder === found.id)
    )
      return fail(409, 'FolderNotEmpty', { id });
    apply(found.kind, t.removed(found.id));
    return ok(null, 204);
  }
  if (move) {
    const parent = (body?.['parent'] as FolderId | null | undefined) ?? null;
    if (parent && !t.get(parent)) return fail(404, 'ParentFolderNotFound', { parent });
    if (parent && t.subtree(found.id).some((f) => f.id === parent))
      return fail(409, 'FolderCycle', { id, parent });
    if ((parent ? t.depthOf(parent) : 0) + t.heightOf(found.id) > 5)
      return fail(409, 'FolderTooDeep', { maxDepth: 5 });
    if (taken(found.kind, parent, found.name, id))
      return fail(409, 'FolderNameTaken', { name: found.name });
    apply(found.kind, t.moved(found.id, parent, Number(body?.['index'] ?? 0)));
    return ok(state.folders.find((f) => f.id === id));
  }
  return undefined;
}

let nextAccount = 8000;

/** An account for the fake wallet; `accounts(...)` numbers a list of them. Its tree follows its type. */
export function account(
  name: string,
  type: AccountType = 'Asset',
  more: Partial<AccountView> = {},
): AccountView {
  return {
    id: String(nextAccount++) as AccountId,
    type,
    folder: null,
    name,
    supportedAssets: [],
    tags: [],
    idx: 0,
    isActive: true,
    ...more,
  };
}

/** The accounts in the given order, numbered among the accounts of their folder like the server does. */
export function accounts(...list: AccountView[]): AccountView[] {
  const seen = new Map<string, number>();
  return list.map((a) => {
    const key = `${treeOf(a.type)}/${a.folder ?? ''}`;
    const idx = seen.get(key) ?? 0;
    seen.set(key, idx + 1);
    return { ...a, idx };
  });
}

/** The three system accounts every new wallet has. */
export function systemAccounts(): AccountView[] {
  return (['Conversion', 'Opening', 'Unsorted'] as AccountRole[]).map((role) =>
    account(role, 'Equity', { role, folder: null }),
  );
}

/** The account endpoints with the server's rules: names are unique within a tree without case (retired included), folders are of the tree. */
function accountsApi(
  state: FakeState,
  key: string,
  body: AssetBody,
): Observable<HttpEvent<unknown>> | undefined {
  const ok = <T>(value: T, status = 200) => of(new HttpResponse({ status, body: value }));
  const one = /^(PUT|POST) \/api\/accounts\/([^/]+)(\/move|\/retire|\/reactivate)?$/.exec(key);
  if (key !== 'GET /api/accounts' && key !== 'POST /api/accounts' && !one) return undefined;

  const usable = (ids: readonly string[], except: readonly string[] = []) =>
    ids.find((id) => {
      const found = state.assets.find((a) => a.id === id);
      return !found || (!found.isActive && !except.includes(id));
    });
  const folderOk = (type: AccountType, folder: string | null) =>
    folder === null || state.folders.some((f) => f.id === folder && f.kind === treeOf(type));
  const taken = (type: AccountType, name: string, except?: string) =>
    state.accounts.some(
      (a) =>
        !a.role &&
        a.id !== except &&
        treeOf(a.type) === treeOf(type) &&
        a.name.toLowerCase() === name.toLowerCase(),
    );
  const invalidName = (name: string) =>
    name.length === 0 || name.length > 64
      ? fail(400, 'ValidationFailed', {
          fields: [
            {
              field: 'name',
              rule: name ? { kind: 'maxLength', maxLength: 64 } : { kind: 'required' },
            },
          ],
        })
      : null;
  const fields = () => ({
    name: String(body?.['name'] ?? '').trim(),
    folder: (body?.['folder'] as FolderId | null | undefined) ?? null,
    supportedAssets: ((body?.['supportedAssets'] as AssetId[] | undefined) ?? []) as AssetId[],
    tags: ((body?.['tags'] as { key: string; value: string }[] | undefined) ?? []).map((t) => ({
      ...t,
    })),
    icon: (body?.['icon'] as string | null | undefined) ?? null,
  });

  if (key === 'GET /api/accounts') return ok([...state.accounts]);
  if (key === 'POST /api/accounts') {
    const type = body?.['type'] as AccountType;
    const f = fields();
    const bad = invalidName(f.name);
    if (bad) return bad;
    const noIcon = unknownIcon(state, f.icon);
    if (noIcon) return noIcon;
    if (!folderOk(type, f.folder)) return fail(404, 'AccountFolderNotFound', { folder: f.folder });
    const missing = usable(f.supportedAssets);
    if (missing) return fail(404, 'SupportedAssetNotFound', { asset: missing });
    if (taken(type, f.name)) return fail(409, 'AccountNameTaken', { name: f.name });
    const created = account(f.name, type, {
      folder: f.folder,
      supportedAssets: f.supportedAssets,
      tags: f.tags,
      icon: f.icon,
      idx: inFolder(state.accounts, treeOf(type), f.folder).length,
    });
    state.accounts = [...state.accounts, created];
    return ok(created, 201);
  }
  const [, method, id, action] = one ?? [];
  const found = state.accounts.find((a) => a.id === id);
  if (!found) return fail(404, 'AccountNotFound', { id });
  if (found.role) return fail(409, 'SystemAccountReadOnly', { id });
  if (method === 'PUT') {
    const f = fields();
    const bad = invalidName(f.name);
    if (bad) return bad;
    const noIcon = unknownIcon(state, f.icon);
    if (noIcon) return noIcon;
    if (!folderOk(found.type, f.folder))
      return fail(404, 'AccountFolderNotFound', { folder: f.folder });
    const missing = usable(f.supportedAssets, found.supportedAssets);
    if (missing) return fail(404, 'SupportedAssetNotFound', { asset: missing });
    if (taken(found.type, f.name, found.id)) return fail(409, 'AccountNameTaken', { name: f.name });
    const changed = {
      ...found,
      name: f.name,
      supportedAssets: f.supportedAssets,
      tags: f.tags,
      icon: f.icon,
    };
    const next = state.accounts.map((a) => (a.id === found.id ? changed : a));
    state.accounts =
      (found.folder ?? null) === f.folder
        ? next
        : [...placed(next, changed, f.folder, Number.MAX_SAFE_INTEGER)];
    return ok(state.accounts.find((a) => a.id === id));
  }
  if (action === '/move') {
    const folder = (body?.['folder'] as FolderId | null | undefined) ?? null;
    if (!folderOk(found.type, folder)) return fail(404, 'AccountFolderNotFound', { folder });
    state.accounts = [...placed(state.accounts, found, folder, Number(body?.['index'] ?? 0))];
    return ok(state.accounts.find((a) => a.id === id));
  }
  const active = action === '/reactivate';
  state.accounts = state.accounts.map((a) => (a.id === id ? { ...a, isActive: active } : a));
  return ok(state.accounts.find((a) => a.id === id));
}

/** A wallet asset for the fake wallet; `walletAssets(...)` numbers a list of them. */
export function walletAsset(
  asset: AssetView,
  more: Partial<WalletAssetView> = {},
): WalletAssetView {
  return { asset, folder: null, idx: 0, isActive: true, ...more };
}

/** The wallet assets in the given order, numbered among the assets of their folder like the server does. */
export function walletAssets(...list: WalletAssetView[]): WalletAssetView[] {
  const seen = new Map<string, number>();
  return list.map((w) => {
    const key = w.folder ?? '';
    const idx = seen.get(key) ?? 0;
    seen.set(key, idx + 1);
    return { ...w, idx };
  });
}

/** The wallet asset endpoints with the server's rules: active global or own assets, the reporting currency cannot be disabled, 500 assets. */
function walletAssetsApi(
  state: FakeState,
  key: string,
  body: AssetBody,
): Observable<HttpEvent<unknown>> | undefined {
  const ok = <T>(value: T, status = 200) => of(new HttpResponse({ status, body: value }));
  const one = /^(PUT|POST) \/api\/wallet-assets\/([^/]+)(\/move|\/disable)?$/.exec(key);
  if (key !== 'GET /api/wallet-assets' && key !== 'POST /api/wallet-assets' && !one)
    return undefined;
  const folderOk = (folder: string | null) =>
    folder === null || state.folders.some((f) => f.id === folder && f.kind === 'Assets');
  /** A wallet asset with the catalogue asset as it is now, as the server's join gives it. */
  const current = (w: WalletAssetView): WalletAssetView => ({
    ...w,
    asset: state.assets.find((a) => a.id === w.asset.id) ?? w.asset,
  });
  const view = (id: string) => state.walletAssets.find((w) => w.asset.id === id);
  const topFirst = (w: WalletAssetView) => (w.folder ? 1 : 0);

  if (key === 'GET /api/wallet-assets')
    return ok(
      [...state.walletAssets]
        .sort((a, b) => topFirst(a) - topFirst(b) || a.idx - b.idx)
        .map(current),
    );
  if (key === 'POST /api/wallet-assets') {
    const id = String(body?.['asset'] ?? '');
    const found = state.assets.find((a) => a.id === id);
    if (!found || !found.isActive) return fail(404, 'AssetNotFound', { id });
    const existing = view(id);
    if (existing) {
      const enabled = { ...existing, isActive: true };
      state.walletAssets = state.walletAssets.map((w) => (w.asset.id === id ? enabled : w));
      return ok(enabled);
    }
    if (state.walletAssets.length >= (state.walletAssetLimit ?? 500))
      return fail(409, 'WalletAssetLimitReached', { limit: 500 });
    const created = walletAsset(found, {
      idx: leavesIn(state.walletAssets, walletAssetPlacing, null).length,
    });
    state.walletAssets = [...state.walletAssets, created];
    return ok(created);
  }
  const [, , id = '', action] = one ?? [];
  const found = view(id);
  if (!found) return fail(404, 'WalletAssetNotFound', { asset: id });
  if (action === '/disable') {
    if (state.displayAsset === id) return fail(409, 'DisplayAssetCannotBeDisabled', { asset: id });
    const disabled = { ...found, isActive: false };
    state.walletAssets = state.walletAssets.map((w) => (w.asset.id === id ? disabled : w));
    return ok(disabled);
  }
  const folder = (body?.['folder'] as FolderId | null | undefined) ?? null;
  if (!folderOk(folder)) return fail(404, 'WalletAssetFolderNotFound', { folder });
  if (action === '/move') {
    state.walletAssets = [
      ...placedLeaf(
        state.walletAssets,
        found,
        folder,
        Number(body?.['index'] ?? 0),
        walletAssetPlacing,
      ),
    ];
    return ok(current(view(id) ?? found));
  }
  const name = String(body?.['displayName'] ?? '').trim();
  if (name.length > 64)
    return fail(400, 'ValidationFailed', {
      fields: [{ field: 'displayName', rule: { kind: 'maxLength', maxLength: 64 } }],
    });
  const noIcon = unknownIcon(state, body?.['icon'] as string | null | undefined);
  if (noIcon) return noIcon;
  const changed = {
    ...found,
    displayName: name || null,
    icon: (body?.['icon'] as string | null | undefined) ?? null,
  };
  const next = state.walletAssets.map((w) => (w.asset.id === id ? changed : w));
  state.walletAssets =
    (found.folder ?? null) === folder
      ? next
      : [...placedLeaf(next, changed, folder, Number.MAX_SAFE_INTEGER, walletAssetPlacing)];
  return ok(current(view(id) ?? found));
}
