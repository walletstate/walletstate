import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';

import type { AssetId, EntryId, EntryView, MergeView, PairView } from '../../../api/generated';
import { SessionStore } from '../../../core/auth/session';
import { EntriesStore } from '../../../core/entries/entries-store';
import { EntryLookups } from '../../../core/entries/entry-lookups';
import { kindName } from '../../../core/entries/entry-labels';
import { entryAmounts, groupByDay } from '../../../core/entries/entry-shape';
import {
  dayKey,
  dayText,
  shortDayText,
  timeOf,
  weekdayText,
} from '../../../core/entries/entry-time';
import { NewEntry } from '../../../core/entries/new-entry';
import { halfOf, isHolding, pairOf } from '../../../core/entries/transfer-pair';
import { errorText } from '../../../core/errors/error-text';
import { formatAmount } from '../../../core/format/amount';
import type { ApiFailure } from '../../../core/http/api-failure';
import { Wallets } from '../../../core/wallet/wallets';
import { WalletAssetsStore } from '../../../core/wallet-assets/wallet-assets-store';
import { Amount } from '../../../ui/amount/amount';
import { Button } from '../../../ui/button/button';
import { Chip } from '../../../ui/chip/chip';
import { Icon } from '../../../ui/icon/icon';
import { Pill } from '../../../ui/pill/pill';
import { Empty, ErrorState, SkeletonRows } from '../../../ui/states/states';
import { type TabOption, Tabs } from '../../../ui/tabs/tabs';
import { Toasts } from '../../../ui/toast/toast';
import { UndoMerge } from './undo-merge';
import { reasonText } from './unsorted-text';
import { UnsortedStore } from './unsorted-store';
import { SessionNames } from './session-names';

type Tab = 'sort' | 'merged';

interface HalfRow {
  readonly id: EntryId;
  readonly title: string;
  readonly line: string;
  readonly amount: string;
  readonly asset: AssetId;
  readonly positive: boolean;
}

interface PairRow {
  readonly key: string;
  readonly outgoing: HalfRow;
  readonly incoming: HalfRow;
  readonly pair: PairView;
  readonly variants: number;
  readonly note: { readonly title: string; readonly out: boolean } | null;
}

interface QueueRow {
  readonly entry: EntryView;
  readonly title: string;
  readonly sub: string;
  readonly out: boolean;
  readonly amounts: ReturnType<typeof entryAmounts>;
}

interface MergedRow {
  readonly merge: MergeView;
  readonly title: string;
  readonly path: string;
  readonly merged: string;
  readonly amount: ReturnType<typeof entryAmounts>;
}

/** «Нерозібране»: the balance of `Unsorted`, the proposed pairs, the queue to sort out and the merged transfers. */
@Component({
  selector: 'ws-unsorted-page',
  imports: [
    Amount,
    NgTemplateOutlet,
    Button,
    Chip,
    Empty,
    ErrorState,
    Icon,
    Pill,
    RouterLink,
    SkeletonRows,
    Tabs,
  ],
  templateUrl: './unsorted-page.html',
})
export class UnsortedPage {
  protected readonly store = inject(UnsortedStore);
  protected readonly lookups = inject(EntryLookups);
  private readonly walletAssets = inject(WalletAssetsStore);
  private readonly session = inject(SessionStore);
  private readonly wallets = inject(Wallets);
  private readonly newEntry = inject(NewEntry);
  private readonly toasts = inject(Toasts);
  private readonly undoMerge = inject(UndoMerge);
  private readonly names = inject(SessionNames);
  private readonly entries = inject(EntriesStore);
  private seenWrites = this.entries.written();

  protected readonly tab = signal<Tab>('sort');
  protected readonly selected = signal<readonly EntryId[]>([]);
  protected readonly busy = signal(false);

  protected readonly tabs = computed<readonly TabOption<Tab>[]>(() => [
    {
      value: 'sort',
      label: $localize`:@@unsorted.tabSort:To sort out`,
      badge: this.store.count() ?? 0,
    },
    { value: 'merged', label: $localize`:@@unsorted.tabMerged:Merged` },
  ]);

  protected readonly status = computed(() => {
    const parts = [this.store.status(), this.lookups.status(), this.walletAssets.status()];
    return parts.includes('failed') ? 'failed' : parts.includes('loading') ? 'loading' : 'ready';
  });
  protected readonly failure = computed<ApiFailure<never> | null>(
    () =>
      (this.store.failure() ??
        this.lookups.failure() ??
        this.walletAssets.failure()) as ApiFailure<never> | null,
  );

  protected readonly balances = computed(() => this.store.summary()?.balances ?? []);
  protected readonly asset = (id: AssetId) => this.lookups.assetOf(id);

  private zone(): string {
    return this.wallets.zone();
  }

  private money(amount: string, asset: AssetId, plus = false): string {
    const shown = formatAmount(amount, this.lookups.assetOf(asset)).shown;
    return plus && !amount.startsWith('-') ? `+${shown}` : shown;
  }

  /** The account that holds the money of the entry: the first of its holding accounts, else its first posting's. */
  private accountName(e: EntryView): string {
    const account = halfOf(e, this.lookups.index())?.holdings[0] ?? e.postings[0]?.account;
    return account ? this.lookups.nameOf(account) : '…';
  }

  private half(e: EntryView): HalfRow {
    const index = this.lookups.index();
    const half = halfOf(e, index);
    const account = half?.holdings[0] ?? e.postings[0]?.account;
    const shown = entryAmounts(e, index)[0];
    const day = dayKey(e.datetime, this.zone());
    const year = Number(dayKey(Date.now(), this.zone()).slice(0, 4));
    const when = `${shortDayText(day, year)}, ${timeOf(e.datetime, this.zone())}`;
    return {
      id: e.id,
      title: account ? this.lookups.nameOf(account) : '…',
      line: e.description ? `${when} · ${e.description}` : when,
      amount: shown?.amount ?? '0',
      asset: shown?.asset ?? ('' as AssetId),
      positive: shown?.tone === 'pos',
    };
  }

  protected readonly pairs = computed<PairRow[]>(() => {
    const list = this.store.pairs();
    const seen = new Set<EntryId>();
    const count = new Map<EntryId, number>();
    for (const p of list)
      for (const id of [p.outgoing.id, p.incoming.id]) count.set(id, (count.get(id) ?? 0) + 1);
    return list.map((p) => {
      const later = [p.outgoing, p.incoming].filter((e) => seen.has(e.id));
      [p.outgoing.id, p.incoming.id].forEach((id) => seen.add(id));
      const sharedEntry = later.find((e) => e.id === p.outgoing.id) ?? later[0] ?? null;
      const variants = sharedEntry ? (count.get(sharedEntry.id) ?? 1) : 1;
      return {
        key: `${p.outgoing.id}-${p.incoming.id}`,
        outgoing: this.half(p.outgoing),
        incoming: this.half(p.incoming),
        pair: p,
        variants,
        note: sharedEntry
          ? {
              title: sharedEntry.description || this.accountName(sharedEntry),
              out: sharedEntry.id === p.outgoing.id,
            }
          : null,
      };
    });
  });

  protected readonly days = computed(() => {
    const zone = this.zone();
    const today = dayKey(Date.now(), zone);
    const year = Number(today.slice(0, 4));
    const index = this.lookups.index();
    return groupByDay(this.store.queue(), zone).map((g) => {
      const date = dayText(g.day, year);
      return {
        day: g.day,
        heading:
          g.day === today
            ? $localize`:@@unsorted.today:Today, ${date}:date:`
            : `${weekdayText(g.day)}, ${date}`,
        rows: g.items.map<QueueRow>((e) => {
          const half = halfOf(e, index);
          const shown = entryAmounts(e, index);
          const account = half?.holdings[0] ?? e.postings[0]?.account;
          return {
            entry: e,
            title: e.description || kindName(e.kind),
            sub: `${account ? this.lookups.nameOf(account) : ''} · ${timeOf(e.datetime, zone)}`,
            out: half ? !half.unsorted.startsWith('-') : shown[0]?.tone !== 'pos',
            amounts: shown,
          };
        }),
      };
    });
  });

  private mergedText(when: string, by: string | null): string {
    const base = $localize`:@@unsorted.mergedAt:Merged ${when}:when:`;
    return by ? `${base} · ${by}` : base;
  }

  protected readonly mergedRows = computed<MergedRow[]>(() => {
    const index = this.lookups.index();
    const zone = this.zone();
    const year = Number(dayKey(Date.now(), zone).slice(0, 4));
    const when = (instant: string) =>
      `${shortDayText(dayKey(instant, zone), year)}, ${timeOf(instant, zone)}`;
    return this.store.merges().map((m) => {
      const form = m.entry.postings.filter((p) => isHolding(index, p.account));
      const from = form.find((p) => p.amount.startsWith('-'))?.account;
      const to = form.find((p) => !p.amount.startsWith('-'))?.account;
      return {
        merge: m,
        title: m.entry.description || kindName(m.entry.kind),
        path:
          from && to
            ? `${this.lookups.nameOf(from)} → ${this.lookups.nameOf(to)} · ${when(m.entry.datetime)}`
            : when(m.entry.datetime),
        merged: this.mergedText(
          when(m.mergedAt),
          m.automatic ? null : this.names.nameOf(m.mergedBy),
        ),
        amount: entryAmounts(m.entry, index),
      };
    });
  });

  /** The two chosen entries: what they would make, or why they are not a pair. */
  protected readonly selection = computed(() => {
    const chosen = this.selected()
      .map((id) => this.store.queue().find((e) => e.id === id))
      .filter((e): e is EntryView => !!e);
    const [a, b] = chosen;
    if (!a || !b)
      return {
        count: chosen.length,
        ok: false,
        text: $localize`:@@unsorted.chooseOne:Choose one more entry to merge them`,
        pair: null,
      };
    const v = pairOf(a, b, this.lookups.index());
    if (!v.pair)
      return {
        count: 2,
        ok: false,
        text: reasonText(v, (x, asset) => this.money(x, asset, true)),
        pair: null,
      };
    const from = this.accountName(v.outgoing.entry);
    const to = this.accountName(v.incoming.entry);
    const money = this.money(v.outgoing.unsorted, v.outgoing.asset);
    return {
      count: 2,
      ok: true,
      text: $localize`:@@unsorted.willMake:Transfer ${from}:from: → ${to}:to:, ${money}:amount:`,
      pair: { outgoing: v.outgoing.entry, incoming: v.incoming.entry },
    };
  });

  constructor() {
    effect(() => {
      const wallet = this.session.session()?.walletId ?? null;
      untracked(() => {
        this.store.enter(wallet);
        this.lookups.enter(wallet);
        this.walletAssets.enter(wallet);
        void this.store.load(this.tab() === 'merged');
      });
    });
    effect(() => {
      const written = this.entries.written();
      untracked(() => {
        if (written === this.seenWrites) return;
        this.seenWrites = written;
        void this.store.refresh();
      });
    });
    effect(() => {
      const ids = new Set(this.store.queue().map((e) => e.id));
      untracked(() => {
        const kept = this.selected().filter((id) => ids.has(id));
        if (kept.length !== this.selected().length) this.selected.set(kept);
      });
    });
  }

  protected showTab(tab: Tab): void {
    this.tab.set(tab);
    if (tab !== 'merged') return;
    void (this.store.mergesStatus() === 'ready'
      ? this.store.refreshMerges()
      : this.store.loadMerges());
  }

  protected isSelected(id: EntryId): boolean {
    return this.selected().includes(id);
  }

  protected toggle(id: EntryId): void {
    this.selected.update((s) =>
      s.includes(id) ? s.filter((x) => x !== id) : s.length < 2 ? [...s, id] : s,
    );
  }

  protected clearSelection(): void {
    this.selected.set([]);
  }

  protected checkLabel(title: string): string {
    return $localize`:@@unsorted.select:Select: ${title}:title:`;
  }

  protected mergeLabel(what: string): string {
    return $localize`:@@unsorted.mergeLabel:Merge: ${what}:what:`;
  }

  protected dismissLabel(what: string): string {
    return $localize`:@@unsorted.dismissLabel:Not a pair: ${what}:what:`;
  }

  protected completeLabel(title: string): string {
    return $localize`:@@unsorted.completeLabel:Complete: ${title}:title:`;
  }

  protected undoLabel(title: string): string {
    return $localize`:@@unsorted.undoLabel:Unmerge: ${title}:title:`;
  }

  /** What a screen reader hears when the choice changes. */
  protected readonly announcement = computed(() => {
    const n = this.selected().length;
    return n === 0
      ? ''
      : `${$localize`:@@unsorted.chosenAnnounce:Chosen ${n}:count:`}. ${this.selection().text}`;
  });

  protected reload(): void {
    void this.store.load(this.tab() === 'merged');
    void this.lookups.load();
    void this.walletAssets.load();
  }

  private fail(title: string, failure: ApiFailure<never>): void {
    this.toasts.show('err', title, errorText(failure).message);
  }

  protected async merge(outgoing: EntryView, incoming: EntryView): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    const r = await this.store.merge(outgoing, incoming);
    this.busy.set(false);
    if (!r.ok) {
      this.fail($localize`:@@unsorted.mergeFailed:Could not merge`, r.failure as ApiFailure<never>);
      return;
    }
    this.selected.set([]);
    const merged = r.value;
    const from = this.accountName(outgoing);
    const to = this.accountName(incoming);
    const half = halfOf(outgoing, this.lookups.index());
    const money = half ? this.money(half.unsorted, half.asset) : '';
    const toast = this.toasts.show(
      'ok',
      $localize`:@@unsorted.merged:Merged into a transfer`,
      $localize`:@@unsorted.mergedText:${from}:from: → ${to}:to:, ${money}:amount:`,
      10000,
      {
        label: $localize`:@@common.cancel:Cancel`,
        run: () => void this.undoMerge.undo(merged.id, merged.version),
      },
    );
    this.undoMerge.offeredBy(merged.id, toast);
    this.focusAfterChange('un-pairs', 'un-queue');
  }

  protected async dismiss(p: PairView): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    const r = await this.store.dismiss(p.outgoing.id, p.incoming.id);
    this.busy.set(false);
    if (!r.ok)
      this.fail(
        $localize`:@@unsorted.dismissFailed:Could not dismiss the pair`,
        r.failure as ApiFailure<never>,
      );
    else this.focusAfterChange('un-pairs', 'un-queue');
  }

  protected mergeSelected(): void {
    const pair = this.selection().pair;
    if (pair) void this.merge(pair.outgoing, pair.incoming);
  }

  protected complete(entry: EntryView): void {
    this.newEntry.edit(entry).closed.subscribe((saved) => {
      if (saved) this.focusAfterChange('un-queue');
    });
  }

  protected async unmerge(m: MergeView): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    const done = await this.undoMerge.run(m);
    this.busy.set(false);
    if (done) this.focusAfterChange('un-merged');
  }

  /** The row that had the focus is gone: the focus goes to the first of these headings that is still shown, else the open tab. */
  private focusAfterChange(...ids: string[]): void {
    setTimeout(() => {
      const target =
        ids.map((id) => document.getElementById(id)).find((e) => !!e) ??
        document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      target?.focus();
    }, 50);
  }
}
