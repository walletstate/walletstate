import type { DepositOverview, HoldingOverview, SubjectView } from '../../../api/generated';
import { dayMonth, percentText, shortDate } from '../../../core/deposits/deposit-text';
import { FolderLeaves, type LeafOps } from '../../../core/folders/folder-leaves';
import type { FolderTree } from '../../../core/folders/folder-tree';
import { paymentKindText, unitsText } from '../../../core/holdings/holding-text';
import { subjectOrder } from '../../../core/subjects/subject-order';
import type { TreeNode } from '../../../ui/tree/tree';
import { retiredPill } from '../account/account-labels';

/** The id of a subject's row; folders use their own ids. */
export const subjectNodeId = subjectOrder.nodeId;

/** A deposit's row: the maturity (or «no term») before the account, and its current rate as a pill. */
function depositNote(d: DepositOverview): { text: string; accent: boolean } {
  return d.currentRate
    ? { text: percentText(d.currentRate), accent: true }
    : { text: $localize`:@@deposit.noRate:no rate`, accent: false };
}

function depositText(d: DepositOverview): string {
  if (d.nextMaturity) return $localize`:@@deposit.until:until ${shortDate(d.nextMaturity)}:date:`;
  return d.matured
    ? $localize`:@@deposit.matured:matured`
    : $localize`:@@deposit.noTermShort:no term`;
}

/** A holding's row after its ticker: the units held as a pill and the next payment, «купон 9 гру» or «виплата 20 лип · прогноз». */
function holdingNotes(h: HoldingOverview): { text: string; accent?: boolean }[] {
  const next = h.nextPayment;
  const forecast = next?.forecast ? ` · ${$localize`:@@deposit.forecast:forecast`}` : '';
  return [
    { text: unitsText(h.units), accent: true },
    ...(next
      ? [{ text: `${paymentKindText(next.type)} ${dayMonth(next.date)}${forecast}` }]
      : [{ text: $localize`:@@holding.noPayments:no payments` }]),
  ];
}

/** What the tree needs to know about a subject beyond the subject: its deposit or holding, and whether payout settings can be set. */
export interface SubjectExtras {
  readonly depositOf: (subject: SubjectView) => DepositOverview | undefined;
  readonly holdingOf: (subject: SubjectView) => HoldingOverview | undefined;
  /** Linked to an asset that pays income, so «Налаштування виплат…» applies. */
  readonly paysOut: (subject: SubjectView) => boolean;
}

const noExtras: SubjectExtras = {
  depositOf: () => undefined,
  holdingOf: () => undefined,
  paysOut: () => false,
};

function subjectOps(
  linkText: (subject: SubjectView) => string,
  extras: SubjectExtras,
): LeafOps<SubjectView> {
  return {
    ...subjectOrder,
    node: (s): TreeNode => {
      const deposit = extras.depositOf(s);
      const holding = extras.holdingOf(s);
      const unset = !holding && extras.paysOut(s);
      return {
        id: subjectNodeId(s),
        label: s.name,
        icon: 'target',
        ...(s.icon ? { iconId: s.icon } : {}),
        iconTone: 'accent',
        account: true,
        link: ['/subjects', s.id],
        tickers: deposit ? `${depositText(deposit)} · ${linkText(s)}` : linkText(s),
        ...(deposit
          ? { notes: [depositNote(deposit)] }
          : holding
            ? { notes: holdingNotes(holding) }
            : unset
              ? { notes: [{ text: $localize`:@@holding.unset:no payout settings` }] }
              : {}),
        ...(s.tags.length ? { tags: s.tags } : {}),
        ...(s.isActive ? {} : { pills: [retiredPill()], dimmed: true }),
      };
    },
  };
}

/** The «Об'єкти» tab: the subject folders with the subjects inside; `linkText` tells what a subject is linked to. */
export type SubjectsTab = FolderLeaves<SubjectView>;

export function subjectsTree(
  folders: FolderTree,
  subjects: readonly SubjectView[],
  showRetired: boolean,
  linkText: (subject: SubjectView) => string,
  extras: Partial<SubjectExtras> = {},
): SubjectsTab {
  return new FolderLeaves(
    folders,
    subjects,
    subjectOps(linkText, { ...noExtras, ...extras }),
    showRetired,
  );
}
