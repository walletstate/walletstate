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
  BondTerms,
  Distributions,
  DistributionsBody,
  EntryView,
  HoldingOverview,
  HoldingPayment,
  HoldingScheduleView,
  HoldingSettings,
  LinkCandidate,
  PartStatus,
  PaymentPart,
  PaymentStatus,
  SubjectId,
  SubjectView,
} from '../app/api/generated';
import {
  addAmounts,
  negateAmount,
  sameAmount,
  signOf,
  sumAmounts,
} from '../app/core/entries/decimal';
import type { FakeState } from './fake-api';
import { entry } from './fake-entries';

let nextUpdate = 0;

/** Payout settings for the fake wallet: to `payout`, income to `income`, no taxes. */
export function settings(
  subject: SubjectView,
  more: Partial<HoldingSettings> = {},
): HoldingSettings {
  const link = subject.link;
  return {
    subject: subject.id,
    asset: (link?.type === 'Asset' ? link.asset : '') as AssetId,
    payouts: [],
    incomeAccount: '' as AccountId,
    taxes: [],
    updatedAt: new Date(Date.UTC(2026, 10, 1, 0, 0, nextUpdate++)).toISOString(),
    ...more,
  };
}

/** Bond terms for the fake wallet: 1 000 face value, one coupon per unit and the redemption on `maturesOn`. */
export function bondTerms(asset: AssetId, face: AssetId, more: Partial<BondTerms> = {}): BondTerms {
  return {
    asset,
    faceValue: '1000',
    faceAsset: face,
    issuedOn: '2024-01-10',
    maturesOn: '2026-12-09',
    coupons: [{ date: '2026-06-10', amount: '82.85' }],
    ...more,
  };
}

/** What a test can say about the payment's part: the holding account, where it is paid, its entry and reinvested units. */
interface PartMore {
  account?: AccountId;
  payoutAccount?: AccountId | null;
  entry?: string | null;
  reinvested?: string | null;
}

/** A payment part of the fake wallet: 30 units at 82.85, no taxes, paid nowhere unless `payoutAccount` is given. */
export function part(
  status: PartStatus,
  more: Partial<PaymentPart> = {},
  redemption = false,
): PaymentPart {
  return {
    account: '' as AccountId,
    units: '30',
    gross: redemption ? '30000' : '2485.5',
    taxes: [],
    net: redemption ? '30000' : '2485.5',
    payoutAccount: null,
    status,
    entry: null,
    reinvested: null,
    ...more,
  };
}

/** A payment's status by its parts, and its totals over the parts that are not skipped, as the server counts them. */
export function paymentOf(
  head: Pick<HoldingPayment, 'date' | 'type' | 'asset' | 'forecast'> &
    Partial<Pick<HoldingPayment, 'perUnit' | 'recordDate'>>,
  parts: readonly PaymentPart[],
): HoldingPayment {
  const live = parts.filter((p) => p.status !== 'Skipped');
  const closed = ['Recorded', 'Linked', 'Skipped'];
  const status: PaymentStatus = parts.every((p) => closed.includes(p.status))
    ? 'Closed'
    : parts.some((p) => p.status === 'Due')
      ? 'Due'
      : 'Upcoming';
  const taxCount = Math.max(0, ...parts.map((p) => p.taxes.length));
  return {
    perUnit: head.type === 'Redemption' ? '1000' : '82.85',
    ...head,
    parts,
    units: sumAmounts(live.map((p) => p.units)),
    gross: sumAmounts(live.map((p) => p.gross)),
    taxes: Array.from({ length: taxCount }, (_, i) =>
      sumAmounts(live.map((p) => p.taxes[i] ?? '0')),
    ),
    net: sumAmounts(live.map((p) => p.net)),
    status,
  };
}

/**
 * A schedule payment with one part of the fake wallet: 30 units at 82.85, no taxes. `Recorded` is a closed payment whose
 * part is recorded to `entry`; `more` may override the payment's own fields and carry the part's (`account`,
 * `payoutAccount`, `entry`, `reinvested`).
 */
export function payment(
  date: string,
  type: HoldingPayment['type'],
  status: PaymentStatus | 'Recorded',
  asset: AssetId,
  more: Partial<HoldingPayment> & PartMore = {},
): HoldingPayment {
  const { account, payoutAccount, entry: entryId, reinvested, status: forced, ...own } = more;
  const wanted = (forced ?? status) as PaymentStatus | 'Recorded';
  const redemption = type === 'Redemption';
  const partStatus: PartStatus =
    wanted === 'Recorded' || wanted === 'Closed'
      ? 'Recorded'
      : wanted === 'Due'
        ? 'Due'
        : 'Upcoming';
  const one = part(
    partStatus,
    {
      account: account ?? ('' as AccountId),
      payoutAccount: payoutAccount ?? null,
      entry: (entryId as PaymentPart['entry']) ?? null,
      reinvested: reinvested ?? null,
      ...(own.units ? { units: own.units } : {}),
      ...(own.gross ? { gross: own.gross } : {}),
      ...(own.taxes ? { taxes: own.taxes } : {}),
      ...(own.net ? { net: own.net } : {}),
    },
    redemption,
  );
  const { parts: _parts, ...rest } = own;
  return { ...paymentOf({ date, type, asset, forecast: false }, [one]), ...rest };
}

/** The subject kind a holding of this asset has: by the asset's type, a bond unless it is a fund or a stock. */
function kindOf(state: FakeState, asset: AssetId): 'Bond' | 'Fund' | 'Stock' {
  const type = state.assets.find((a) => a.id === asset)?.type;
  return type === 'Fund' || type === 'Stock' ? type : 'Bond';
}

const fail = (status: number, error: string, details: object = {}) =>
  throwError(() => new HttpErrorResponse({ status, error: { error, message: error, details } }));

type Body = Record<string, unknown> | null;

/** The bond terms endpoints (wallet and administration) over `state.bondTerms`. */
export function bondsApi(
  state: FakeState,
  key: string,
  body: Body,
): Observable<HttpEvent<unknown>> | undefined {
  const m = /^(GET|PUT|DELETE) \/api\/(admin\/)?assets\/([^/]+)\/bond$/.exec(key);
  if (!m) return undefined;
  const ok = <T>(value: T, status = 200) => of(new HttpResponse({ status, body: value }));
  const [, method, admin, id] = m;
  if (admin && state.session?.user.role !== 'Admin') return fail(403, 'AdminRequired');
  const asset = state.assets.find((a) => a.id === id);
  if (!asset) return fail(404, 'AssetNotFound', { id });
  const terms = (state.bondTerms ??= []);
  const found = terms.find((t) => t.asset === asset.id);

  if (method === 'PUT') {
    if (asset.type !== 'Bond') return fail(409, 'BondAssetInvalid', { asset: asset.id });
    if (admin && asset.scope !== 'Global') return fail(404, 'AssetNotFound', { id });
    if (!admin && asset.scope === 'Global') return fail(403, 'AdminRequired');
    const face = state.assets.find((a) => a.id === body?.['faceAsset']);
    if (!face || face.type === 'Bond')
      return fail(409, 'BondFaceAssetInvalid', { asset: String(body?.['faceAsset']) });
    const stored: BondTerms = { ...(body as unknown as BondTerms), asset: asset.id };
    state.bondTerms = [...terms.filter((t) => t.asset !== asset.id), stored];
    return ok(stored);
  }
  if (!found) return fail(404, 'BondTermsNotFound', { asset: asset.id });
  if (method === 'DELETE') {
    state.bondTerms = terms.filter((t) => t.asset !== asset.id);
    return ok(null, 204);
  }
  return ok(found);
}

const DAY = 86_400_000;
const daysBetween = (a: string, b: string): number =>
  Math.round((Date.parse(a.slice(0, 10)) - Date.parse(b.slice(0, 10))) / DAY);
const keyOf = (subject: string, date: string, type: string, account: string) =>
  `${subject}|${date}|${type}|${account}`;

/** The holding endpoints over `state.holdings` and `state.holdingSchedules`; kind follows the settings like on the server. */
export function holdingsApi(
  state: FakeState,
  req: HttpRequest<unknown>,
  key: string,
  body: Body,
): Observable<HttpEvent<unknown>> | undefined {
  const ok = <T>(value: T, status = 200) => of(new HttpResponse({ status, body: value }));
  const one =
    /^(GET|PUT|DELETE|POST) \/api\/subjects\/([^/]+)\/holding(\/schedule|\/payments(?:\/link|\/skip|\/reopen|\/candidates)?)?$/.exec(
      key,
    );
  if (key !== 'GET /api/holdings' && !one) return undefined;

  const holdings = (state.holdings ??= []);
  const schedules = (state.holdingSchedules ??= {});
  const origins = (state.partOrigins ??= {});
  const before = (state.linkedBefore ??= {});
  const setKind = (id: SubjectId, kind: SubjectView['kind']) => {
    state.subjects = state.subjects.map((s) => (s.id === id ? { ...s, kind } : s));
  };

  if (key === 'GET /api/holdings') {
    const overview: HoldingOverview[] = holdings.flatMap((h) => {
      const subject = state.subjects.find((s) => s.id === h.subject);
      if (!subject) return [];
      const view = schedules[h.subject] ?? { units: '0', payments: [] };
      const terms = state.bondTerms?.find((t) => t.asset === h.asset);
      const dist = state.distributions?.find((d) => d.asset === h.asset);
      const last = dist?.payments.reduce<Distributions['payments'][number] | undefined>(
        (best, p) => (!best || p.payDate > best.payDate ? p : best),
        undefined,
      );
      const next = view.payments.find((p) => p.status === 'Upcoming');
      return [
        {
          subject,
          kind: kindOf(state, h.asset),
          distributions:
            dist && last
              ? {
                  frequency: dist.frequency,
                  date: last.payDate,
                  perUnit: last.amount,
                  asset: last.asset,
                }
              : null,
          settings: h,
          units: view.units,
          bond: terms
            ? { faceValue: terms.faceValue, faceAsset: terms.faceAsset, maturesOn: terms.maturesOn }
            : null,
          nextPayment: next
            ? { date: next.date, type: next.type, net: next.net, forecast: next.forecast }
            : null,
          due: view.payments.filter((p) => p.status === 'Due'),
        },
      ];
    });
    return ok(overview);
  }

  const [, method, id, action] = one ?? [];
  const subject = state.subjects.find((s) => s.id === id);
  if (!subject) return fail(404, 'SubjectNotFound', { id });
  const found = holdings.find((h) => h.subject === subject.id);

  if (method === 'PUT') {
    if (subject.link?.type !== 'Asset')
      return fail(409, 'HoldingSubjectInvalid', { subject: subject.id });
    const rules = (body?.['payouts'] as { account: AccountId; payoutAccount: AccountId }[]) ?? [];
    const bad = rules.findIndex((r) => {
      const to = state.accounts.find((a) => a.id === r.payoutAccount);
      return !to || !to.isActive || to.role || to.type !== 'Asset';
    });
    if (bad >= 0)
      return fail(409, 'HoldingReferenceInvalid', { field: `payouts[${bad}].payoutAccount` });
    const stored = settings(subject, {
      ...(body as Partial<HoldingSettings>),
      subject: subject.id,
      asset: subject.link.asset,
    });
    state.holdings = [...holdings.filter((h) => h.subject !== subject.id), stored];
    setKind(subject.id, kindOf(state, subject.link.asset));
    return ok(stored);
  }
  if (!found) return fail(404, 'HoldingSettingsNotFound', { subject: subject.id });
  if (method === 'DELETE') {
    state.holdings = holdings.filter((h) => h.subject !== subject.id);
    setKind(subject.id, 'General');
    return ok(null, 204);
  }
  const view: HoldingScheduleView = schedules[subject.id] ?? { units: '0', payments: [] };
  if (action === '/schedule') return ok(view);
  if (method === 'GET' && !action) return ok(found);

  const query = (name: string) => req.params.get(name) ?? '';
  const date = String((method === 'GET' ? query('date') : body?.['date']) ?? '');
  const type = String((method === 'GET' ? query('type') : body?.['type']) ?? '');
  const account = String((method === 'GET' ? query('account') : body?.['account']) ?? '');
  const target = view.payments.find((p) => p.date === date && p.type === type);
  if (!target || target.forecast)
    return fail(404, 'HoldingPaymentNotFound', { subject: subject.id, date, type });
  const current = target.parts.find((p) => p.account === account);
  if (!current) return fail(409, 'HoldingNotHeld', { date, account });
  const closed = ['Recorded', 'Linked', 'Skipped'];
  const partKey = keyOf(subject.id, date, type, account);

  const replace = (next: PaymentPart, units = view.units) => {
    const parts = target.parts.map((p) => (p === current ? next : p));
    schedules[subject.id] = {
      units,
      payments: view.payments.map((p) =>
        p === target
          ? paymentOf(
              {
                date: p.date,
                type: p.type,
                asset: p.asset,
                forecast: p.forecast,
                perUnit: p.perUnit,
                recordDate: p.recordDate,
              },
              parts,
            )
          : p,
      ),
    };
    return next;
  };
  const redemption = target.type === 'Redemption';
  const conversion = state.accounts.find((a) => a.role === 'Conversion');
  const linkedEntries = (): string[] =>
    Object.values(schedules).flatMap((v) =>
      v.payments.flatMap((p) => p.parts.flatMap((q) => (q.entry ? [String(q.entry)] : []))),
    );

  if (action === '/payments/candidates') {
    if (!current.payoutAccount) return fail(409, 'HoldingPayoutMissing', { account });
    const q = query('q').trim().toLowerCase();
    const taken = new Set(linkedEntries());
    const out = state.entries.flatMap((e) => {
      const inflows = e.postings.filter(
        (p) =>
          p.account === current.payoutAccount && p.asset === target.asset && signOf(p.amount) > 0,
      );
      const inflow = inflows[0];
      if (inflows.length !== 1 || !inflow || taken.has(e.id)) return [];
      const others = e.postings.filter((p) => p !== inflow);
      const plain = others.every((p) => {
        const a = state.accounts.find((x) => x.id === p.account);
        return (
          p.asset === target.asset &&
          (a?.type === 'Income' || a?.type === 'Expense' || a?.role === 'Unsorted')
        );
      });
      if (!plain) return [];
      const gap = daysBetween(e.datetime, date);
      if (q) {
        const hit =
          (e.description ?? '').toLowerCase().includes(q) ||
          sameAmount(inflow.amount, q.replace(',', '.'));
        if (!hit) return [];
      } else if (gap < -5 || gap > 15) return [];
      const row: LinkCandidate = {
        entry: e.id,
        version: e.version,
        datetime: e.datetime,
        description: e.description ?? null,
        inflow: inflow.amount,
        accounts: others.map((p) => p.account),
      };
      return [row];
    });
    const distance = (c: LinkCandidate) => Math.abs(Number(c.inflow) - Number(current.net));
    out.sort((a, b) =>
      q
        ? b.datetime.localeCompare(a.datetime)
        : distance(a) - distance(b) ||
          Math.abs(daysBetween(a.datetime, date)) - Math.abs(daysBetween(b.datetime, date)) ||
          b.datetime.localeCompare(a.datetime),
    );
    return ok(out.slice(0, 20));
  }

  if (action === '/payments/reopen') {
    if (current.status === 'Skipped') {
      const origin = origins[partKey] ?? { ...current, status: 'Due' as const };
      return ok(replace({ ...origin, status: 'Due', entry: null, reinvested: null }));
    }
    if (current.status === 'Linked') {
      const was = before[partKey];
      if (was) {
        state.entries = state.entries.map((e) =>
          e.id === current.entry ? { ...was, version: e.version + 1 } : e,
        );
      }
      const origin = origins[partKey] ?? { ...current, status: 'Due' as const };
      return ok(replace({ ...origin, status: 'Due', entry: null, reinvested: null }));
    }
    return fail(409, 'HoldingPartNotReopenable', { status: current.status });
  }

  if (closed.includes(current.status))
    return fail(409, 'HoldingPartClosed', { date, type, account, status: current.status });
  if (current.status === 'Upcoming') return fail(409, 'HoldingPaymentNotDue', { date });

  if (action === '/payments/skip') {
    origins[partKey] = current;
    return ok(replace({ ...current, status: 'Skipped', entry: null, payoutAccount: null }));
  }
  if (!current.payoutAccount) return fail(409, 'HoldingPayoutMissing', { account });
  const payout = current.payoutAccount;

  if (action === '/payments/link') {
    const linking = state.entries.find((e) => e.id === body?.['entry']);
    if (!linking) return fail(404, 'EntryNotFound', { id: String(body?.['entry']) });
    if (linking.version !== body?.['version'])
      return fail(409, 'EntryVersionConflict', { id: linking.id, current: linking.version });
    if (linkedEntries().includes(linking.id))
      return fail(409, 'HoldingEntryLinked', { entry: linking.id });
    const inflows = linking.postings.filter(
      (p) => p.account === payout && p.asset === target.asset && signOf(p.amount) > 0,
    );
    const inflow = inflows[0];
    if (inflows.length !== 1 || !inflow)
      return fail(409, 'HoldingLinkEntryInvalid', { entry: linking.id });
    const given = body?.['taxes'] as string[] | null | undefined;
    if (redemption && given) return fail(409, 'HoldingPaymentAmountsInvalid', { field: 'taxes' });
    const taxes = redemption ? [] : (given ?? current.taxes);
    const gross =
      (body?.['gross'] as string | null | undefined) ??
      addAmounts(inflow.amount, sumAmounts(taxes));
    if (!sameAmount(addAmounts(gross, negateAmount(sumAmounts(taxes))), inflow.amount))
      return fail(409, 'HoldingPaymentAmountsInvalid', { field: 'gross' });
    const postings = redemption
      ? [
          inflow,
          ...(conversion
            ? [
                {
                  account: conversion.id,
                  asset: target.asset,
                  amount: negateAmount(inflow.amount),
                  subject: null,
                  tags: [],
                },
              ]
            : []),
        ]
      : [
          inflow,
          ...found.taxes.flatMap((t, i) =>
            signOf(taxes[i] ?? '0') > 0
              ? [
                  {
                    account: t.account,
                    asset: target.asset,
                    amount: taxes[i] ?? '0',
                    subject: subject.id,
                    tags: [],
                  },
                ]
              : [],
          ),
          {
            account: found.incomeAccount,
            asset: target.asset,
            amount: negateAmount(gross),
            subject: subject.id,
            tags: [],
          },
        ];
    before[partKey] = linking;
    origins[partKey] = current;
    const updated: EntryView = {
      ...linking,
      version: linking.version + 1,
      kind: redemption ? 'Exchange' : 'Income',
      description: (body?.['description'] as string | null | undefined) ?? linking.description,
      postings,
    };
    state.entries = state.entries.map((e) => (e.id === linking.id ? updated : e));
    return ok(
      replace({
        ...current,
        status: 'Linked',
        gross,
        taxes,
        net: inflow.amount,
        entry: linking.id,
      }),
    );
  }

  const gross = (body?.['gross'] as string | null | undefined) ?? current.gross;
  const given = body?.['taxes'] as string[] | null | undefined;
  if (redemption && given) return fail(409, 'HoldingPaymentAmountsInvalid', { field: 'taxes' });
  const taxes = redemption ? [] : (given ?? current.taxes);
  const net = addAmounts(gross, negateAmount(sumAmounts(taxes)));
  const reinvest = body?.['reinvest'] as
    { units: string; cost?: string | null; account: string } | null | undefined;
  const cost = reinvest ? (reinvest.cost ?? net) : null;
  if (reinvest) {
    if (target.type === 'Coupon' || redemption)
      return fail(409, 'HoldingReinvestInvalid', { field: 'reinvest' });
    const to = state.accounts.find((a) => a.id === reinvest.account);
    if (
      !to ||
      !to.isActive ||
      to.role ||
      to.type !== 'Asset' ||
      (to.supportedAssets.length > 0 && !to.supportedAssets.includes(found.asset))
    )
      return fail(409, 'HoldingReinvestInvalid', { field: 'reinvest.account' });
    if (cost !== null && Number(cost) > Number(net))
      return fail(409, 'HoldingReinvestInvalid', { field: 'reinvest.cost' });
  }
  const created = entry([], {
    kind: redemption ? 'Exchange' : 'Income',
    datetime: `${date}T10:00:00Z`,
    description: (body?.['description'] as string | null | undefined) ?? null,
  });
  const postings = [
    { account: payout, asset: target.asset, amount: net, subject: null, tags: [] },
    ...found.taxes.map((t, i) => ({
      account: t.account,
      asset: target.asset,
      amount: taxes[i] ?? '0',
      subject: subject.id,
      tags: [],
    })),
    {
      account: found.incomeAccount,
      asset: target.asset,
      amount: negateAmount(gross),
      subject: subject.id,
      tags: [],
    },
    ...(reinvest && cost !== null && conversion
      ? [
          {
            account: payout,
            asset: target.asset,
            amount: negateAmount(cost),
            subject: subject.id,
            tags: [],
          },
          { account: conversion.id, asset: target.asset, amount: cost, subject: null, tags: [] },
          {
            account: conversion.id,
            asset: found.asset,
            amount: negateAmount(reinvest.units),
            subject: null,
            tags: [],
          },
          {
            account: reinvest.account as AccountId,
            asset: found.asset,
            amount: reinvest.units,
            subject: subject.id,
            tags: [],
          },
        ]
      : []),
  ];
  state.entries = [...state.entries, { ...created, postings }];
  origins[partKey] = current;
  const recorded = replace(
    {
      ...current,
      status: 'Recorded',
      gross,
      taxes,
      net,
      entry: created.id,
      reinvested: reinvest ? reinvest.units : null,
    },
    redemption ? '0' : reinvest ? addAmounts(view.units, reinvest.units) : view.units,
  );
  return ok(recorded, 201);
}

/** The distributions endpoints (wallet and administration) over `state.distributions`. */
export function distributionsApi(
  state: FakeState,
  key: string,
  body: Body,
): Observable<HttpEvent<unknown>> | undefined {
  const m = /^(GET|PUT|DELETE) \/api\/(admin\/)?assets\/([^/]+)\/distributions$/.exec(key);
  if (!m) return undefined;
  const ok = <T>(value: T, status = 200) => of(new HttpResponse({ status, body: value }));
  const [, method, admin, id] = m;
  if (admin && state.session?.user.role !== 'Admin') return fail(403, 'AdminRequired');
  const asset = state.assets.find((a) => a.id === id);
  if (!asset) return fail(404, 'AssetNotFound', { id });
  const all = (state.distributions ??= []);
  const found = all.find((d) => d.asset === asset.id);

  if (method === 'PUT') {
    if (asset.type !== 'Fund' && asset.type !== 'Stock')
      return fail(409, 'DistributionsAssetInvalid', { asset: asset.id });
    if (admin && asset.scope !== 'Global') return fail(404, 'AssetNotFound', { id });
    if (!admin && asset.scope === 'Global') return fail(404, 'AssetNotFound', { id });
    const sent = body as unknown as DistributionsBody;
    for (const [i, p] of sent.payments.entries()) {
      const pay = state.assets.find((a) => a.id === p.asset);
      if (!pay || ['Bond', 'Fund', 'Stock'].includes(pay.type))
        return fail(409, 'DistributionPaymentAssetInvalid', { field: `payments[${i}].asset` });
      const places = p.amount.split('.')[1]?.length ?? 0;
      if (places > (pay.scale ?? 2))
        return fail(409, 'DistributionsAmountsInvalid', { field: `payments[${i}].amount` });
    }
    const stored: Distributions = {
      asset: asset.id,
      frequency: sent.frequency as Distributions['frequency'],
      payments: [...sent.payments]
        .sort((a, b) => a.payDate.localeCompare(b.payDate))
        .map((p) => ({ ...p, recordDate: p.recordDate ?? null })),
    };
    state.distributions = [...all.filter((d) => d.asset !== asset.id), stored];
    return ok(stored);
  }
  if (!found) return fail(404, 'DistributionsNotFound', { asset: asset.id });
  if (method === 'DELETE') {
    state.distributions = all.filter((d) => d.asset !== asset.id);
    return ok(null, 204);
  }
  return ok(found);
}
