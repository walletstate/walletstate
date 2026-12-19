import type {
  AssetId,
  DepositOverview,
  HoldingOverview,
  SubjectView,
  UpcomingPayments,
} from '../../../../api/generated';
import { multiplyAmounts, roundAmount, signOf } from '../../../../core/entries/decimal';
import { dayKey, dayLabel } from '../../../../core/entries/entry-time';
import { type AmountAsset, scaleFor } from '../../../../core/format/amount';
import type { FolderTree } from '../../../../core/folders/folder-tree';
import { dueNet } from '../../../../core/holdings/holding-parts';
import { paymentKindText } from '../../../../core/holdings/holding-text';
import { addDays, dueItems, maturityItems } from '../../../../core/holdings/instrument-items';
import type { LedgerNames } from '../../../../core/ledger-filter/ledger-chips';
import { emptyLedgerFilter } from '../../../../core/ledger-filter/ledger-filter';
import type { CardData, Need } from '../../card-data';
import type { CardResult, Money, PaymentRow } from '../card-result';
import { narrowingText } from '../filter';

/** «Найближчі виплати» reads the deposits and the holdings. */
export const paymentsNeeds = (): readonly Need[] => [{ kind: 'payments' }];

/** The deposits and holdings a choice of subjects and folders covers: all of them when nothing is chosen. */
export interface Coverage {
  /** Something chosen still exists (always true when nothing is chosen). */
  readonly exists: boolean;
  readonly covers: (subject: SubjectView) => boolean;
}

export function coverage(
  content: Pick<UpcomingPayments, 'subjects' | 'folders'>,
  names: LedgerNames,
  tree: FolderTree,
): Coverage {
  const subjects = new Set<string>(content.subjects);
  const folders = new Set<string>(content.folders);
  if (subjects.size === 0 && folders.size === 0) return { exists: true, covers: () => true };
  return {
    exists:
      content.subjects.some((id) => names.subject(id) !== undefined) ||
      content.folders.some((id) => tree.get(id) !== undefined),
    covers: (s) => {
      if (subjects.has(s.id)) return true;
      for (let f = s.folder; f; f = tree.get(f)?.parent) if (folders.has(f)) return true;
      return false;
    },
  };
}

const DayMs = 86_400_000;
const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DayMs);

export interface Inputs {
  readonly deposits: readonly DepositOverview[];
  readonly holdings: readonly HoldingOverview[];
  /** The current day in the wallet's zone. */
  readonly today: string;
  readonly days: number;
  readonly assetOf: (id: AssetId) => AmountAsset;
}

export interface Payments {
  /** Everything to record, oldest first. */
  readonly due: readonly PaymentRow[];
  /** What comes within the days, nearest first. */
  readonly ahead: readonly PaymentRow[];
  /** The date of the next payment beyond the days. */
  readonly next: string | null;
}

const money = (amount: string, asset: AmountAsset): Money => ({ amount, asset });

const rowOf = (
  key: string,
  subject: SubjectView,
  what: string,
  date: string,
  year: number,
  amount: Money | null,
  note: PaymentRow['note'],
  due: boolean,
  today: string,
): PaymentRow => ({
  key,
  subject: subject.id,
  name: subject.name,
  what,
  date: dayLabel(date, year),
  ago: due ? Math.max(0, daysBetween(date, today)) : null,
  amount,
  note,
});

/**
 * The payments of the chosen deposits and holdings. The due ones are all there are, oldest first, a holding's payment by
 * the net of its parts still due. Ahead, after today and within the days: the next accrual of a deposit that has none due
 * (its overview names the first unrecorded period), the next payment of a holding, the end of a deposit's term and the
 * redemption of a bond that is held; a redemption that is also the next payment is one row.
 */
export function payments(inputs: Inputs): Payments {
  const { deposits, holdings, today, days, assetOf } = inputs;
  const year = Number(today.slice(0, 4));
  const end = addDays(today, days);
  const within = (date: string): boolean => date > today && date <= end;
  const accrual = $localize`:@@dash.accrual:accrual`;

  const due = dueItems(deposits, holdings).map((item): PaymentRow => {
    if (item.kind === 'deposit') {
      const net = item.period.net;
      return rowOf(
        `due-d-${item.deposit.subject.id}-${item.date}`,
        item.deposit.subject,
        accrual,
        item.date,
        year,
        net ? money(net, assetOf(item.deposit.terms.asset)) : null,
        net ? null : 'unknown',
        true,
        today,
      );
    }
    return rowOf(
      `due-h-${item.holding.subject.id}-${item.date}-${item.payment.type}`,
      item.holding.subject,
      paymentKindText(item.payment.type),
      item.date,
      year,
      money(dueNet(item.payment), assetOf(item.payment.asset)),
      null,
      true,
      today,
    );
  });

  interface Dated {
    readonly date: string;
    readonly rank: number;
    readonly row: PaymentRow;
  }
  const ahead: Dated[] = [];
  const beyond: string[] = [];

  for (const d of deposits) {
    const next = d.due.length === 0 ? d.nextAccrual : null;
    if (!next) continue;
    if (!within(next.to)) {
      if (next.to > end) beyond.push(next.to);
      continue;
    }
    ahead.push({
      date: next.to,
      rank: 0,
      row: rowOf(
        `next-d-${d.subject.id}-${next.to}`,
        d.subject,
        accrual,
        next.to,
        year,
        next.net ? money(next.net, assetOf(d.terms.asset)) : null,
        next.net ? 'forecast' : 'unknown',
        false,
        today,
      ),
    });
  }

  const maturities = maturityItems(deposits, holdings, addDays(today, 1), days - 1);
  const redeemed = new Set(
    maturities.flatMap((m) => (m.kind === 'holding' ? [m.holding.subject.id] : [])),
  );

  for (const h of holdings) {
    const next = h.nextPayment;
    // A holding that was sold keeps its schedule, with nothing to receive.
    if (!next || signOf(next.net) === 0) continue;
    const asRedemption = next.type === 'Redemption' && redeemed.has(h.subject.id);
    if (!within(next.date)) {
      if (next.date > end) beyond.push(next.date);
      continue;
    }
    if (asRedemption) continue;
    const asset = h.bond?.faceAsset ?? h.distributions?.asset;
    ahead.push({
      date: next.date,
      rank: 0,
      row: rowOf(
        `next-h-${h.subject.id}-${next.date}-${next.type}`,
        h.subject,
        paymentKindText(next.type),
        next.date,
        year,
        asset ? money(next.net, assetOf(asset)) : null,
        asset ? (next.forecast ? 'forecast' : null) : 'unknown',
        false,
        today,
      ),
    });
  }

  for (const m of maturities) {
    if (m.kind === 'deposit') {
      const terms = m.deposit.terms;
      ahead.push({
        date: m.date,
        rank: 1,
        row: rowOf(
          `end-${m.deposit.subject.id}-${m.date}`,
          m.deposit.subject,
          terms.term && terms.autoRenew
            ? $localize`:@@dash.termEndRenews:end of term, renews`
            : $localize`:@@dash.termEnd:end of term`,
          m.date,
          year,
          null,
          null,
          false,
          today,
        ),
      });
      continue;
    }
    const h = m.holding;
    const bond = h.bond;
    if (!bond) continue;
    const face = assetOf(bond.faceAsset);
    const next = h.nextPayment;
    const amount =
      next?.type === 'Redemption' && next.date === m.date
        ? next.net
        : roundAmount(multiplyAmounts(h.units, bond.faceValue), scaleFor(face));
    ahead.push({
      date: m.date,
      rank: 1,
      row: rowOf(
        `redeem-${h.subject.id}-${m.date}`,
        h.subject,
        paymentKindText('Redemption'),
        m.date,
        year,
        money(amount, face),
        null,
        false,
        today,
      ),
    });
  }

  ahead.sort((a, b) => a.date.localeCompare(b.date) || a.rank - b.rank);
  const later = beyond.sort()[0];
  return {
    due,
    ahead: ahead.map((a) => a.row),
    next: later ? dayLabel(later, year) : null,
  };
}

/** «Найближчі виплати» as it can be shown now. */
export function presentUpcomingPayments(content: UpcomingPayments, data: CardData): CardResult {
  const status = data.status(['assets', 'accounts', 'ledger', 'deposits', 'holdings']);
  const failure = data.deposits.failure() ?? data.holdings.failure();
  if (status === 'failed' || failure) return { kind: 'failed', failure };
  if (status === 'loading') return { kind: 'loading' };
  const names = data.ledger.names();
  const chosen = content.subjects.length > 0 || content.folders.length > 0;
  const cover = coverage(content, names, data.ledger.subjectTree());
  if (!cover.exists) return { kind: 'subjectsGone' };
  const deposits = data.deposits.active().filter((d) => cover.covers(d.subject));
  const holdings = data.holdings.active().filter((h) => cover.covers(h.subject));
  if (deposits.length + holdings.length === 0) return { kind: 'noInstruments', chosen };
  const head = {
    days: content.days,
    narrowing: narrowingText(
      { ...emptyLedgerFilter, subjects: content.subjects, folders: content.folders },
      names,
    ),
  };
  const found = payments({
    deposits,
    holdings,
    today: dayKey(Date.now(), data.zone()),
    days: content.days,
    assetOf: (id) => data.assetOf(id),
  });
  if (found.due.length === 0 && found.ahead.length === 0)
    return { kind: 'nothingSoon', head, next: found.next };
  const due = found.due.slice(0, content.limit);
  const ahead = found.ahead.slice(0, Math.max(0, content.limit - due.length));
  return {
    kind: 'payments',
    head,
    dueCount: found.due.length,
    due,
    ahead,
    rest: found.due.length + found.ahead.length - due.length - ahead.length,
  };
}
