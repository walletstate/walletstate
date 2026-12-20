import {
  HttpErrorResponse,
  type HttpEvent,
  HttpResponse,
  type HttpRequest,
} from '@angular/common/http';
import { type Observable, delay, of, throwError } from 'rxjs';

import type {
  AccountId,
  AccountView,
  AssetId,
  EntryId,
  EntryKind,
  EntryVersionView,
  SubjectId,
  EntryView,
  PostingView,
  RegisterRowView,
  SubjectView,
  Tag,
} from '../app/api/generated';
import { addAmounts, negateAmount, signOf, sumAmounts } from '../app/core/entries/decimal';
import type { SimpleValues } from '../app/core/entries/entry-shape';
import { type TagFilterValue, hasTag, parseTagFilter } from '../app/core/tags/tag-filter';
import type { FakeState } from './fake-api';

/** A deleted entry or a superseded version, as the history endpoint lists it. */
export interface FakeVersion {
  readonly entry: EntryId;
  readonly view: EntryVersionView;
}

let nextEntry = 5000;

/** An entry for the fake wallet; postings are `[account, asset, amount]`. */
export function entry(
  postings: readonly (readonly [AccountView, AssetId, string, SubjectView?])[],
  more: Partial<EntryView> = {},
): EntryView {
  return {
    id: String(nextEntry++) as EntryId,
    version: 1,
    datetime: '2026-11-26T12:00:00Z',
    description: null,
    kind: null,
    tags: [],
    updatedBy: '1' as EntryView['updatedBy'],
    updatedAt: '2026-11-26T12:00:00Z',
    postings: postings.map(([a, asset, amount, s]) => ({
      account: a.id,
      asset,
      amount,
      subject: s?.id ?? null,
      tags: [],
    })),
    ...more,
  };
}

const fail = (status: number, error: string, details: object = {}) =>
  throwError(() => new HttpErrorResponse({ status, error: { error, message: error, details } }));

type Body = Record<string, unknown> | null;
type Reply = Observable<HttpEvent<unknown>> | undefined;

interface PostingBody {
  account: AccountId;
  asset: AssetId;
  amount: string;
  subject?: SubjectId | null;
  tags?: Tag[];
}

/**
 * The ledger filter a list request carries, with the server's matching for what the screens use: search, kinds, accounts,
 * categories, assets, subjects, folders (with their sub-folders), tags and the amount; periods are not modelled.
 */
export function ledgerFilterOf(state: FakeState, req: HttpRequest<unknown>) {
  const all = (name: string) => req.params.getAll(name) ?? [];
  const q = req.params.get('q')?.toLowerCase() ?? null;
  const tags = all('tag')
    .map(parseTagFilter)
    .filter((t): t is TagFilterValue => t !== null);
  const kinds = all('kind');
  const folders = all('folder');
  const below = (ids: readonly string[]): Set<string> => {
    const found = new Set(ids);
    for (let grew = true; grew;) {
      grew = false;
      for (const f of state.folders)
        if (f.parent && found.has(f.parent) && !found.has(f.id)) {
          found.add(f.id);
          grew = true;
        }
    }
    return found;
  };
  /** The items in the folders of these kinds (and their sub-folders), plus the ids given. */
  const dimension = (
    ids: string[],
    folderKinds: readonly string[],
    items: readonly { id: string; folder?: string | null }[],
  ) => {
    const roots = state.folders.filter(
      (f) => folders.includes(f.id) && folderKinds.includes(f.kind),
    );
    if (ids.length === 0 && roots.length === 0 && !folders.some((f) => !known.has(f))) return null;
    const inside = below(roots.map((f) => f.id));
    return new Set([
      ...ids,
      ...items.filter((i) => i.folder && inside.has(i.folder)).map((i) => i.id),
    ]);
  };
  const known = new Set(state.folders.map((f) => f.id as string));
  const accountsOf = (types: readonly string[]) =>
    state.accounts.filter((a) => types.includes(a.type));
  const accounts = dimension(
    all('account'),
    ['Accounts'],
    accountsOf(['Asset', 'Liability', 'Equity']),
  );
  const categories = dimension(
    all('category'),
    ['Income', 'Expense'],
    accountsOf(['Income', 'Expense']),
  );
  const assets = dimension(
    all('asset'),
    ['Assets'],
    state.walletAssets.map((w) => ({ id: w.asset.id, folder: w.folder })),
  );
  const subjects = dimension(all('subject'), ['Subjects'], state.subjects);
  const min = req.params.get('amountMin');
  const max = req.params.get('amountMax');
  const absolute = (amount: string) => (amount.startsWith('-') ? amount.slice(1) : amount);
  const within = (amount: string) =>
    (min === null || signOf(addAmounts(absolute(amount), negateAmount(min))) >= 0) &&
    (max === null || signOf(addAmounts(max, negateAmount(absolute(amount)))) >= 0);
  /** An entry matches when it meets every dimension it sets; a register row also meets asset and amount itself. */
  const entryMatches = (e: EntryView): boolean =>
    (q === null || (e.description ?? '').toLowerCase().includes(q)) &&
    (kinds.length === 0 || kinds.includes(e.kind ?? 'Other')) &&
    (accounts === null || e.postings.some((p) => accounts.has(p.account))) &&
    (categories === null || e.postings.some((p) => categories.has(p.account))) &&
    (assets === null || e.postings.some((p) => assets.has(p.asset))) &&
    (subjects === null || e.postings.some((p) => !!p.subject && subjects.has(p.subject))) &&
    (tags.length === 0 ||
      tags.some((t) => hasTag(e.tags, t) || e.postings.some((p) => hasTag(p.tags, t)))) &&
    (min === null && max === null
      ? true
      : e.postings.some((p) => (assets === null || assets.has(p.asset)) && within(p.amount)));
  const rowMatches = (p: { asset: string; amount: string }): boolean =>
    (assets === null || assets.has(p.asset)) &&
    ((min === null && max === null) || within(p.amount));
  return { entryMatches, rowMatches, categories };
}

const byNewest = (a: EntryView, b: EntryView) =>
  Date.parse(b.datetime) - Date.parse(a.datetime) || Number(b.id) - Number(a.id);

function imbalances(postings: readonly { asset: AssetId; amount: string }[]) {
  const assets = [...new Set(postings.map((p) => p.asset))];
  return assets
    .map((asset) => ({
      asset,
      sum: sumAmounts(postings.filter((p) => p.asset === asset).map((p) => p.amount)),
    }))
    .filter((s) => signOf(s.sum) !== 0);
}

function simplePostings(form: SimpleValues, conversion: AccountId): PostingBody[] {
  const subject = form.subject ?? null;
  const p = (
    account: AccountId,
    asset: AssetId,
    amount: string,
    withSubject = false,
  ): PostingBody => ({ account, asset, amount, subject: withSubject ? subject : null });
  switch (form.kind) {
    case 'Spending':
      return [
        p(form.account, form.asset, negateAmount(form.amount)),
        p(form.category, form.asset, form.amount, true),
      ];
    case 'Income':
      return [
        p(form.category, form.asset, negateAmount(form.amount), true),
        p(form.account, form.asset, form.amount),
      ];
    case 'Transfer':
      return [
        p(
          form.from,
          form.asset,
          negateAmount(addAmounts(form.amount, form.fee?.amount ?? '0')),
          true,
        ),
        p(form.to, form.asset, form.amount, true),
        ...(form.fee ? [p(form.fee.category, form.asset, form.fee.amount, true)] : []),
      ];
    case 'Exchange':
      return [
        p(
          form.from.account,
          form.from.asset,
          negateAmount(addAmounts(form.from.amount, form.fee?.amount ?? '0')),
          true,
        ),
        p(conversion, form.from.asset, form.from.amount),
        p(conversion, form.to.asset, negateAmount(form.to.amount)),
        p(form.to.account, form.to.asset, form.to.amount, true),
        ...(form.fee ? [p(form.fee.category, form.from.asset, form.fee.amount, true)] : []),
      ];
  }
}

/** The accounts of a form with the field that names each and whether it is an account (not a category). */
function formAccounts(form: SimpleValues): [string, AccountId, boolean][] {
  const fee = (f: { fee: { category: AccountId } | null }): [string, AccountId, boolean][] =>
    f.fee ? [['fee.category', f.fee.category, false]] : [];
  switch (form.kind) {
    case 'Spending':
    case 'Income':
      return [
        ['account', form.account, true],
        ['category', form.category, false],
      ];
    case 'Transfer':
      return [['from', form.from, true], ['to', form.to, true], ...fee(form)];
    case 'Exchange':
      return [
        ['from.account', form.from.account, true],
        ['to.account', form.to.account, true],
        ...fee(form),
      ];
  }
}

/** The entry, balance and register endpoints with the server's rules; undefined for any other request. */
export function entriesApi(
  state: FakeState,
  req: HttpRequest<unknown>,
  key: string,
  body: Body,
): Reply {
  const ok = <T>(value: T, status = 200) => of(new HttpResponse({ status, body: value }));
  const one = /^(GET|PUT|DELETE) \/api\/entries\/([^/]+)(\/simple|\/versions)?$/.exec(key);
  const register = /^GET \/api\/accounts\/([^/]+)\/postings$/.exec(key);
  const isEntries = ['GET /api/entries', 'POST /api/entries', 'POST /api/entries/simple'].includes(
    key,
  );
  if (!isEntries && !one && !register && key !== 'GET /api/balances') return undefined;
  const known = (id: string) => state.accounts.find((a) => a.id === id);
  const currentUser = state.session?.user.id ?? ('1' as EntryView['updatedBy']);

  if (key === 'GET /api/balances') {
    const at = req.params.get('at');
    const account = req.params.get('account');
    if (account && !known(account)) return fail(404, 'AccountNotFound', { id: account });
    const limit = at ? Date.parse(at) : Number.POSITIVE_INFINITY;
    const sums = new Map<string, { account: AccountId; asset: AssetId; amounts: string[] }>();
    for (const e of state.entries) {
      if (Date.parse(e.datetime) > limit) continue;
      for (const p of e.postings) {
        if (account && p.account !== account) continue;
        const k = `${p.account}/${p.asset}`;
        const row = sums.get(k) ?? { account: p.account, asset: p.asset, amounts: [] };
        row.amounts.push(p.amount);
        sums.set(k, row);
      }
    }
    const reply = ok(
      [...sums.values()]
        .map((r) => ({ account: r.account, asset: r.asset, amount: sumAmounts(r.amounts) }))
        .filter((r) => signOf(r.amount) !== 0),
    );
    const wait = at ? (state.atDelay?.(at) ?? 0) : 0;
    return wait > 0 ? reply.pipe(delay(wait)) : reply;
  }

  if (register) {
    const id = register[1] as string;
    if (!known(id)) return fail(404, 'AccountNotFound', { id });
    const ledgerFilter = ledgerFilterOf(state, req);
    const limit = Number(req.params.get('limit') ?? state.pageSize);
    const cursor = Number(req.params.get('cursor') ?? 0);
    const rows = state.entries
      .flatMap((e) => e.postings.map((p, idx) => ({ e, p, idx })))
      .filter((r) => r.p.account === id)
      .sort(
        (a, b) =>
          Date.parse(a.e.datetime) - Date.parse(b.e.datetime) ||
          Number(a.e.id) - Number(b.e.id) ||
          a.idx - b.idx,
      );
    const running = new Map<string, string>();
    const withBalance: RegisterRowView[] = rows.map(({ e, p, idx }) => {
      const balance = addAmounts(running.get(p.asset) ?? '0', p.amount);
      running.set(p.asset, balance);
      return {
        entry: e.id,
        version: e.version,
        datetime: e.datetime,
        description: e.description ?? null,
        kind: e.kind ?? null,
        idx,
        asset: p.asset,
        amount: p.amount,
        subject: p.subject ?? null,
        tags: p.tags,
        entryTags: e.tags,
        otherAccounts: [...new Set(e.postings.map((x) => x.account))].filter((a) => a !== id),
        balance,
      };
    });
    const entryOf = new Map(state.entries.map((e) => [e.id, e] as const));
    const newest = withBalance
      .filter((r) => {
        const e = entryOf.get(r.entry);
        return !!e && ledgerFilter.entryMatches(e) && ledgerFilter.rowMatches(r);
      })
      .reverse();
    const items = newest.slice(cursor, cursor + limit);
    return ok({
      items,
      next: cursor + limit < newest.length ? String(cursor + limit) : null,
      prev: cursor > 0 ? String(Math.max(0, cursor - limit)) : null,
    });
  }

  if (key === 'GET /api/entries') {
    const limit = Number(req.params.get('limit') ?? state.pageSize);
    const cursor = Number(req.params.get('cursor') ?? 0);
    const { entryMatches } = ledgerFilterOf(state, req);
    const sorted = state.entries.filter(entryMatches).sort(byNewest);
    return ok({
      items: sorted.slice(cursor, cursor + limit),
      next: cursor + limit < sorted.length ? String(cursor + limit) : null,
      prev: cursor > 0 ? String(Math.max(0, cursor - limit)) : null,
    });
  }

  const id = one?.[2] ?? '';
  const current = state.entries.find((e) => e.id === id);
  const sub = one?.[3] ?? '';

  if (one && one[1] === 'GET' && sub === '/versions') {
    const old = state.history.filter((h) => h.entry === id).map((h) => h.view);
    if (!current && old.length === 0) return fail(404, 'EntryNotFound', { id });
    const now: EntryVersionView[] = current
      ? [
          {
            version: current.version,
            deleted: false,
            entry: current,
            updatedBy: current.updatedBy,
            updatedAt: current.updatedAt,
          },
        ]
      : [];
    return ok([...now, ...old].sort((a, b) => b.version - a.version));
  }
  if (one && one[1] === 'GET') return current ? ok(current) : fail(404, 'EntryNotFound', { id });

  if (one && one[1] === 'DELETE') {
    if (!current) return fail(404, 'EntryNotFound', { id });
    const version = Number(req.params.get('version'));
    if (version !== current.version)
      return fail(409, 'EntryVersionConflict', { id, current: current.version });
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
      {
        entry: current.id,
        view: {
          version: current.version + 1,
          deleted: true,
          entry: null,
          updatedBy: currentUser,
          updatedAt: '2026-11-26T13:00:00Z',
        },
      },
    ];
    state.entries = state.entries.filter((e) => e.id !== id);
    return ok(null, 204);
  }

  // Create and update, full and simple.
  const simple = key === 'POST /api/entries/simple' || sub === '/simple';
  const update = one !== null && one[1] === 'PUT';
  if (update && !current) return fail(404, 'EntryNotFound', { id });
  if (update && current && body?.['version'] !== current.version)
    return fail(409, 'EntryVersionConflict', { id, current: current.version });

  let postings: PostingBody[];
  let kind: EntryKind | null;
  if (simple) {
    const form = body?.['form'] as SimpleValues;
    const conversion = state.accounts.find((a) => a.role === 'Conversion')?.id as AccountId;
    const fields = formAccounts(form);
    for (const [field, account, isAccount] of fields) {
      const found = known(account);
      if (!found) return fail(404, 'EntryAccountNotFound', { account });
      const wanted = field === 'category' && form.kind === 'Income' ? 'Income' : 'Expense';
      const fits = isAccount
        ? !found.role && ['Asset', 'Liability', 'Equity'].includes(found.type)
        : found.type === wanted && !found.role;
      if (!fits) return fail(400, 'EntryFormAccountMismatch', { field, account });
    }
    if (form.kind === 'Transfer' && form.from === form.to)
      return fail(400, 'ValidationFailed', {
        fields: [{ field: 'to', rule: { kind: 'unique' } }],
      });
    if (form.kind === 'Exchange' && form.from.asset === form.to.asset)
      return fail(400, 'ValidationFailed', {
        fields: [{ field: 'to.asset', rule: { kind: 'unique' } }],
      });
    postings = simplePostings(form, conversion);
    kind = form.kind;
  } else {
    postings = (body?.['postings'] as PostingBody[]) ?? [];
    kind = (body?.['kind'] as EntryKind | null | undefined) ?? null;
    if (postings.length < 2)
      return fail(400, 'ValidationFailed', {
        fields: [{ field: 'postings', rule: { kind: 'min', min: 2 } }],
      });
    const bad = imbalances(postings);
    if (bad.length) return fail(400, 'EntryUnbalanced', { imbalances: bad });
  }

  const before = current?.postings ?? [];
  const fresh = postings.filter(
    (p) => !before.some((b) => b.account === p.account && b.asset === p.asset),
  );
  for (const p of fresh) {
    const account = known(p.account);
    if (!account) return fail(404, 'EntryAccountNotFound', { account: p.account });
    const enabled = state.walletAssets.find((w) => w.asset.id === p.asset);
    if (!enabled?.isActive || !enabled.asset.isActive)
      return fail(409, 'EntryAssetNotEnabled', { asset: p.asset });
    if (account.supportedAssets.length > 0 && !account.supportedAssets.includes(p.asset))
      return fail(409, 'EntryAssetNotSupported', { account: p.account, asset: p.asset });
    if (!account.isActive) return fail(409, 'EntryAccountRetired', { account: p.account });
  }

  const wanted = [...new Set(postings.flatMap((p) => (p.subject ? [p.subject] : [])))];
  const before2 = new Set(before.flatMap((b) => (b.subject ? [b.subject] : [])));
  for (const subject of wanted) {
    const found = state.subjects.find((s) => s.id === subject);
    if (!found) return fail(404, 'EntrySubjectNotFound', { subject });
    if (!found.isActive && !before2.has(subject))
      return fail(409, 'EntrySubjectRetired', { subject });
  }

  const written: EntryView = {
    id: (current?.id ?? String(nextEntry++)) as EntryId,
    version: (current?.version ?? 0) + 1,
    datetime: String(body?.['datetime']),
    description: ((body?.['description'] as string | null | undefined) ?? '').trim() || null,
    kind,
    tags: ((body?.['tags'] as Tag[] | undefined) ?? []).map((t) => ({ ...t })),
    updatedBy: currentUser,
    updatedAt: new Date('2026-11-26T12:30:00Z').toISOString(),
    postings: postings.map<PostingView>((p) => ({
      account: p.account,
      asset: p.asset,
      amount: p.amount,
      subject: p.subject ?? null,
      tags: (p.tags ?? []).map((t) => ({ ...t })),
    })),
  };
  if (current) {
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
    state.entries = state.entries.map((e) => (e.id === current.id ? written : e));
  } else {
    state.entries = [...state.entries, written];
  }
  return ok(written, current ? 200 : 201);
}
