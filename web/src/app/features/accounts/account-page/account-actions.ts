import { Injectable, Injector, inject, signal } from '@angular/core';

import type { AccountId, AccountView, FolderId } from '../../../api/generated';
import { SessionStore } from '../../../core/auth/session';
import { EntryLookups } from '../../../core/entries/entry-lookups';
import { FOLDER_KIND, FoldersStore } from '../../../core/folders/folders-store';
import {
  MoveLeafDialog,
  type MoveLeafData,
  type MoveLeafResult,
} from '../../../core/folders/move-leaf-dialog';
import { Dialogs } from '../../../ui/dialog/dialog';
import { Toasts } from '../../../ui/toast/toast';
import { AccountDialog, type AccountDialogData } from '../account/account-dialog';
import { accountFailureToast } from '../account/account-failure';
import { type TabTree, tabTree } from '../account/account-tree';
import { treeOf } from '../account/account-order';
import { AccountsStore } from '../account/accounts-store';

/**
 * Edit, move and archive of the account whose page is open: the same dialogs and calls as the row menu of «Рахунки»
 * and «Категорії». The folder tree of the account's kind is loaded when an action needs it; the page's lookups reload
 * afterwards so it shows the change.
 */
@Injectable()
export class AccountActions {
  private readonly injector = inject(Injector);
  private readonly accounts = inject(AccountsStore);
  private readonly session = inject(SessionStore);
  private readonly lookups = inject(EntryLookups);
  private readonly dialogs = inject(Dialogs);
  private readonly toasts = inject(Toasts);

  readonly busy = signal(false);

  async edit(id: AccountId): Promise<void> {
    const ready = await this.prepare(id);
    if (!ready) return this.notLoaded();
    const { account, folders, tab } = ready;
    const data: AccountDialogData = {
      mode: 'edit',
      kind: treeOf(account.type),
      store: this.accounts,
      folders,
      tree: tab,
      account,
    };
    this.dialogs
      .open<AccountView, AccountDialogData>(AccountDialog, data)
      .closed.subscribe((saved) => {
        if (saved) void this.lookups.reload();
      });
  }

  async move(id: AccountId): Promise<void> {
    const ready = await this.prepare(id);
    if (!ready) return this.notLoaded();
    const { account, tab } = ready;
    const data: MoveLeafData<AccountView> = {
      heading:
        treeOf(account.type) === 'Accounts'
          ? $localize`:@@account.moveHeading:Move account`
          : $localize`:@@account.moveCategoryHeading:Move category`,
      leaf: account,
      tree: tab,
    };
    this.dialogs
      .open<MoveLeafResult, MoveLeafData<AccountView>>(MoveLeafDialog, data)
      .closed.subscribe((to) => {
        if (to) void this.moveTo(account.id, to.folder, to.index);
      });
  }

  async setActive(account: AccountView, active: boolean): Promise<void> {
    this.busy.set(true);
    try {
      await this.loadAccounts();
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
      await this.lookups.reload();
    } finally {
      this.busy.set(false);
    }
  }

  private notLoaded(): void {
    this.toasts.show('err', $localize`:@@account.actionLoadFailed:Could not load the account`);
  }

  private async moveTo(id: AccountId, folder: FolderId | null, index: number): Promise<void> {
    const r = await this.accounts.move(id, folder, index);
    if (!r.ok)
      return accountFailureToast(
        this.toasts,
        $localize`:@@account.moveFailed:Could not move`,
        r.failure,
      );
    await this.lookups.reload();
  }

  private async loadAccounts(): Promise<void> {
    await this.accounts.current(this.wallet());
  }

  private wallet() {
    return this.session.session()?.walletId ?? null;
  }

  /** The account as the accounts store has it, with the folder tree of its kind loaded. */
  private async prepare(
    id: AccountId,
  ): Promise<{ account: AccountView; folders: FoldersStore; tab: TabTree } | null> {
    this.busy.set(true);
    try {
      await this.loadAccounts();
      const account = this.accounts.list().find((a) => a.id === id);
      if (!account) return null;
      const kind = treeOf(account.type);
      const folders = Injector.create({
        providers: [{ provide: FOLDER_KIND, useValue: kind }, FoldersStore],
        parent: this.injector,
      }).get(FoldersStore);
      folders.enter(this.wallet());
      await folders.load();
      const tab = tabTree(folders.tree(), this.accounts.accountsOf(kind), true);
      return { account, folders, tab };
    } finally {
      this.busy.set(false);
    }
  }
}
