import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import type {
  AccountBalance,
  AccountId,
  AccountView,
  AssetId,
  FolderId,
  FolderView,
} from '../../api/generated';
import { SessionStore } from '../../core/auth/session';
import { AsOfRoute, DateFieldCommit, dottedDay, pastDay } from '../../core/entries/as-of-date';
import { dayKey } from '../../core/entries/entry-time';
import { EntriesStore } from '../../core/entries/entries-store';
import { shownAmount } from '../../core/entries/shown-sign';
import { ValuationStore } from '../../core/prices/valuation-store';
import { BalancesStore } from '../../core/entries/balances-store';
import { type DeleteFolderData, DeleteFolderDialog } from '../../core/folders/delete-folder-dialog';
import { FolderDialog, type FolderDialogData } from '../../core/folders/folder-dialog';
import { folderFailureToast } from '../../core/folders/folder-failure';
import { MaxDepth } from '../../core/folders/folder-tree';
import { FOLDER_KIND, FoldersStore } from '../../core/folders/folders-store';
import {
  MoveFolderDialog,
  type MoveFolderData,
  type MoveFolderResult,
} from '../../core/folders/move-folder-dialog';
import {
  MoveLeafDialog,
  type MoveLeafData,
  type MoveLeafResult,
} from '../../core/folders/move-leaf-dialog';
import type { AmountAsset } from '../../core/format/amount';
import { hasTag, type TagFilterValue } from '../../core/tags/tag-filter';
import { TagRoute, tagFilterOf } from '../../core/tags/tag-route';
import { Wallets } from '../../core/wallet/wallets';
import { WalletAssetsStore } from '../../core/wallet-assets/wallet-assets-store';
import { Amount } from '../../ui/amount/amount';
import { Button } from '../../ui/button/button';
import { Dialogs } from '../../ui/dialog/dialog';
import { Input } from '../../ui/field/field';
import { Icon } from '../../ui/icon/icon';
import { ActiveFilters, tagActiveFilters } from '../../ui/tag-filter/active-filters';
import { TagFilter } from '../../ui/tag-filter/tag-filter';
import { Empty, ErrorState } from '../../ui/states/states';
import { RouterLink } from '@angular/router';
import { Switch } from '../../ui/switch/switch';
import { Toasts } from '../../ui/toast/toast';
import {
  Tree,
  TreeAction,
  TreeActions,
  type TreeMove,
  type TreeBalance,
  type TreeNode,
  type TreeOver,
} from '../../ui/tree/tree';
import { AccountDialog, type AccountDialogData } from './account/account-dialog';
import { accountFailureToast } from './account/account-failure';
import { kindText } from './account/account-labels';
import { type TabTree, tabTree } from './account/account-tree';
import { AccountsStore } from './account/accounts-store';
import { DatedFigures } from './account/dated-figures';
import { worthOf, withWorth } from './account/account-worth';
import { SystemAccounts } from './account/system-accounts';

/** Dragging needs room and a precise pointer; phones and touch screens use «Move…» instead. */
const WidePointer = '(min-width: 768px) and (hover: hover) and (pointer: fine)';

const ArchivedKey = 'walletstate.accounts.showArchived';

function savedArchived(): boolean {
  try {
    return localStorage.getItem(ArchivedKey) === 'true';
  } catch {
    return false;
  }
}

/** The folder tree of one kind with the accounts inside: «Рахунки» (with the system accounts) or a tab of «Категорії». */
@Component({
  selector: 'ws-accounts-page',
  imports: [
    Amount,
    Button,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    Empty,
    ErrorState,
    Icon,
    Input,
    RouterLink,
    Switch,
    SystemAccounts,
    TagFilter,
    ActiveFilters,
    Tree,
    TreeAction,
    TreeActions,
  ],
  templateUrl: './accounts-page.html',
  providers: [DatedFigures],
  host: {
    class: 'page-stack',
    '[class.page]': 'isAccounts',
    '[class.page-list]': 'isAccounts',
  },
})
export class AccountsPage {
  protected readonly folders = inject(FoldersStore);
  protected readonly accounts = inject(AccountsStore);
  private readonly walletAssets = inject(WalletAssetsStore);
  private readonly balances = inject(BalancesStore);
  protected readonly valuation = inject(ValuationStore);
  protected readonly kind = inject(FOLDER_KIND);
  private readonly session = inject(SessionStore);
  private readonly dialogs = inject(Dialogs);
  private readonly toasts = inject(Toasts);
  private readonly tree = viewChild(Tree);
  private readonly tagRoute = inject(TagRoute);
  private readonly asOfRoute = inject(AsOfRoute);
  protected readonly dated = inject(DatedFigures);
  private readonly entries = inject(EntriesStore);
  private readonly zone = inject(Wallets).zone;

  /** `?tag=` of the address. */
  readonly tag = input<string>();
  /** `?date=` of the address; only «Рахунки» reads it. */
  readonly date = input<string>();
  /** The past day the figures are of (`2026-11-30`), null for now. */
  protected readonly asOf = computed(() =>
    this.isAccounts ? pastDay(this.date(), this.zone()) : null,
  );
  protected readonly today = computed(() => dayKey(Date.now(), this.zone()));
  protected readonly asOfText = computed(() => dottedDay(this.asOf() ?? ''));
  private writtenSeen = this.entries.written();
  /** The figures of the past day, once they are loaded: never those of another date. */
  private readonly datedReady = computed(
    () =>
      this.asOf() !== null &&
      this.dated.date() === this.asOf() &&
      ['ready', 'none'].includes(this.dated.status()),
  );
  /** Where the net worth comes from: the shared stores for now, the dated one for a past day. */
  protected readonly netWorthStatus = computed(() => {
    if (this.asOf() === null) return this.valuation.status();
    if (this.dated.date() !== this.asOf()) return 'loading';
    const status = this.dated.status();
    return status === 'idle' ? 'loading' : status;
  });
  protected readonly netWorth = computed(() =>
    this.asOf() === null
      ? this.valuation.valuation()
      : this.datedReady()
        ? this.dated.valuation()
        : null,
  );
  protected readonly datedFailed = computed(
    () => this.asOf() !== null && this.netWorthStatus() === 'failed',
  );
  protected readonly datedLoading = computed(
    () => this.asOf() !== null && this.netWorthStatus() === 'loading',
  );
  private readonly balancesNow = computed(() =>
    this.asOf() === null
      ? this.balances.byAccount()
      : this.datedReady()
        ? this.dated.byAccount()
        : new Map<AccountId, readonly AccountBalance[]>(),
  );
  protected readonly filter = tagFilterOf(() => this.tag());
  protected readonly activeFilters = computed(() => tagActiveFilters(this.filter()));

  protected readonly text = kindText(this.kind);
  protected readonly isAccounts = this.kind === 'Accounts';
  protected readonly loadingLabel = $localize`:@@folders.loading:Loading folders`;
  protected readonly skeleton = [
    { id: 1, depth: 0, width: 40 },
    { id: 2, depth: 1, width: 55 },
    { id: 3, depth: 1, width: 35 },
    { id: 4, depth: 0, width: 30 },
    { id: 5, depth: 0, width: 45 },
  ];
  protected readonly draggable = signal(false);
  protected readonly showRetired = signal(savedArchived());

  /** Each account's non-zero balances as its row shows them, in the wallet's asset order. */
  private readonly balanceRows = computed(() => {
    const rows = new Map<AccountId, TreeBalance[]>();
    const type = this.kind === 'Income' ? 'Income' : undefined;
    for (const [account, list] of this.balancesNow())
      rows.set(
        account,
        list.map((b) => ({
          asset: b.asset,
          value: shownAmount(type, b.amount),
          shown: this.walletAssets.of(b.asset)?.asset ?? { ticker: b.asset },
        })),
      );
    return rows;
  });

  protected readonly tab = computed<TabTree>(() =>
    tabTree(
      this.folders.tree(),
      this.accounts.accountsOf(this.kind),
      this.showRetired(),
      this.accounts.tickers(),
      this.balanceRows(),
      this.asOf(),
      this.retiredWithBalance(),
    ),
  );
  /** On a past day the archived accounts that held a balance then show, so that the rows add up to the net worth. */
  private readonly retiredWithBalance = computed<ReadonlySet<AccountId>>(
    () =>
      new Set(
        this.accounts
          .accountsOf(this.kind)
          .filter((a) => !a.isActive && (this.balancesNow().get(a.id)?.length ?? 0) > 0)
          .map((a) => a.id),
      ),
  );
  /** The reporting currency as an amount is written. */
  protected readonly reporting = computed<AmountAsset>(() => {
    const id = this.netWorth()?.asset;
    return (id ? this.walletAssets.of(id)?.asset : undefined) ?? { ticker: '…' };
  });
  protected readonly nodes = computed(() => {
    const f = this.filter();
    const nodes = this.tab().nodes(f ? (a) => hasTag(a.tags, f) : undefined);
    const valuation = this.netWorth();
    if (!this.isAccounts || !valuation) return nodes;
    const worth = worthOf(
      valuation,
      this.accounts.accountsOf(this.kind),
      this.balancesNow(),
      this.folders.tree(),
      this.reporting(),
    );
    return withWorth(nodes, worth);
  });
  protected readonly archivedHeading = $localize`:@@accounts.onlyArchived:Everything here is archived`;
  protected readonly archivedText = $localize`:@@accounts.onlyArchivedText:Turn on “Show archived” to see it.`;
  /** Nothing is shown without a filter, but something is archived. */
  protected get archivedOnly(): boolean {
    return !this.filter() && this.nodes().length === 0 && this.tab().leaves.length > 0;
  }
  /** A filter shows nothing, but archived leaves have the tag. */
  protected get archivedMatches(): boolean {
    const f = this.filter();
    const tab = this.tab();
    return (
      !!f &&
      this.nodes().length === 0 &&
      tab.leaves.some((l) => hasTag(l.tags, f) && tab.isHidden(l))
    );
  }
  protected readonly archivedHint = $localize`:@@tagFilter.archivedHint:Matches in the archive show with “Show archived”.`;
  protected readonly canDrag = computed(() => this.draggable() && !this.filter());
  protected readonly noTaggedHeading = this.isAccounts
    ? $localize`:@@accounts.noTagged:No accounts with this tag`
    : $localize`:@@categories.noTagged:No categories with this tag`;
  protected readonly noTaggedText = this.isAccounts
    ? $localize`:@@accounts.noTaggedText:No account has this tag.`
    : $localize`:@@categories.noTaggedText:No category has this tag.`;
  protected readonly nothingAtAll = computed(
    () => this.tab().folders.size === 0 && this.tab().leaves.length === 0,
  );
  protected readonly status = computed(() => {
    const parts = [this.folders.status(), this.accounts.status()];
    return parts.includes('failed') ? 'failed' : parts.includes('loading') ? 'loading' : 'ready';
  });
  protected readonly failure = computed(() => this.folders.failure() ?? this.accounts.failure());

  protected readonly canDrop = (move: TreeMove, over: TreeOver): boolean =>
    this.tab().allows(move, over);

  constructor() {
    effect(() => {
      const wallet = this.session.session()?.walletId ?? null;
      untracked(() => {
        this.folders.enter(wallet);
        this.accounts.enter(wallet);
        this.walletAssets.enter(wallet);
        this.balances.enter(wallet);
        if (this.isAccounts) this.valuation.enter(wallet);
      });
    });
    effect(() => {
      const date = this.asOf();
      const wallet = this.session.session()?.walletId;
      const zone = this.zone();
      untracked(() => {
        if (date && wallet) void this.dated.show(date, zone);
        else this.dated.clear();
      });
    });
    effect(() => {
      const written = this.entries.written();
      untracked(() => {
        if (written === this.writtenSeen) return;
        this.writtenSeen = written;
        void this.dated.reload();
      });
    });
    effect(() => {
      // An invalid tag is dropped by its own navigation; a second one now would cancel it, so the date waits.
      if (
        this.isAccounts &&
        this.date() !== undefined &&
        !this.asOf() &&
        !(this.tag() && !this.filter())
      )
        untracked(() => this.asOfRoute.set(null, true));
    });
    effect(() => {
      if (this.filter()) untracked(() => setTimeout(() => this.tree()?.expandAll()));
    });
    this.watchPointer();
  }

  protected setFilter(filter: TagFilterValue | null): void {
    this.tagRoute.set(filter);
  }

  /** The date field: a past day goes into the address; today or nothing clears it; a later day or a half-typed one is undone. */
  protected readonly dateField = new DateFieldCommit((field) => this.setDate(field));
  private readonly dateInput = viewChild<ElementRef<HTMLInputElement>>('dateInput');
  /** The folders folded in the tree; kept here so they stay folded while another date loads. */
  protected readonly folded = signal<ReadonlySet<string>>(new Set());

  private setDate(field: HTMLInputElement): void {
    const value = field.value;
    if (value === '' || value === this.today()) {
      field.value = this.today();
      if (this.asOf() !== null) this.asOfRoute.set(null);
      return;
    }
    const day = pastDay(value, this.zone());
    if (day === null) field.value = this.asOf() ?? this.today();
    else if (day !== this.asOf()) this.asOfRoute.set(day);
  }

  protected backToToday(): void {
    this.asOfRoute.set(null);
    this.dateInput()?.nativeElement.focus();
  }

  protected applyTag(tag: { readonly key: string; readonly value: string }): void {
    this.tagRoute.set({ key: tag.key, value: tag.value });
  }

  protected assetOf(id: AssetId): AmountAsset {
    return this.walletAssets.of(id)?.asset ?? { ticker: '…' };
  }

  protected reload(): void {
    void this.folders.load();
    void this.accounts.load();
  }

  protected retryDated(): void {
    const date = this.asOf();
    if (date) void this.dated.show(date, this.zone());
  }

  protected setArchived(on: boolean): void {
    this.showRetired.set(on);
    try {
      localStorage.setItem(ArchivedKey, String(on));
    } catch {
      // The choice only lasts until the page is closed.
    }
  }

  protected folder(node: TreeNode): FolderView | undefined {
    return this.tab().folders.get(node.id as FolderId);
  }

  protected account(node: TreeNode): AccountView | undefined {
    return this.tab().leaf(node.id);
  }

  protected canAddSub(folder: FolderView): boolean {
    return this.tab().folders.depthOf(folder.id) < MaxDepth;
  }

  protected actionsLabel(node: TreeNode): string {
    const name = node.label;
    return $localize`:@@folder.actions:Actions for folder ${name}:name:`;
  }

  protected accountActionsLabel(node: TreeNode): string {
    const name = node.label;
    return this.isAccounts
      ? $localize`:@@account.actions:Actions for account ${name}:name:`
      : $localize`:@@account.categoryActions:Actions for category ${name}:name:`;
  }

  protected add(parent: FolderView | null): void {
    const data: FolderDialogData = { mode: 'create', store: this.folders, parent };
    this.dialogs
      .open<FolderView, FolderDialogData>(FolderDialog, data)
      .closed.subscribe((created) => {
        if (created?.parent) this.tree()?.expand(created.parent);
        if (parent) this.tree()?.focusRow(parent.id);
      });
  }

  protected rename(folder: FolderView): void {
    const data: FolderDialogData = { mode: 'rename', store: this.folders, folder };
    this.dialogs
      .open<FolderView, FolderDialogData>(FolderDialog, data)
      .closed.subscribe(() => this.tree()?.focusRow(folder.id));
  }

  protected addAccount(folder: FolderView | null): void {
    const data: AccountDialogData = {
      mode: 'create',
      kind: this.kind,
      store: this.accounts,
      folders: this.folders,
      tree: this.tab(),
      folder: folder?.id ?? null,
    };
    this.dialogs
      .open<AccountView, AccountDialogData>(AccountDialog, data)
      .closed.subscribe((created) => {
        if (created?.folder) this.tree()?.expand(created.folder);
        if (folder) this.tree()?.focusRow(folder.id);
      });
  }

  protected edit(account: AccountView, nodeId: string): void {
    const data: AccountDialogData = {
      mode: 'edit',
      kind: this.kind,
      store: this.accounts,
      folders: this.folders,
      tree: this.tab(),
      account,
    };
    this.dialogs
      .open<AccountView, AccountDialogData>(AccountDialog, data)
      .closed.subscribe(() => this.tree()?.focusRow(nodeId));
  }

  protected moveFolderDialog(folder: FolderView): void {
    const data: MoveFolderData = { folder, tree: this.tab().folders };
    this.dialogs
      .open<MoveFolderResult, MoveFolderData>(MoveFolderDialog, data)
      .closed.subscribe((to) => {
        if (to) void this.moveFolder(folder.id, to.parent, to.index);
        this.tree()?.focusRow(folder.id);
      });
  }

  protected moveAccountDialog(account: AccountView, nodeId: string): void {
    const data: MoveLeafData<AccountView> = {
      heading: this.isAccounts
        ? $localize`:@@account.moveHeading:Move account`
        : $localize`:@@account.moveCategoryHeading:Move category`,
      leaf: account,
      tree: this.tab(),
    };
    this.dialogs
      .open<MoveLeafResult, MoveLeafData<AccountView>>(MoveLeafDialog, data)
      .closed.subscribe((to) => {
        if (to) void this.moveAccount(account.id, to.folder, to.index);
        this.tree()?.focusRow(nodeId);
      });
  }

  protected drop(move: TreeMove): void {
    const tab = this.tab();
    if (tab.leaf(move.id)) {
      const place = tab.leafPlace(move);
      if (place) void this.moveAccount(place.leaf.id, place.folder, place.index);
    } else {
      const place = tab.folderPlace(move);
      void this.moveFolder(place.id, place.parent, place.index);
    }
  }

  protected confirmDelete(folder: FolderView): void {
    const tab = this.tab();
    const data: DeleteFolderData = {
      folder,
      subfolders: tab.folders
        .children(folder.id)
        .map((f) => ({ folder: f, leaves: tab.leavesBelow(f.id) })),
      leaves: tab
        .leavesIn(folder.id)
        .map((a) => ({ id: a.id, name: a.name, isActive: a.isActive })),
      noun: this.isAccounts ? 'accounts' : 'categories',
    };
    this.dialogs
      .open<boolean, DeleteFolderData>(DeleteFolderDialog, data)
      .closed.subscribe((yes) => {
        if (yes) void this.deleteFolder(folder);
        else this.tree()?.focusRow(folder.id);
      });
  }

  protected async setActive(account: AccountView, active: boolean): Promise<void> {
    const r = active
      ? await this.accounts.reactivate(account.id)
      : await this.accounts.retire(account.id);
    if (!r.ok)
      return accountFailureToast(
        this.toasts,
        active
          ? $localize`:@@account.restoreFailed:Could not restore`
          : $localize`:@@account.archiveFailed:Could not archive`,
        r.failure,
      );
    const name = account.name;
    this.toasts.show(
      'ok',
      active
        ? $localize`:@@account.restored:Restored from the archive`
        : $localize`:@@account.archived:Archived`,
      $localize`:@@account.quoted:“${name}:name:”`,
    );
  }

  private async moveAccount(id: AccountId, folder: FolderId | null, index: number): Promise<void> {
    const r = await this.accounts.move(id, folder, index);
    if (!r.ok) {
      accountFailureToast(this.toasts, $localize`:@@account.moveFailed:Could not move`, r.failure);
      void this.folders.reload();
    }
  }

  private async moveFolder(id: FolderId, parent: FolderId | null, index: number): Promise<void> {
    const r = await this.folders.move(id, parent, index);
    if (!r.ok)
      folderFailureToast(
        this.toasts,
        $localize`:@@folder.moveFailed:Could not move`,
        r.failure,
        this.kind,
      );
  }

  private async deleteFolder(folder: FolderView): Promise<void> {
    const r = await this.folders.remove(folder.id);
    if (!r.ok) {
      void this.accounts.reload();
      return folderFailureToast(
        this.toasts,
        $localize`:@@folder.deleteFailed:Could not delete`,
        r.failure,
        this.kind,
      );
    }
    const name = folder.name;
    this.toasts.show(
      'ok',
      $localize`:@@folder.deleted:Folder deleted`,
      $localize`:@@folder.quoted:“${name}:name:”`,
    );
  }

  private watchPointer(): void {
    if (typeof matchMedia !== 'function') return;
    const query = matchMedia(WidePointer);
    this.draggable.set(query.matches);
    const listener = (e: MediaQueryListEvent) => this.draggable.set(e.matches);
    query.addEventListener('change', listener);
    inject(DestroyRef).onDestroy(() => query.removeEventListener('change', listener));
  }
}
