import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import type { AssetId, EntryView, Tag as TagValue } from '../../api/generated';
import { SessionStore } from '../../core/auth/session';
import { BalancesStore } from '../../core/entries/balances-store';
import { EntriesStore } from '../../core/entries/entries-store';
import { entryLine } from '../../core/entries/entry-line';
import { kindText } from '../../core/entries/entry-text';
import { EntryLookups } from '../../core/entries/entry-lookups';
import { type ShownAmount, groupByDay } from '../../core/entries/entry-shape';
import { dayBefore, dayKey, dayText, timeOf } from '../../core/entries/entry-time';
import { NewEntry } from '../../core/entries/new-entry';
import { LedgerFilterRoute } from '../../core/ledger-filter/ledger-filter-route';
import { LedgerLookups } from '../../core/ledger-filter/ledger-lookups';
import { hasTag } from '../../core/tags/tag-filter';
import { watchWidth } from '../../core/page/breakpoints';
import { startAfterChange } from '../../core/page/start-after-change';
import { Wallets } from '../../core/wallet/wallets';
import { WalletAssetsStore } from '../../core/wallet-assets/wallet-assets-store';
import { Amount } from '../../ui/amount/amount';
import { Button } from '../../ui/button/button';
import { Chip } from '../../ui/chip/chip';
import { Icon } from '../../ui/icon/icon';
import type { IconName } from '../../ui/icon/icons';
import { FiltersButton } from '../../ui/ledger-filter/filters-button';
import { LedgerFilterPanel } from '../../ui/ledger-filter/ledger-filter';
import { LedgerScreen } from '../../ui/ledger-filter/ledger-screen';
import { ActiveFilters } from '../../ui/tag-filter/active-filters';
import { TagOverflow } from '../../ui/tag/tag-overflow';
import { TagOverflowHost } from '../../ui/tag/tag-overflow-host';
import { Empty, ErrorState, SkeletonRows } from '../../ui/states/states';
import { UnsortedStore } from './unsorted/unsorted-store';

interface Row {
  readonly id: string;
  readonly title: string;
  readonly sub: string;
  readonly icon: IconName;
  readonly tone: 'pos' | 'neutral';
  readonly amounts: readonly ShownAmount[];
  /** The entry's tags, then the posting tag that matched the filter. */
  readonly shownTags: readonly TagValue[];
  /** While a filter is on and an entry matched through one of its postings: that posting's tag and account. */
  readonly via: { readonly tag: TagValue; readonly account: string } | null;
}

interface Group {
  readonly day: string;
  readonly heading: string;
  readonly rows: readonly Row[];
}

/** «Операції»: the wallet's entries newest first, grouped by day, page by page. */
@Component({
  selector: 'ws-entries-page',
  imports: [
    ActiveFilters,
    Amount,
    Button,
    Chip,
    Empty,
    ErrorState,
    FiltersButton,
    Icon,
    LedgerFilterPanel,
    RouterLink,
    SkeletonRows,
    TagOverflow,
    TagOverflowHost,
  ],
  providers: [LedgerFilterRoute, LedgerScreen],
  templateUrl: './entries-page.html',
})
export class EntriesPage {
  protected readonly store = inject(EntriesStore);
  protected readonly lookups = inject(EntryLookups);
  private readonly walletAssets = inject(WalletAssetsStore);
  private readonly balances = inject(BalancesStore);
  private readonly session = inject(SessionStore);
  private readonly wallets = inject(Wallets);
  private readonly newEntry = inject(NewEntry);
  private readonly ledgerLookups = inject(LedgerLookups);
  protected readonly unsorted = inject(UnsortedStore);
  protected readonly screen = inject(LedgerScreen);
  protected readonly filter = this.screen.filter;

  private readonly page = viewChild<ElementRef<HTMLElement>>('page');
  /** The filter column needs a page of 1176 px (272 px column, the gap and 880 px for tabular rows). */
  protected readonly withColumn = watchWidth(() => this.page(), 1176);
  /** Whether the filters were ever shown: they stay while a changed filter loads, so focus is not lost. */
  private readonly shown = signal(false);

  protected readonly status = computed(() => {
    const parts = [
      this.store.status(),
      this.lookups.status(),
      this.walletAssets.status(),
      this.ledgerLookups.status(),
    ];
    return parts.includes('failed') ? 'failed' : parts.includes('loading') ? 'loading' : 'ready';
  });
  protected readonly failure = computed(
    () =>
      this.store.failure() ??
      this.lookups.failure() ??
      this.walletAssets.failure() ??
      this.ledgerLookups.failure(),
  );

  /** The toolbar, chips and panel: when there are entries or a filter is on (an empty wallet shows only its empty state). */
  protected readonly showFilters = computed(
    () =>
      this.status() !== 'failed' &&
      (this.shown() || this.groups().length > 0 || this.screen.isOn()),
  );

  /** The chips name ids from the panel's lookups; until they are loaded the chips wait. */
  protected readonly chips = computed(() =>
    this.ledgerLookups.status() === 'ready' ? this.screen.chips() : [],
  );

  /** The filter panel as a column beside the list. */
  protected readonly column = computed(() => this.showFilters() && this.withColumn());

  protected readonly groups = computed<Group[]>(() => {
    const index = this.lookups.index();
    const zone = this.wallets.zone();
    const today = dayKey(Date.now(), zone);
    const yesterday = dayBefore(today);
    const year = Number(today.slice(0, 4));
    const heading = (day: string): string => {
      const date = dayText(day, year);
      return day === today
        ? $localize`:@@entries.today:Today · ${date}:date:`
        : day === yesterday
          ? $localize`:@@entries.yesterday:Yesterday · ${date}:date:`
          : date;
    };
    return groupByDay(this.store.list(), zone).map((g) => ({
      day: g.day,
      heading: heading(g.day),
      rows: g.items.map((e) => this.row(e, index)),
    }));
  });

  constructor() {
    effect(() => {
      const wallet = this.session.session()?.walletId ?? null;
      const filter = this.filter();
      untracked(() => this.store.enter(wallet, filter));
    });
    effect(() => {
      const wallet = this.session.session()?.walletId ?? null;
      untracked(() => {
        this.lookups.enter(wallet);
        this.walletAssets.enter(wallet);
        this.ledgerLookups.enter(wallet);
        this.balances.enter(wallet);
      });
    });
    effect(() => {
      const wallet = this.session.session()?.walletId ?? null;
      this.store.written();
      untracked(() => {
        this.unsorted.enter(wallet);
        void this.unsorted.loadSummary();
      });
    });
    effect(() => {
      if (this.column()) this.screen.closeSheet();
    });
    startAfterChange(() => this.page(), this.column, this.filter);
    effect(() => {
      if (this.groups().length > 0 || this.screen.isOn()) untracked(() => this.shown.set(true));
    });
  }

  private row(e: EntryView, index: ReturnType<EntryLookups['index']>): Row {
    const line = entryLine(e, index, (id) => this.lookups.nameOf(id));
    const via = this.via(e);
    return {
      id: line.id,
      title: line.title,
      sub: [kindText(e), line.route, timeOf(e.datetime, this.wallets.zone())]
        .filter(Boolean)
        .join(' · '),
      icon: line.icon,
      tone: line.tone,
      amounts: line.amounts,
      shownTags: via ? [...e.tags, via.tag] : e.tags,
      via,
    };
  }

  private via(e: EntryView): Row['via'] {
    for (const filter of this.filter().tags) {
      if (hasTag(e.tags, filter)) continue;
      for (const p of e.postings) {
        const tag = p.tags.find((t) => hasTag([t], filter));
        if (tag) return { tag, account: this.lookups.nameOf(p.account) };
      }
    }
    return null;
  }

  protected viaText(account: string): string {
    return $localize`:@@entries.tagOnPosting:on posting “${account}:account:”`;
  }

  protected tagLabel(tag: TagValue): string {
    const text = `${tag.key}=${tag.value}`;
    return $localize`:@@entries.tagFilterLabel:Entries with the tag ${text}:tag:`;
  }

  protected apply(tag: TagValue): void {
    this.screen.route.addTag({ key: tag.key, value: tag.value });
  }

  protected readonly asset = (id: AssetId) => this.lookups.assetOf(id);

  protected reload(): void {
    void this.store.load();
    void this.lookups.load();
    void this.walletAssets.load();
    void this.ledgerLookups.reload();
  }

  protected add(): void {
    this.newEntry.open();
  }

  protected more(): void {
    void this.store.more();
  }
}
