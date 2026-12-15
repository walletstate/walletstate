import type { DedupKey, ItemStatus } from '../../api/generated';
import { dayBefore, dayKey, shortDateTimeOf, timeOf } from '../../core/entries/entry-time';

export const itemStatuses: readonly ItemStatus[] = [
  'Pending',
  'Committing',
  'Committed',
  'Discarded',
  'Duplicate',
  'Skipped',
  'Failed',
];

/** The word on an item's pill. */
export function statusText(status: ItemStatus): string {
  switch (status) {
    case 'Pending':
      return $localize`:@@item.statusPending:Pending`;
    case 'Committing':
      return $localize`:@@item.statusCommitting:Committing`;
    case 'Committed':
      return $localize`:@@item.statusCommitted:Committed`;
    case 'Discarded':
      return $localize`:@@item.statusDiscarded:Discarded`;
    case 'Duplicate':
      return $localize`:@@item.statusDuplicate:Duplicate`;
    case 'Skipped':
      return $localize`:@@item.statusSkipped:Skipped`;
    case 'Failed':
      return $localize`:@@item.statusFailed:Failed`;
  }
}

export type StatusTone = 'accent' | 'warn' | 'pos' | 'neg' | 'neutral';

export function statusTone(status: ItemStatus): StatusTone {
  switch (status) {
    case 'Pending':
      return 'accent';
    case 'Committing':
      return 'warn';
    case 'Committed':
      return 'pos';
    case 'Failed':
      return 'neg';
    default:
      return 'neutral';
  }
}

export type DedupKind = DedupKey['kind'];

export const dedupLabels: Record<DedupKind, () => string> = {
  Field: () => $localize`:@@source.dedupField:Field`,
  Fields: () => $localize`:@@source.dedupFields:Several fields`,
  RowHash: () => $localize`:@@source.dedupRowHash:Row hash`,
  PayloadHash: () => $localize`:@@source.dedupPayloadHash:Delivery hash`,
};

/** «сьогодні 14:05», «вчора 09:15», otherwise the date. */
export function whenText(instant: string, zone: string): string {
  const today = dayKey(Date.now(), zone);
  const day = dayKey(instant, zone);
  if (day === today) return $localize`:@@source.today:today ${timeOf(instant, zone)}:time:`;
  if (day === dayBefore(today))
    return $localize`:@@source.yesterday:yesterday ${timeOf(instant, zone)}:time:`;
  return shortDateTimeOf(instant, zone);
}
