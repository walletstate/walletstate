import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import type {
  AssetId,
  EntryId,
  ItemId,
  ItemStatus,
  ItemView,
  RemapView,
} from '../../api/generated';
import { EntryLookups } from '../../core/entries/entry-lookups';
import { errorText } from '../../core/errors/error-text';
import { Wallets } from '../../core/wallet/wallets';
import { Amount } from '../../ui/amount/amount';
import { Button } from '../../ui/button/button';
import { Checkbox } from '../../ui/checkbox/checkbox';
import { Dialogs } from '../../ui/dialog/dialog';
import { Icon } from '../../ui/icon/icon';
import { Pill } from '../../ui/pill/pill';
import { ErrorState, SkeletonRows } from '../../ui/states/states';
import { Toasts } from '../../ui/toast/toast';
import { ConfirmDialog, type ConfirmData } from '../../ui/dialog/confirm-dialog';
import { ImportsStore } from './imports-store';
import { problemText, reasonText, skipText } from './outcome-text';
import { type ItemFilter, SourceFeed, canReject } from './source-feed';
import { statusText, statusTone, whenText } from './source-text';

interface Note {
  readonly text: string;
  readonly problem: boolean;
}

interface Row {
  readonly id: ItemId;
  readonly status: ItemStatus;
  readonly when: string;
  readonly title: string;
  readonly key: string | null;
  readonly account: string | null;
  readonly amount: string | null;
  readonly asset: AssetId | null;
  readonly counterpart: string | null;
  readonly unsorted: boolean;
  readonly fees: readonly {
    readonly amount: string;
    readonly asset: AssetId;
    readonly category: string;
  }[];
  readonly notes: readonly Note[];
  readonly entry: EntryId | null;
  readonly selectable: boolean;
}

/** The pills of the status filter, in the order the page shows them; «Усі» sits second. */
const filters: readonly ItemFilter[] = [
  'Pending',
  'All',
  'Committed',
  'Committing',
  'Skipped',
  'Failed',
  'Duplicate',
  'Discarded',
];

/** The items of a source: the status filter, the table, the selection and the actions on the pending ones. */
@Component({
  selector: 'ws-source-items',
  imports: [Amount, Button, Checkbox, ErrorState, Icon, Pill, RouterLink, SkeletonRows],
  templateUrl: './source-items.html',
  styleUrl: './source-items.css',
})
export class SourceItems {
  protected readonly feed = inject(SourceFeed);
  private readonly accounts = inject(EntryLookups);
  private readonly store = inject(ImportsStore);
  private readonly wallets = inject(Wallets);
  private readonly dialogs = inject(Dialogs);
  private readonly toasts = inject(Toasts);

  protected readonly filters = filters;

  protected readonly pending = computed(() => this.feed.source()?.pending ?? 0);
  protected readonly selectedCount = computed(() => this.feed.selected().size);
  protected readonly allSelected = computed(
    () =>
      this.feed.pending().length > 0 &&
      this.feed.pending().every((i) => this.feed.isSelected(i.id)),
  );

  private readonly mapper = computed(() =>
    this.store.mappers().find((m) => m.id === this.feed.source()?.mapper),
  );

  protected readonly rows = computed<readonly Row[]>(() => {
    // The accounts load on their own; rows are named again once they are here.
    this.accounts.accounts();
    return this.feed.items().map((item) => this.row(item));
  });

  protected filterText(filter: ItemFilter): string {
    switch (filter) {
      case 'All':
        return $localize`:@@item.filterAll:All`;
      case 'Pending': {
        const n = this.pending();
        return $localize`:@@item.filterPending:Pending · ${n}:count:`;
      }
      default: {
        const status = statusText(filter);
        const n = this.feed.source()?.counts.find((c) => c.status === filter)?.count ?? 0;
        return $localize`:@@item.filterCount:${status}:status: · ${n}:count:`;
      }
    }
  }

  protected statusText(status: ItemStatus): string {
    return statusText(status);
  }

  protected tone(status: ItemStatus) {
    return statusTone(status);
  }

  protected assetOf(id: AssetId) {
    return this.accounts.assetOf(id);
  }

  private row(item: ItemView): Row {
    const zone = this.wallets.zone();
    const unsorted = this.accounts.accounts().find((a) => a.role === 'Unsorted')?.id;
    const notes: Note[] = item.problems.map((p) => ({
      text: $localize`:@@preview.fieldProblem:Field ${p.field}:field:: ${reasonText(p.reason)}:reason:`,
      problem: false,
    }));
    const base = {
      id: item.id,
      status: item.status,
      key: item.dedupKey ?? null,
      entry: item.entry ?? null,
      selectable: canReject(item),
    };
    if (item.outcome.kind === 'Skipped') {
      const bindings = this.mapper()?.bindings;
      const bound = bindings?.description;
      const lookupId = bindings?.account.lookup;
      const lookup = lookupId ? this.store.lookups().find((l) => l.id === lookupId)?.name : null;
      const { text, hint } = skipText(item.outcome.reason, lookup ?? null);
      return {
        ...base,
        when: whenText(item.receivedAt, zone),
        title: (bound ? item.fields.find((f) => f.name === bound)?.value : null) ?? '—',
        account: null,
        amount: null,
        asset: null,
        counterpart: null,
        unsorted: false,
        fees: [],
        notes: [
          { text, problem: false },
          ...(hint ? [{ text: hint, problem: false }] : []),
          ...notes,
        ],
      };
    }
    const { draft, problems } = item.outcome;
    const [owner, other, ...fees] = draft.postings;
    const feeRows = Array.from({ length: Math.floor(fees.length / 2) }, (_, i) => {
      const own = fees[2 * i];
      const category = fees[2 * i + 1];
      return own && category
        ? [
            {
              amount: own.amount,
              asset: own.asset,
              category: this.accounts.nameOf(category.account),
            },
          ]
        : [];
    }).flat();
    const status = [
      ...problems.map((p) => ({ text: problemText(p, this.accounts), problem: true })),
      ...notes,
    ];
    return {
      ...base,
      when: whenText(draft.datetime, zone),
      title: draft.description ?? '—',
      account: owner ? this.accounts.nameOf(owner.account) : null,
      amount: owner?.amount ?? null,
      asset: owner?.asset ?? null,
      counterpart: other ? this.accounts.nameOf(other.account) : null,
      unsorted: !!other && other.account === unsorted,
      fees: feeRows,
      notes: status,
    };
  }

  /** What the note under a row says for the row's own status; the entry link and the commit hint are not notes of a draft. */
  protected statusNote(row: Row): string | null {
    switch (row.status) {
      case 'Duplicate':
        return row.key
          ? $localize`:@@item.noteDuplicate:The source already has an item with the key ${row.key}:key:.`
          : null;
      case 'Committing':
        return $localize`:@@item.noteCommitting:Writing was interrupted. Check the entries and reject the item if the entry is already there.`;
      default:
        return null;
    }
  }

  protected setFilter(filter: ItemFilter): void {
    this.feed.setFilter(filter);
  }

  protected reload(): void {
    void this.feed.refresh();
  }

  protected more(): void {
    void this.feed.more();
  }

  private ask(data: ConfirmData): Promise<boolean> {
    return firstValueFrom(this.dialogs.open<boolean, ConfirmData>(ConfirmDialog, data).closed, {
      defaultValue: false,
    }).then((yes) => yes === true);
  }

  protected async commitSelected(): Promise<void> {
    await this.commit([...this.feed.selected()]);
  }

  protected async commit(ids: readonly ItemId[] | null): Promise<void> {
    const r = await this.feed.commit(ids);
    if (!r) return;
    if (!r.ok) {
      this.toasts.show(
        'err',
        $localize`:@@item.commitFailed:Could not write`,
        errorText(r.failure).message,
      );
      return;
    }
    const written = r.value.filter((i) => i.status === 'Committed').length;
    const failed = r.value.filter((i) => i.status === 'Failed').length;
    const text = [
      $localize`:@@item.resultCommitted:Written: ${written}:count:`,
      ...(failed ? [$localize`:@@item.resultFailed:Failed: ${failed}:count:`] : []),
    ].join(' · ');
    this.toasts.show(failed ? 'err' : 'ok', $localize`:@@item.commitDone:Items written`, text);
  }

  protected async discardSelected(): Promise<void> {
    await this.discard([...this.feed.selected()]);
  }

  protected async discardAll(): Promise<void> {
    const yes = await this.ask({
      heading: $localize`:@@item.discardAllHeading:Reject all pending items?`,
      text: $localize`:@@item.discardAllText:Every pending item of this source will be rejected. Nothing is written.`,
      confirm: $localize`:@@item.discardAll:Reject all`,
      danger: true,
    });
    if (yes) await this.discard(null);
  }

  private async discard(ids: readonly ItemId[] | null): Promise<void> {
    const r = await this.feed.discard(ids);
    if (!r) return;
    if (!r.ok) {
      this.toasts.show(
        'err',
        $localize`:@@item.discardFailed:Could not reject`,
        errorText(r.failure).message,
      );
      return;
    }
    const n = r.value.length;
    this.toasts.show(
      'ok',
      $localize`:@@item.discardDone:Items rejected`,
      $localize`:@@item.resultDiscarded:Rejected: ${n}:count:`,
    );
  }

  protected async remap(): Promise<void> {
    const yes = await this.ask({
      heading: $localize`:@@source.remapHeading:Re-map the source?`,
      text: $localize`:@@source.remapText:Skipped, failed, duplicate and pending items will be mapped again with the current mapper. They become pending: write them yourself. Written and rejected items do not change.`,
      confirm: $localize`:@@source.remap:Re-map`,
    });
    if (!yes) return;
    const r = await this.feed.remap();
    if (!r) return;
    if (!r.ok) {
      this.toasts.show(
        'err',
        $localize`:@@source.remapFailed:Could not re-map`,
        errorText(r.failure).message,
      );
      return;
    }
    this.toasts.show(
      'ok',
      $localize`:@@source.remapDone:Re-mapped`,
      remapText(r.value) || $localize`:@@source.remapNothing:No items to map.`,
    );
  }
}

/** «Очікує: 2 · Пропущено: 1»: the statuses the re-mapping left items in. */
const remapText = (view: RemapView): string =>
  view.counts
    .filter((c) => c.count > 0)
    .map((c) => `${statusText(c.status)}: ${c.count}`)
    .join(' · ');
