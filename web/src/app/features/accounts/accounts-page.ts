import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import {
  Component,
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
import type { DeleteLeaf } from '../../core/folders/delete-folder-dialog';
import { TaggedTreePage } from '../../core/folders/tagged-tree-page';
import { FolderMenu } from '../../core/folders/folder-menu';
import { TreeSkeleton } from '../../core/folders/tree-skeleton';
import { RememberedFlag } from '../../core/page/remembered-flag';
import type { AmountAsset } from '../../core/format/amount';
import { hasTag } from '../../core/tags/tag-filter';
import { Wallets } from '../../core/wallet/wallets';
import { WalletAssetsStore } from '../../core/wallet-assets/wallet-assets-store';
import { Amount } from '../../ui/amount/amount';
import { Button } from '../../ui/button/button';
import { Input } from '../../ui/field/field';
import { Icon } from '../../ui/icon/icon';
import { ActiveFilters } from '../../ui/tag-filter/active-filters';
import { TagFilter } from '../../ui/tag-filter/tag-filter';
import { Empty, ErrorState } from '../../ui/states/states';
import { RouterLink } from '@angular/router';
import { Switch } from '../../ui/switch/switch';
import { Tree, TreeAction, TreeActions, type TreeBalance, type TreeNode } from '../../ui/tree/tree';
import { AccountDialog, type AccountDialogData } from './account/account-dialog';
import { accountFailureToast } from './account/account-failure';
import { kindText } from './account/account-labels';
import { type TabTree, tabTree } from './account/account-tree';
import { AccountsStore } from './account/accounts-store';
import { DatedFigures } from './account/dated-figures';
import { worthOf, withWorth } from './account/account-worth';
import { SystemAccounts } from './account/system-accounts';

/** The folder tree of one kind with the accounts inside: «Рахунки» (with the system accounts) or a tab of «Категорії». */
@Component({
  selector: 'ws-accounts-page',
  imports: [
    ActiveFilters,
    Amount,
    Button,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    Empty,
    ErrorState,
    FolderMenu,
    Icon,
    Input,
    RouterLink,
    Switch,
    SystemAccounts,
    TagFilter,
    Tree,
    TreeAction,
    TreeActions,
    TreeSkeleton,
  ],
  templateUrl: './accounts-page.html',
  providers: [DatedFigures],
  host: {
    class: 'page-stack',
    '[class.page]': 'isAccounts',
    '[class.page-list]': 'isAccounts',
  },
})
export class AccountsPage extends TaggedTreePage<AccountView> {
  protected readonly store = inject(AccountsStore);
  private readonly walletAssets = inject(WalletAssetsStore);
  private readonly balances = inject(BalancesStore);
  protected readonly valuation = inject(ValuationStore);
  private readonly kind = this.folders.kind;
  private readonly session = inject(SessionStore);
  private readonly asOfRoute = inject(AsOfRoute);
  protected readonly dated = inject(DatedFigures);
  private readonly entries = inject(EntriesStore);
  private readonly zone = inject(Wallets).zone;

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

  protected readonly text = kindText(this.kind);
  protected readonly isAccounts = this.kind === 'Accounts';
  protected readonly noun = this.isAccounts ? 'accounts' : 'categories';
  protected readonly showRetired = new RememberedFlag('walletstate.accounts.showArchived');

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
      this.store.accountsOf(this.kind),
      this.showRetired.on(),
      this.store.tickers(),
      this.balanceRows(),
      this.asOf(),
      this.retiredWithBalance(),
    ),
  );
  /** On a past day the archived accounts that held a balance then show, so that the rows add up to the net worth. */
  private readonly retiredWithBalance = computed<ReadonlySet<AccountId>>(
    () =>
      new Set(
        this.store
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
      this.store.accountsOf(this.kind),
      this.balancesNow(),
      this.folders.tree(),
      this.reporting(),
    );
    return withWorth(nodes, worth);
  });
  protected readonly archivedHeading = $localize`:@@accounts.onlyArchived:Everything here is archived`;
  protected readonly archivedText = $localize`:@@accounts.onlyArchivedText:Turn on “Show archived” to see it.`;
  protected readonly noTaggedHeading = this.isAccounts
    ? $localize`:@@accounts.noTagged:No accounts with this tag`
    : $localize`:@@categories.noTagged:No categories with this tag`;
  protected readonly noTaggedText = this.isAccounts
    ? $localize`:@@accounts.noTaggedText:No account has this tag.`
    : $localize`:@@categories.noTaggedText:No category has this tag.`;

  constructor() {
    super();
    effect(() => {
      const wallet = this.session.session()?.walletId ?? null;
      untracked(() => {
        this.folders.enter(wallet);
        this.store.enter(wallet);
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

  protected assetOf(id: AssetId): AmountAsset {
    return this.walletAssets.of(id)?.asset ?? { ticker: '…' };
  }

  protected retryDated(): void {
    const date = this.asOf();
    if (date) void this.dated.show(date, this.zone());
  }

  protected accountActionsLabel(node: TreeNode): string {
    const name = node.label;
    return this.isAccounts
      ? $localize`:@@account.actions:Actions for account ${name}:name:`
      : $localize`:@@account.categoryActions:Actions for category ${name}:name:`;
  }

  protected addAccount(folder: FolderView | null): void {
    const data: AccountDialogData = {
      mode: 'create',
      kind: this.kind,
      store: this.store,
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
      store: this.store,
      folders: this.folders,
      tree: this.tab(),
      account,
    };
    this.dialogs
      .open<AccountView, AccountDialogData>(AccountDialog, data)
      .closed.subscribe(() => this.tree()?.focusRow(nodeId));
  }

  protected moveAccountDialog(account: AccountView, nodeId: string): void {
    const heading = this.isAccounts
      ? $localize`:@@account.moveHeading:Move account`
      : $localize`:@@account.moveCategoryHeading:Move category`;
    this.moveLeafDialog(heading, account, nodeId);
  }

  protected deleteLeaf(account: AccountView): DeleteLeaf {
    return { id: account.id, name: account.name, isActive: account.isActive };
  }

  protected async setActive(account: AccountView, active: boolean): Promise<void> {
    const r = active
      ? await this.store.reactivate(account.id)
      : await this.store.retire(account.id);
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

  protected async moveLeaf(
    account: AccountView,
    folder: FolderId | null,
    index: number,
  ): Promise<void> {
    const r = await this.store.move(account.id, folder, index);
    if (!r.ok) {
      accountFailureToast(this.toasts, $localize`:@@account.moveFailed:Could not move`, r.failure);
      void this.folders.reload();
    }
  }
}
