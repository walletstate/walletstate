import { Injectable, inject } from '@angular/core';

import type {
  AssetId,
  EntryId,
  EntryVersionView,
  EntryView,
  MergeView,
} from '../../../api/generated';
import { EntriesStore } from '../../../core/entries/entries-store';
import { entryFailureToast, kindName } from '../../../core/entries/entry-labels';
import { EntryLookups } from '../../../core/entries/entry-lookups';
import { entryAmounts } from '../../../core/entries/entry-shape';
import { timeOf } from '../../../core/entries/entry-time';
import { halfOf } from '../../../core/entries/transfer-pair';
import { formatAmount } from '../../../core/format/amount';
import { Wallets } from '../../../core/wallet/wallets';
import { Dialogs } from '../../../ui/dialog/dialog';
import { Toasts } from '../../../ui/toast/toast';
import { type HalfLine, UndoMergeDialog, type UndoMergeData } from './undo-merge-dialog';
import { UnsortedStore } from './unsorted-store';

/** Undoing a merge from the page of the transfer or from the list of merges: the confirmation, the call and the toast. */
@Injectable({ providedIn: 'root' })
export class UndoMerge {
  private readonly dialogs = inject(Dialogs);
  private readonly toasts = inject(Toasts);
  private readonly entries = inject(EntriesStore);
  private readonly store = inject(UnsortedStore);
  private readonly lookups = inject(EntryLookups);
  private readonly wallets = inject(Wallets);

  /** The toasts that offer to undo a merge; they outlive the page that showed them. */
  private readonly offers = new Map<EntryId, number>();

  offeredBy(entry: EntryId, toast: number): void {
    this.offers.set(entry, toast);
  }

  /** Asks, then undoes; true when both halves are back. */
  async run(merge: MergeView, versionNow: number = merge.entry.version): Promise<boolean> {
    const data = await this.describe(merge);
    const yes = await new Promise<boolean>((resolve) =>
      this.dialogs
        .open<boolean, UndoMergeData>(UndoMergeDialog, data)
        .closed.subscribe((r) => resolve(r === true)),
    );
    if (!yes) return false;
    return this.undo(merge.entry.id, versionNow);
  }

  async undo(entry: EntryId, version: number): Promise<boolean> {
    const r = await this.store.undo(entry, version);
    if (!r.ok) {
      entryFailureToast(
        this.toasts,
        $localize`:@@unsorted.undoFailed:Could not unmerge the transfer`,
        r.failure,
      );
      return false;
    }
    const offer = this.offers.get(entry);
    if (offer !== undefined) this.toasts.dismiss(offer);
    this.offers.delete(entry);
    this.toasts.show(
      'ok',
      $localize`:@@unsorted.undone:Unmerged`,
      $localize`:@@unsorted.undoneText:Both entries are in the queue again`,
    );
    return true;
  }

  private money(amount: string, asset: string, plus = false): string {
    const shown = formatAmount(amount, this.lookups.assetOf(asset as AssetId)).shown;
    return plus && !amount.startsWith('-') ? `+${shown}` : shown;
  }

  private async describe(merge: MergeView): Promise<UndoMergeData> {
    const index = this.lookups.index();
    const amount =
      entryAmounts(merge.entry, index)
        .map((a) => this.money(a.amount, a.asset))
        .join(', ') || '—';
    const [transfer, absorbed] = await Promise.all([
      this.entries.versions(merge.entry.id),
      this.entries.versions(merge.absorbed),
    ]);
    if (!transfer.ok || !absorbed.ok) return { amount, halves: null, edited: false };
    const marker = absorbed.value.find((v) => v.deleted);
    const incoming = absorbed.value.find((v) => !v.deleted && v.entry);
    const written = transfer.value.filter((v) => !v.deleted && v.entry);
    const mergeVersion = marker ? nearest(written, Date.parse(marker.updatedAt)) : undefined;
    const outgoing = mergeVersion
      ? transfer.value.find((v) => v.version === mergeVersion.version - 1)
      : undefined;
    const edited = !!mergeVersion && mergeVersion.version !== merge.entry.version;
    const lines = [outgoing, incoming].flatMap((v) => (v?.entry ? [this.line(v.entry)] : []));
    return { amount, halves: lines.length === 2 ? lines : null, edited };
  }

  private line(entry: EntryView): HalfLine {
    const half = halfOf(entry, this.lookups.index());
    const account = half?.holdings[0] ?? entry.postings[0]?.account;
    const shown = entryAmounts(entry, this.lookups.index())[0];
    return {
      title: entry.description || kindName(entry.kind),
      sub: `${account ? this.lookups.nameOf(account) : ''} · ${timeOf(entry.datetime, this.wallets.zone())}`,
      amount: shown ? this.money(shown.amount, shown.asset, true) : '—',
      positive: shown?.tone === 'pos',
    };
  }
}

function nearest(versions: readonly EntryVersionView[], at: number): EntryVersionView | undefined {
  return [...versions].sort(
    (a, b) => Math.abs(Date.parse(a.updatedAt) - at) - Math.abs(Date.parse(b.updatedAt) - at),
  )[0];
}
