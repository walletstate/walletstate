import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, effect, inject, untracked } from '@angular/core';

import type { FolderId, FolderView, SubjectView } from '../../../api/generated';
import { SessionStore } from '../../../core/auth/session';
import { DepositsStore } from '../../../core/deposits/deposits-store';
import { HoldingsStore } from '../../../core/holdings/holdings-store';
import { EntryLookups } from '../../../core/entries/entry-lookups';
import type { DeleteLeaf } from '../../../core/folders/delete-folder-dialog';
import { TaggedTreePage } from '../../../core/folders/tagged-tree-page';
import { FolderMenu } from '../../../core/folders/folder-menu';
import { TreeSkeleton } from '../../../core/folders/tree-skeleton';
import { RememberedFlag } from '../../../core/page/remembered-flag';
import { FOLDER_KIND, FoldersStore } from '../../../core/folders/folders-store';
import { SubjectsStore } from '../../../core/subjects/subjects-store';
import { hasTag } from '../../../core/tags/tag-filter';
import { WalletAssetsStore } from '../../../core/wallet-assets/wallet-assets-store';
import { Button } from '../../../ui/button/button';
import { Icon } from '../../../ui/icon/icon';
import { ActiveFilters } from '../../../ui/tag-filter/active-filters';
import { TagFilter } from '../../../ui/tag-filter/tag-filter';
import { Empty, ErrorState } from '../../../ui/states/states';
import { Switch } from '../../../ui/switch/switch';
import { Tree, TreeAction, TreeActions, type TreeNode } from '../../../ui/tree/tree';
import { linkLabel, paysOut } from './subject-labels';
import { SubjectDialog, type SubjectDialogData } from './subject-dialog';
import { TermsDialog, type TermsDialogData } from './deposit/terms-dialog';
import { PayoutDialog, type PayoutDialogData } from './holding/payout-dialog';
import { subjectFailureToast } from './subject-failure';
import { type SubjectsTab, subjectsTree } from './subject-tree';

/** «Об'єкти»: the folder tree of kind `Subjects` with the subjects inside. */
@Component({
  selector: 'ws-subjects-page',
  imports: [
    ActiveFilters,
    Button,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    Empty,
    ErrorState,
    FolderMenu,
    Icon,
    Switch,
    TagFilter,
    Tree,
    TreeAction,
    TreeActions,
    TreeSkeleton,
  ],
  providers: [{ provide: FOLDER_KIND, useValue: 'Subjects' }, FoldersStore],
  templateUrl: './subjects-page.html',
  host: { class: 'page-stack' },
})
export class SubjectsPage extends TaggedTreePage<SubjectView> {
  protected readonly store = inject(SubjectsStore);
  protected readonly noun = 'subjects';
  private readonly walletAssets = inject(WalletAssetsStore);
  private readonly deposits = inject(DepositsStore);
  private readonly holdings = inject(HoldingsStore);
  private readonly lookups = inject(EntryLookups);
  private readonly session = inject(SessionStore);

  protected readonly showRetired = new RememberedFlag('walletstate.subjects.showArchived');
  protected readonly archivedHeading = $localize`:@@subjects.onlyArchived:Everything here is archived`;
  protected readonly archivedText = $localize`:@@subjects.onlyArchivedText:Turn on “Show archived” to see it.`;
  protected readonly emptyHeading = $localize`:@@subjects.empty:No subjects yet`;
  protected readonly emptyText = $localize`:@@subjects.emptyText:A subject is what money goes to or what earns it: a flat, a car, a deposit, a bond. Put a subject on a posting to see its income, expenses and result.`;
  protected readonly newHere = $localize`:@@subject.newHere:New subject here`;
  protected readonly treeLabel = $localize`:@@subjects.treeLabel:Subjects`;

  private readonly linkText = (s: SubjectView): string =>
    linkLabel(
      s.link,
      (id) => this.walletAssets.of(id)?.asset.ticker ?? id,
      (id) => this.lookups.nameOf(id),
    );

  protected readonly tab = computed<SubjectsTab>(() =>
    subjectsTree(this.folders.tree(), this.store.list(), this.showRetired.on(), this.linkText, {
      depositOf: (s) => this.deposits.of(s.id),
      holdingOf: (s) => this.holdings.of(s.id),
      paysOut: (s) => this.payable(s),
    }),
  );
  protected readonly nodes = computed(() => {
    const f = this.filter();
    return this.tab().nodes(f ? (s) => hasTag(s.tags, f) : undefined);
  });
  protected readonly noTaggedHeading = $localize`:@@subjects.noTagged:No subjects with this tag`;
  protected readonly noTaggedText = $localize`:@@subjects.noTaggedText:No subject has this tag.`;

  constructor() {
    super();
    effect(() => {
      const wallet = this.session.session()?.walletId ?? null;
      untracked(() => {
        this.folders.enter(wallet);
        this.store.enter(wallet);
        this.walletAssets.enter(wallet);
        this.lookups.enter(wallet);
        this.deposits.enter(wallet);
        this.holdings.enter(wallet);
      });
    });
  }

  protected override reload(): void {
    super.reload();
    void this.deposits.load();
    void this.holdings.load();
  }

  protected subjectActionsLabel(node: TreeNode): string {
    const name = node.label;
    return $localize`:@@subject.actions:Actions for subject ${name}:name:`;
  }

  protected addSubject(folder: FolderView | null): void {
    const data: SubjectDialogData = {
      mode: 'create',
      store: this.store,
      folders: this.folders,
      tree: this.tab(),
      folder: folder?.id ?? null,
    };
    this.dialogs
      .open<SubjectView, SubjectDialogData>(SubjectDialog, data)
      .closed.subscribe((created) => {
        if (created?.folder) this.tree()?.expand(created.folder);
        if (folder) this.tree()?.focusRow(folder.id);
      });
  }

  protected edit(subject: SubjectView, nodeId: string): void {
    const data: SubjectDialogData = {
      mode: 'edit',
      store: this.store,
      folders: this.folders,
      tree: this.tab(),
      subject,
    };
    this.dialogs
      .open<SubjectView, SubjectDialogData>(SubjectDialog, data)
      .closed.subscribe(() => this.tree()?.focusRow(nodeId));
  }

  /** Whether the subject is linked to a bond, fund or stock of the wallet: it has «Налаштування виплат…», not deposit terms. */
  protected payable(subject: SubjectView): boolean {
    return paysOut(subject, (id) => this.walletAssets.of(id)?.asset.type);
  }

  protected openPayout(subject: SubjectView, nodeId: string): void {
    this.dialogs
      .open<unknown, PayoutDialogData>(PayoutDialog, { subject })
      .closed.subscribe(() => this.tree()?.focusRow(nodeId));
  }

  protected openTerms(subject: SubjectView, nodeId: string): void {
    this.dialogs
      .open<unknown, TermsDialogData>(TermsDialog, { subject })
      .closed.subscribe(() => this.tree()?.focusRow(nodeId));
  }

  protected moveSubjectDialog(subject: SubjectView, nodeId: string): void {
    this.moveLeafDialog($localize`:@@subject.moveHeading:Move subject`, subject, nodeId);
  }

  protected deleteLeaf(subject: SubjectView): DeleteLeaf {
    return { id: subject.id, name: subject.name, isActive: subject.isActive };
  }

  protected async setActive(subject: SubjectView, active: boolean): Promise<void> {
    const r = active
      ? await this.store.reactivate(subject.id)
      : await this.store.retire(subject.id);
    if (!r.ok)
      return subjectFailureToast(
        this.toasts,
        active
          ? $localize`:@@subject.restoreFailed:Could not restore`
          : $localize`:@@subject.archiveFailed:Could not archive`,
        r.failure,
      );
    const name = subject.name;
    this.toasts.show(
      'ok',
      active
        ? $localize`:@@subject.restored:Restored from the archive`
        : $localize`:@@subject.archived:Archived`,
      $localize`:@@subject.quoted:“${name}:name:”`,
    );
  }

  protected async moveLeaf(
    subject: SubjectView,
    folder: FolderId | null,
    index: number,
  ): Promise<void> {
    const r = await this.store.move(subject.id, folder, index);
    if (!r.ok) {
      subjectFailureToast(this.toasts, $localize`:@@subject.moveFailed:Could not move`, r.failure);
      void this.folders.reload();
    }
  }
}
