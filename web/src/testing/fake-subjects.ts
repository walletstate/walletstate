import {
  HttpErrorResponse,
  type HttpEvent,
  HttpResponse,
  type HttpRequest,
} from '@angular/common/http';
import { type Observable, of, throwError } from 'rxjs';

import type {
  AccountId,
  AssetId,
  FolderId,
  ReportRow,
  SubjectLink,
  SubjectView,
} from '../app/api/generated';
import { sumAmounts, signOf } from '../app/core/entries/decimal';
import { dayKey } from '../app/core/entries/entry-time';
import { inFolder, placed } from '../app/core/subjects/subject-order';
import type { FakeState } from './fake-api';
import { unknownIcon } from './fake-icons';

let nextSubject = 11000;

/** A subject for the fake wallet; `subjects(...)` numbers a list of them. */
export function subject(name: string, more: Partial<SubjectView> = {}): SubjectView {
  return {
    id: String(nextSubject++) as SubjectView['id'],
    folder: null,
    name,
    link: null,
    kind: 'General',
    tags: [],
    idx: 0,
    isActive: true,
    ...more,
  };
}

/** The subjects in the given order, numbered among the subjects of their folder like the server does. */
export function subjects(...list: SubjectView[]): SubjectView[] {
  const seen = new Map<string, number>();
  return list.map((s) => {
    const key = s.folder ?? '';
    const idx = seen.get(key) ?? 0;
    seen.set(key, idx + 1);
    return { ...s, idx };
  });
}

const fail = (status: number, error: string, details: object = {}) =>
  throwError(() => new HttpErrorResponse({ status, error: { error, message: error, details } }));

type Body = Record<string, unknown> | null;

/** The subject endpoints with the server's rules: unique names without case, folders of the kind, link checks, 1000 subjects. */
export function subjectsApi(
  state: FakeState,
  req: HttpRequest<unknown>,
  key: string,
  body: Body,
): Observable<HttpEvent<unknown>> | undefined {
  const ok = <T>(value: T, status = 200) => of(new HttpResponse({ status, body: value }));
  const one =
    /^(PUT|POST|GET) \/api\/subjects\/([^/]+)(\/move|\/retire|\/reactivate|\/report)?$/.exec(key);
  if (key !== 'GET /api/subjects' && key !== 'POST /api/subjects' && !one) return undefined;

  const folderOk = (folder: string | null) =>
    folder === null || state.folders.some((f) => f.id === folder && f.kind === 'Subjects');
  const taken = (name: string, except?: string) =>
    state.subjects.some((s) => s.id !== except && s.name.toLowerCase() === name.toLowerCase());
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
  const linkProblem = (link: SubjectLink | null, kept: SubjectLink | null) => {
    if (!link) return null;
    if (kept && JSON.stringify(kept) === JSON.stringify(link)) return null;
    if (link.type === 'Asset') {
      const wallet = state.walletAssets.find((w) => w.asset.id === link.asset);
      return wallet?.isActive && wallet.asset.isActive
        ? null
        : fail(404, 'SubjectLinkNotFound', { field: 'link.asset' });
    }
    const account = state.accounts.find((a) => a.id === link.account);
    return account && account.isActive && !account.role
      ? null
      : fail(404, 'SubjectLinkNotFound', { field: 'link.account' });
  };
  const fields = () => ({
    name: String(body?.['name'] ?? '').trim(),
    folder: (body?.['folder'] as FolderId | null | undefined) ?? null,
    link: (body?.['link'] as SubjectLink | null | undefined) ?? null,
    tags: ((body?.['tags'] as { key: string; value: string }[] | undefined) ?? []).map((t) => ({
      ...t,
    })),
    icon: (body?.['icon'] as string | null | undefined) ?? null,
  });

  if (key === 'GET /api/subjects') return ok([...state.subjects]);
  if (key === 'POST /api/subjects') {
    const f = fields();
    const bad = invalidName(f.name);
    if (bad) return bad;
    const noIcon = unknownIcon(state, f.icon);
    if (noIcon) return noIcon;
    if (!folderOk(f.folder)) return fail(404, 'SubjectFolderNotFound', { folder: f.folder });
    const missing = linkProblem(f.link, null);
    if (missing) return missing;
    if (taken(f.name)) return fail(409, 'SubjectNameTaken', { name: f.name });
    if (state.subjects.length >= (state.subjectLimit ?? 1000))
      return fail(409, 'SubjectLimitReached', { limit: 1000 });
    const created = subject(f.name, {
      folder: f.folder,
      link: f.link,
      tags: f.tags,
      icon: f.icon,
      idx: inFolder(state.subjects, f.folder).length,
    });
    state.subjects = [...state.subjects, created];
    return ok(created, 201);
  }
  const [, method, id, action] = one ?? [];
  const found = state.subjects.find((s) => s.id === id);
  if (!found) return fail(404, 'SubjectNotFound', { id });

  if (action === '/report') {
    const period = req.params.get('period');
    const zone = state.zone;
    if (!period) return fail(400, 'ValidationFailed', { fields: [] });
    const from = req.params.get('from');
    const to = req.params.get('to');
    const sums = new Map<
      string,
      { period: string; account: AccountId; asset: AssetId; amounts: string[] }
    >();
    for (const e of state.entries) {
      const day = dayKey(e.datetime, zone);
      if ((from && day < from) || (to && day > to)) continue;
      const start = period === 'Year' ? `${day.slice(0, 4)}-01-01` : `${day.slice(0, 7)}-01`;
      for (const p of e.postings) {
        if (p.subject !== found.id) continue;
        const k = `${start}/${p.account}/${p.asset}`;
        const row = sums.get(k) ?? {
          period: start,
          account: p.account,
          asset: p.asset,
          amounts: [],
        };
        row.amounts.push(p.amount);
        sums.set(k, row);
      }
    }
    const rows: ReportRow[] = [...sums.values()]
      .map((r) => ({
        period: r.period,
        account: r.account,
        asset: r.asset,
        amount: sumAmounts(r.amounts),
      }))
      .filter((r) => signOf(r.amount) !== 0)
      .sort((a, b) => a.period.localeCompare(b.period));
    return ok({ rows });
  }
  if (method === 'PUT') {
    const f = fields();
    const bad = invalidName(f.name);
    if (bad) return bad;
    if (found.kind === 'Deposit' && JSON.stringify(f.link) !== JSON.stringify(found.link ?? null))
      return fail(409, 'SubjectLinkLocked', { id: found.id });
    const noIcon = unknownIcon(state, f.icon);
    if (noIcon) return noIcon;
    const missing = linkProblem(f.link, found.link ?? null);
    if (missing) return missing;
    if (taken(f.name, found.id)) return fail(409, 'SubjectNameTaken', { name: f.name });
    const changed = { ...found, name: f.name, link: f.link, tags: f.tags, icon: f.icon };
    state.subjects = state.subjects.map((s) => (s.id === id ? changed : s));
    return ok(changed);
  }
  if (action === '/move') {
    const folder = (body?.['folder'] as FolderId | null | undefined) ?? null;
    if (!folderOk(folder)) return fail(404, 'SubjectFolderNotFound', { folder });
    state.subjects = [...placed(state.subjects, found, folder, Number(body?.['index'] ?? 0))];
    return ok(state.subjects.find((s) => s.id === id));
  }
  const active = action === '/reactivate';
  state.subjects = state.subjects.map((s) => (s.id === id ? { ...s, isActive: active } : s));
  return ok(state.subjects.find((s) => s.id === id));
}
