import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import type {
  AccountId,
  AccountView,
  AssetId,
  EntryId,
  EntryVersionView,
  SubjectId,
  EntryView,
  GetEntryError,
  MergeView,
  Tag as TagValue,
} from '../../api/generated';
import { SessionStore } from '../../core/auth/session';
import { BalancesStore } from '../../core/entries/balances-store';
import { EntriesStore } from '../../core/entries/entries-store';
import { toEntryId } from '../../core/entries/ids';
import { entryFailureToast, kindName } from '../../core/entries/entry-labels';
import { EntryLookups } from '../../core/entries/entry-lookups';
import { entryAmounts } from '../../core/entries/entry-shape';
import { dateTimeOf, dayKey, dayText, timeOf } from '../../core/entries/entry-time';
import { TagRoute } from '../../core/tags/tag-route';
import { SubjectsStore } from '../../core/subjects/subjects-store';
import { NewEntry } from '../../core/entries/new-entry';
import { formatAmount } from '../../core/format/amount';
import type { ApiFailure } from '../../core/http/api-failure';
import { PageTitle } from '../../core/page/page-title';
import { Wallets } from '../../core/wallet/wallets';
import { WalletAssetsStore } from '../../core/wallet-assets/wallet-assets-store';
import { Amount } from '../../ui/amount/amount';
import { Button } from '../../ui/button/button';
import { Dialogs } from '../../ui/dialog/dialog';
import { Icon } from '../../ui/icon/icon';
import { Pill } from '../../ui/pill/pill';
import { ErrorState, SkeletonRows } from '../../ui/states/states';
import { Tag } from '../../ui/tag/tag';
import { Toasts } from '../../ui/toast/toast';
import { SessionNames } from './unsorted/session-names';
import { UndoMerge } from './unsorted/undo-merge';
import { UnsortedStore } from './unsorted/unsorted-store';
import { DeleteEntryDialog, type DeleteEntryData } from './delete-entry-dialog';

interface PostingRow {
  readonly account: AccountId;
  readonly name: string;
  readonly about: string;
  readonly linked: boolean;
  readonly subject: SubjectId | null;
  readonly subjectName: string;
  readonly asset: AssetId;
  readonly amount: string;
  readonly tone: 'pos' | 'neg' | 'muted';
  readonly tags: readonly TagValue[];
}

interface VersionRow {
  readonly version: number;
  readonly current: boolean;
  readonly deleted: boolean;
  readonly title: string;
  readonly when: string;
  readonly postings: readonly {
    readonly name: string;
    readonly asset: AssetId;
    readonly amount: string;
  }[];
}

/** One entry: header, postings, the history of versions, and edit and delete. */
@Component({
  selector: 'ws-entry-page',
  imports: [
    Amount,
    Button,
    ErrorState,
    Icon,
    Pill,
    RouterLink,
    SkeletonRows,
    Tag,
    NgTemplateOutlet,
  ],
  templateUrl: './entry-page.html',
})
export class EntryPage {
  readonly entryId = input.required({ transform: toEntryId });

  private readonly store = inject(EntriesStore);
  protected readonly lookups = inject(EntryLookups);
  private readonly walletAssets = inject(WalletAssetsStore);
  private readonly balances = inject(BalancesStore);
  private readonly subjects = inject(SubjectsStore);
  private readonly session = inject(SessionStore);
  private readonly wallets = inject(Wallets);
  private readonly pageTitle = inject(PageTitle);
  private readonly dialogs = inject(Dialogs);
  private readonly toasts = inject(Toasts);
  private readonly router = inject(Router);
  private readonly newEntry = inject(NewEntry);
  private readonly tagRoute = inject(TagRoute);
  private readonly unsorted = inject(UnsortedStore);
  private readonly undoMerge = inject(UndoMerge);
  private readonly names = inject(SessionNames);

  private shown: EntryId | null = null;
  protected readonly entry = signal<EntryView | null>(null);
  protected readonly versions = signal<readonly EntryVersionView[]>([]);
  protected readonly failure = signal<ApiFailure<GetEntryError> | null>(null);
  protected readonly busy = signal(false);
  /** The merge this entry is the result of; read for entries past their first version (a later edit can change the kind). */
  protected readonly merge = signal<MergeView | null>(null);
  protected readonly open = signal<ReadonlySet<number>>(new Set());

  protected readonly ready = computed(
    () =>
      this.lookups.status() === 'ready' &&
      this.walletAssets.status() === 'ready' &&
      this.subjects.status() === 'ready',
  );
  protected readonly lookupFailure = computed(() =>
    this.lookups.status() === 'failed' ||
    this.walletAssets.status() === 'failed' ||
    this.subjects.status() === 'failed'
      ? (this.lookups.failure() ?? this.walletAssets.failure() ?? this.subjects.failure())
      : null,
  );

  protected readonly title = computed(() => {
    const e = this.entry();
    return e ? e.description || kindName(e.kind) : '';
  });
  protected readonly kind = computed(() => kindName(this.entry()?.kind));
  protected readonly zone = this.wallets.zone;
  protected readonly when = computed(() => {
    const e = this.entry();
    return e ? dateTimeOf(e.datetime, this.wallets.zone()) : '';
  });

  protected readonly mergeNote = computed(() => {
    const m = this.merge();
    if (!m) return null;
    const zone = this.wallets.zone();
    const day = dayText(dayKey(m.mergedAt, zone), 0).replace(/\s*р\.$/, '');
    const when = `${day}, ${timeOf(m.mergedAt, zone)}`;
    const by = m.automatic
      ? $localize`:@@unsorted.automatic:automatically`
      : this.names.nameOf(m.mergedBy);
    return by ? `${when} · ${by}` : when;
  });

  protected readonly postings = computed<PostingRow[]>(() => {
    const e = this.entry();
    const index = this.lookups.index();
    if (!e) return [];
    return e.postings.map((p) => {
      const account = index.get(p.account);
      const negative = p.amount.trim().startsWith('-');
      return {
        account: p.account,
        name: this.lookups.pathOf(p.account),
        about: account ? this.about(account) : '',
        linked: !!account && !account.role,
        subject: p.subject ?? null,
        subjectName: p.subject ? (this.subjects.of(p.subject)?.name ?? '…') : '',
        asset: p.asset,
        amount: p.amount,
        tags: p.tags,
        tone:
          !account || account.role
            ? 'muted'
            : this.isCategory(account)
              ? 'neg'
              : negative
                ? 'neg'
                : 'pos',
      };
    });
  });

  protected readonly history = computed<VersionRow[]>(() => {
    const zone = this.wallets.zone();
    const current = this.entry()?.version;
    return this.versions().map((v) => ({
      version: v.version,
      current: v.version === current,
      deleted: v.deleted,
      title: v.deleted
        ? $localize`:@@entry.versionDeleted:Deleted`
        : v.version === current
          ? $localize`:@@entry.versionCurrent:Current`
          : v.version === 1
            ? $localize`:@@entry.versionCreated:Created`
            : $localize`:@@entry.versionChanged:Changed`,
      when: dateTimeOf(v.updatedAt, zone),
      postings: (v.entry?.postings ?? []).map((p) => ({
        name: this.lookups.pathOf(p.account),
        asset: p.asset,
        amount: p.amount,
      })),
    }));
  });

  constructor() {
    effect(() => {
      const wallet = this.session.session()?.walletId ?? null;
      untracked(() => {
        this.lookups.enter(wallet);
        this.walletAssets.enter(wallet);
        this.balances.enter(wallet);
        this.subjects.enter(wallet);
      });
    });
    effect(() => {
      const id = this.entryId();
      this.store.written();
      untracked(() => {
        if (id !== this.shown) {
          this.shown = id;
          this.entry.set(null);
          this.merge.set(null);
          this.versions.set([]);
          this.open.set(new Set());
        }
        void this.load();
      });
    });
    effect(() => {
      this.pageTitle.navigations();
      const title = this.title();
      if (title) untracked(() => this.pageTitle.set(title));
    });
  }

  private isCategory(a: AccountView): boolean {
    return a.type === 'Income' || a.type === 'Expense';
  }

  private about(a: AccountView): string {
    if (a.role) return $localize`:@@entry.aboutSystem:System account`;
    switch (a.type) {
      case 'Income':
        return $localize`:@@entry.aboutIncome:Income category`;
      case 'Expense':
        return $localize`:@@entry.aboutExpense:Expense category`;
      default:
        return $localize`:@@entry.aboutAccount:Account`;
    }
  }

  protected tagLabel(tag: TagValue): string {
    const text = `${tag.key}=${tag.value}`;
    return $localize`:@@entry.tagFilterLabel:Entries with the tag ${text}:tag:`;
  }

  protected applyTag(tag: TagValue): void {
    this.tagRoute.open(['/entries'], { key: tag.key, value: tag.value });
  }

  protected versionLabel(version: number): string {
    return $localize`:@@entry.versionN:Version ${version}:n:`;
  }

  protected asset = (id: AssetId) => this.lookups.assetOf(id);

  protected money(amount: string, asset: AssetId): string {
    return formatAmount(amount, this.lookups.assetOf(asset)).shown;
  }

  protected toggle(version: number): void {
    this.open.update((s) => {
      const next = new Set(s);
      if (!next.delete(version)) next.add(version);
      return next;
    });
  }

  protected async load(): Promise<void> {
    const id = this.entryId();
    const [entry, versions] = await Promise.all([this.store.get(id), this.store.versions(id)]);
    if (id !== this.entryId()) return;
    if (entry.ok) {
      this.entry.set(entry.value);
      this.failure.set(null);
      if (versions.ok) this.versions.set(versions.value);
      void this.loadMerge(entry.value);
    } else if (this.entry() === null || entry.failure.kind === 'api') {
      this.merge.set(null);
      if (entry.failure.kind === 'api' && entry.failure.body.error === 'EntryNotFound') {
        const found = await this.unsorted.mergeOf(id);
        if (id !== this.entryId()) return;
        const target = found.ok ? found.value.items[0] : undefined;
        if (target) {
          void this.router.navigate(['/entries', target.entry.id], { replaceUrl: true });
          return;
        }
      }
      this.entry.set(null);
      this.failure.set(entry.failure);
    }
  }

  private async loadMerge(entry: EntryView): Promise<void> {
    if (entry.version <= 1) {
      this.merge.set(null);
      return;
    }
    const found = await this.unsorted.mergeOf(entry.id);
    if (entry.id !== this.entryId()) return;
    const merge = found.ok ? found.value.items[0] : undefined;
    this.merge.set(merge && merge.entry.id === entry.id ? merge : null);
  }

  protected async unmerge(entry: EntryView, merge: MergeView): Promise<void> {
    this.busy.set(true);
    await this.undoMerge.run(merge, entry.version);
    this.busy.set(false);
  }

  protected retry(): void {
    this.failure.set(null);
    void this.load();
    void this.lookups.load();
    void this.walletAssets.load();
    void this.subjects.load();
  }

  protected edit(entry: EntryView): void {
    this.newEntry.edit(entry);
  }

  protected confirmDelete(entry: EntryView): void {
    const data: DeleteEntryData = {
      title: this.title(),
      amounts:
        entryAmounts(entry, this.lookups.index())
          .map((a) => formatAmount(a.amount, this.lookups.assetOf(a.asset)).shown)
          .join(', ') || '—',
    };
    this.dialogs.open<boolean, DeleteEntryData>(DeleteEntryDialog, data).closed.subscribe((yes) => {
      if (yes) void this.remove(entry);
    });
  }

  private async remove(entry: EntryView): Promise<void> {
    this.busy.set(true);
    const r = await this.store.remove(entry.id, entry.version);
    this.busy.set(false);
    if (!r.ok) {
      entryFailureToast(this.toasts, $localize`:@@entry.deleteFailed:Could not delete`, r.failure);
      if (r.failure.kind === 'api' && r.failure.body.error === 'EntryNotFound')
        void this.router.navigateByUrl('/entries');
      return;
    }
    const title = this.title();
    this.toasts.show('ok', $localize`:@@entry.deleted:Entry deleted`, title);
    void this.router.navigateByUrl('/entries');
  }
}
