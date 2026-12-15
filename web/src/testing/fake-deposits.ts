import {
  HttpErrorResponse,
  type HttpEvent,
  HttpResponse,
  type HttpRequest,
} from '@angular/common/http';
import { type Observable, of, throwError } from 'rxjs';

import type {
  AccountId,
  DepositOverview,
  DepositTerms,
  SchedulePeriod,
  SubjectId,
  SubjectView,
} from '../app/api/generated';
import { addAmounts, negateAmount, sumAmounts } from '../app/core/entries/decimal';
import type { FakeState } from './fake-api';
import { entry } from './fake-entries';

let nextUpdate = 0;

/** Terms for the fake wallet: a monthly capitalized deposit opened on 2026-03-06 at 14 %, without taxes. */
export function terms(subject: SubjectView, more: Partial<DepositTerms> = {}): DepositTerms {
  const link = subject.link;
  return {
    subject: subject.id,
    account: (link?.type === 'Account' ? link.account : '') as AccountId,
    asset: '' as DepositTerms['asset'],
    openedOn: '2026-03-06',
    term: { count: 12, unit: 'Month' },
    autoRenew: true,
    rates: [{ from: '2026-03-06', rate: '14' }],
    dayCount: 'Actual365',
    interestPeriod: 'Monthly',
    interestTo: 'Capitalize',
    payoutAccount: null,
    incomeAccount: '' as AccountId,
    taxes: [],
    updatedAt: new Date(Date.UTC(2026, 10, 1, 0, 0, nextUpdate++)).toISOString(),
    ...more,
  };
}

/** A schedule period for the fake wallet. */
export function period(
  from: string,
  to: string,
  status: SchedulePeriod['status'],
  more: Partial<SchedulePeriod> = {},
): SchedulePeriod {
  return {
    from,
    to,
    termStart: '2026-03-06',
    status,
    gross: '100.00',
    taxes: [],
    net: '100.00',
    entry: null,
    ...more,
  };
}

const fail = (status: number, error: string, details: object = {}) =>
  throwError(() => new HttpErrorResponse({ status, error: { error, message: error, details } }));

type Body = Record<string, unknown> | null;

const addMonths = (iso: string, months: number): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
};

/** The deposit endpoints over `state.deposits` and `state.schedules`; terms follow the subject's kind like on the server. */
export function depositsApi(
  state: FakeState,
  _req: HttpRequest<unknown>,
  key: string,
  body: Body,
): Observable<HttpEvent<unknown>> | undefined {
  const ok = <T>(value: T, status = 200) => of(new HttpResponse({ status, body: value }));
  const one =
    /^(GET|PUT|DELETE|POST) \/api\/subjects\/([^/]+)\/deposit(\/schedule|\/accruals)?$/.exec(key);
  if (key !== 'GET /api/deposits' && !one) return undefined;

  const deposits = (state.deposits ??= []);
  const schedules = (state.schedules ??= {});
  const setKind = (id: SubjectId, kind: SubjectView['kind']) => {
    state.subjects = state.subjects.map((s) => (s.id === id ? { ...s, kind } : s));
  };

  if (key === 'GET /api/deposits') {
    const overview: DepositOverview[] = deposits.flatMap((t) => {
      const subject = state.subjects.find((s) => s.id === t.subject);
      if (!subject) return [];
      const periods = schedules[t.subject] ?? [];
      const next = periods.find((p) => p.status !== 'Recorded');
      const last = t.rates[t.rates.length - 1];
      return [
        {
          subject,
          terms: t,
          currentRate: last?.rate ?? null,
          termStart: t.openedOn,
          nextMaturity: t.term ? addMonths(t.openedOn, t.term.count) : null,
          matured: false,
          nextAccrual: next ? { to: next.to, net: next.net ?? null } : null,
          due: periods.filter((p) => p.status === 'Due'),
        },
      ];
    });
    return ok(overview);
  }

  const [, method, id, action] = one ?? [];
  const subject = state.subjects.find((s) => s.id === id);
  if (!subject) return fail(404, 'SubjectNotFound', { id });
  const found = deposits.find((t) => t.subject === subject.id);

  if (method === 'PUT') {
    if (state.depositFailure)
      return fail(409, state.depositFailure.error, state.depositFailure.details);
    if (subject.link?.type !== 'Account')
      return fail(409, 'DepositAccountInvalid', { subject: subject.id });
    const stored = terms(subject, {
      ...(body as Partial<DepositTerms>),
      subject: subject.id,
      account: subject.link.account,
    });
    state.deposits = [...deposits.filter((t) => t.subject !== subject.id), stored];
    setKind(subject.id, 'Deposit');
    return ok(stored);
  }
  if (!found) return fail(404, 'DepositTermsNotFound', { subject: subject.id });
  if (method === 'DELETE') {
    state.deposits = deposits.filter((t) => t.subject !== subject.id);
    setKind(subject.id, 'General');
    return ok(null, 204);
  }
  if (action === '/schedule') return ok([...(schedules[subject.id] ?? [])]);
  if (method === 'GET') return ok(found);

  const to = String(body?.['to'] ?? '');
  const periods = schedules[subject.id] ?? [];
  const target = periods.find((p) => p.to === to);
  if (!target) return fail(404, 'DepositPeriodNotFound', { subject: subject.id, to });
  if (target.status === 'Recorded')
    return fail(409, 'DepositAccrualRecorded', { to, entry: target.entry });
  if (target.status === 'Upcoming') return fail(409, 'DepositAccrualNotDue', { to });
  const gross = (body?.['gross'] as string | null | undefined) ?? target.gross ?? null;
  if (gross === null) return fail(409, 'DepositRateMissing', { to });
  const taxes = (body?.['taxes'] as string[] | null | undefined) ?? target.taxes ?? [];
  const net = addAmounts(gross, negateAmount(sumAmounts(taxes)));
  const created = entry([], {
    kind: 'Income',
    datetime: `${to}T10:00:00Z`,
    description: (body?.['description'] as string | null | undefined) ?? null,
  });
  const postings = [
    {
      account: (found.interestTo === 'Payout' ? found.payoutAccount : found.account) as AccountId,
      asset: found.asset,
      amount: net,
      subject: null,
      tags: [],
    },
    ...found.taxes.map((t, i) => ({
      account: t.account,
      asset: found.asset,
      amount: taxes[i] ?? '0',
      subject: subject.id,
      tags: [],
    })),
    {
      account: found.incomeAccount,
      asset: found.asset,
      amount: negateAmount(gross),
      subject: subject.id,
      tags: [],
    },
  ];
  state.entries = [...state.entries, { ...created, postings }];
  const recorded: SchedulePeriod = {
    ...target,
    status: 'Recorded',
    gross,
    taxes,
    net,
    entry: created.id,
  };
  schedules[subject.id] = periods.map((p) => (p.to === to ? recorded : p));
  return ok(recorded, 201);
}
