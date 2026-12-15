import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import type { FolderId, FolderView, SubjectId, SubjectView } from '../../../api/generated';
import { SessionStore } from '../../../core/auth/session';
import { DepositsStore } from '../../../core/deposits/deposits-store';
import { HoldingsStore } from '../../../core/holdings/holdings-store';
import { EntryLookups } from '../../../core/entries/entry-lookups';
import {
  type DeleteFolderData,
  DeleteFolderDialog,
} from '../../../core/folders/delete-folder-dialog';
import { FolderDialog, type FolderDialogData } from '../../../core/folders/folder-dialog';
import { folderFailureToast } from '../../../core/folders/folder-failure';
import { MaxDepth } from '../../../core/folders/folder-tree';
import { FOLDER_KIND, FoldersStore } from '../../../core/folders/folders-store';
import {
  MoveFolderDialog,
  type MoveFolderData,
  type MoveFolderResult,
} from '../../../core/folders/move-folder-dialog';
import {
  MoveLeafDialog,
  type MoveLeafData,
  type MoveLeafResult,
} from '../../../core/folders/move-leaf-dialog';
import { SubjectsStore } from '../../../core/subjects/subjects-store';
import { hasTag, type TagFilterValue } from '../../../core/tags/tag-filter';
import { TagRoute, tagFilterOf } from '../../../core/tags/tag-route';
import { WalletAssetsStore } from '../../../core/wallet-assets/wallet-assets-store';
import { Button } from '../../../ui/button/button';
import { Dialogs } from '../../../ui/dialog/dialog';
import { Icon } from '../../../ui/icon/icon';
import { ActiveFilters, tagActiveFilters } from '../../../ui/tag-filter/active-filters';
import { TagFilter } from '../../../ui/tag-filter/tag-filter';
import { Empty, ErrorState } from '../../../ui/states/states';
import { Switch } from '../../../ui/switch/switch';
import { Toasts } from '../../../ui/toast/toast';
import {
  Tree,
  TreeAction,
  TreeActions,
  type TreeMove,
  type TreeNode,
  type TreeOver,
} from '../../../ui/tree/tree';
import { linkLabel, paysOut } from './subject-labels';
import { SubjectDialog, type SubjectDialogData } from './subject-dialog';
import { TermsDialog, type TermsDialogData } from './deposit/terms-dialog';
import { PayoutDialog, type PayoutDialogData } from './holding/payout-dialog';
import { subjectFailureToast } from './subject-failure';
import { type SubjectsTab, subjectsTree } from './subject-tree';

/** Dragging needs room and a precise pointer; phones and touch screens use «Move…» instead. */
const WidePointer = '(min-width: 768px) and (hover: hover) and (pointer: fine)';

const ArchivedKey = 'walletstate.subjects.showArchived';

function savedArchived(): boolean {
  try {
    return localStorage.getItem(ArchivedKey) === 'true';
  } catch {
    return false;
  }
}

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
    Icon,
    Switch,
    TagFilter,
    Tree,
    TreeAction,
    TreeActions,
  ],
  providers: [{ provide: FOLDER_KIND, useValue: 'Subjects' }, FoldersStore],
  templateUrl: './subjects-page.html',
  host: { class: 'page-stack' },
})
export class SubjectsPage {
  protected readonly folders = inject(FoldersStore);
  protected readonly subjects = inject(SubjectsStore);
  private readonly walletAssets = inject(WalletAssetsStore);
  private readonly deposits = inject(DepositsStore);
  private readonly holdings = inject(HoldingsStore);
  private readonly lookups = inject(EntryLookups);
  private readonly session = inject(SessionStore);
  private readonly dialogs = inject(Dialogs);
  private readonly toasts = inject(Toasts);
  private readonly tree = viewChild(Tree);
  private readonly tagRoute = inject(TagRoute);

  /** `?tag=` of the address. */
  readonly tag = input<string>();
  protected readonly filter = tagFilterOf(() => this.tag());
  protected readonly activeFilters = computed(() => tagActiveFilters(this.filter()));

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
  protected readonly archivedHeading = $localize`:@@subjects.onlyArchived:Everything here is archived`;
  protected readonly archivedText = $localize`:@@subjects.onlyArchivedText:Turn on “Show archived” to see it.`;
  protected readonly emptyHeading = $localize`:@@subjects.empty:No subjects yet`;
  protected readonly emptyText = $localize`:@@subjects.emptyText:A subject is what money goes to or what earns it: a flat, a car, a deposit, a bond. Put a subject on a posting to see its income, expenses and result.`;
  protected readonly treeLabel = $localize`:@@subjects.treeLabel:Subjects`;

  private readonly linkText = (s: SubjectView): string =>
    linkLabel(
      s.link,
      (id) => this.walletAssets.of(id)?.asset.ticker ?? id,
      (id) => this.lookups.nameOf(id),
    );

  protected readonly tab = computed<SubjectsTab>(() =>
    subjectsTree(this.folders.tree(), this.subjects.list(), this.showRetired(), this.linkText, {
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
  protected readonly archivedHint = $localize`:@@tagFilter.archivedHint:Matches in the archive show with “Show archived”.`;
  protected readonly canDrag = computed(() => this.draggable() && !this.filter());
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
  protected readonly nothingAtAll = computed(
    () => this.tab().folders.size === 0 && this.tab().leaves.length === 0,
  );
  protected readonly status = computed(() => {
    const parts = [this.folders.status(), this.subjects.status()];
    return parts.includes('failed') ? 'failed' : parts.includes('loading') ? 'loading' : 'ready';
  });
  protected readonly failure = computed(() => this.folders.failure() ?? this.subjects.failure());

  protected readonly canDrop = (move: TreeMove, over: TreeOver): boolean =>
    this.tab().allows(move, over);

  constructor() {
    effect(() => {
      const wallet = this.session.session()?.walletId ?? null;
      untracked(() => {
        this.folders.enter(wallet);
        this.subjects.enter(wallet);
        this.walletAssets.enter(wallet);
        this.lookups.enter(wallet);
        this.deposits.enter(wallet);
        this.holdings.enter(wallet);
      });
    });
    effect(() => {
      if (this.filter()) untracked(() => setTimeout(() => this.tree()?.expandAll()));
    });
    this.watchPointer();
  }

  protected setFilter(filter: TagFilterValue | null): void {
    this.tagRoute.set(filter);
  }

  protected applyTag(tag: { readonly key: string; readonly value: string }): void {
    this.tagRoute.set({ key: tag.key, value: tag.value });
  }

  protected reload(): void {
    void this.folders.load();
    void this.subjects.load();
    void this.deposits.load();
    void this.holdings.load();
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

  protected subject(node: TreeNode): SubjectView | undefined {
    return this.tab().leaf(node.id);
  }

  protected canAddSub(folder: FolderView): boolean {
    return this.tab().folders.depthOf(folder.id) < MaxDepth;
  }

  protected actionsLabel(node: TreeNode): string {
    const name = node.label;
    return $localize`:@@folder.actions:Actions for folder ${name}:name:`;
  }

  protected subjectActionsLabel(node: TreeNode): string {
    const name = node.label;
    return $localize`:@@subject.actions:Actions for subject ${name}:name:`;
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

  protected addSubject(folder: FolderView | null): void {
    const data: SubjectDialogData = {
      mode: 'create',
      store: this.subjects,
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
      store: this.subjects,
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

  protected moveFolderDialog(folder: FolderView): void {
    const data: MoveFolderData = { folder, tree: this.tab().folders };
    this.dialogs
      .open<MoveFolderResult, MoveFolderData>(MoveFolderDialog, data)
      .closed.subscribe((to) => {
        if (to) void this.moveFolder(folder.id, to.parent, to.index);
        this.tree()?.focusRow(folder.id);
      });
  }

  protected moveSubjectDialog(subject: SubjectView, nodeId: string): void {
    const data: MoveLeafData<SubjectView> = {
      heading: $localize`:@@subject.moveHeading:Move subject`,
      leaf: subject,
      tree: this.tab(),
    };
    this.dialogs
      .open<MoveLeafResult, MoveLeafData<SubjectView>>(MoveLeafDialog, data)
      .closed.subscribe((to) => {
        if (to) void this.moveSubject(subject.id, to.folder, to.index);
        this.tree()?.focusRow(nodeId);
      });
  }

  protected drop(move: TreeMove): void {
    const tab = this.tab();
    if (tab.leaf(move.id)) {
      const place = tab.leafPlace(move);
      if (place) void this.moveSubject(place.leaf.id, place.folder, place.index);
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
        .map((s) => ({ id: s.id, name: s.name, isActive: s.isActive })),
      noun: 'subjects',
    };
    this.dialogs
      .open<boolean, DeleteFolderData>(DeleteFolderDialog, data)
      .closed.subscribe((yes) => {
        if (yes) void this.deleteFolder(folder);
        else this.tree()?.focusRow(folder.id);
      });
  }

  protected async setActive(subject: SubjectView, active: boolean): Promise<void> {
    const r = active
      ? await this.subjects.reactivate(subject.id)
      : await this.subjects.retire(subject.id);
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

  private async moveSubject(id: SubjectId, folder: FolderId | null, index: number): Promise<void> {
    const r = await this.subjects.move(id, folder, index);
    if (!r.ok) {
      subjectFailureToast(this.toasts, $localize`:@@subject.moveFailed:Could not move`, r.failure);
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
        'Subjects',
      );
  }

  private async deleteFolder(folder: FolderView): Promise<void> {
    const r = await this.folders.remove(folder.id);
    if (!r.ok) {
      void this.subjects.reload();
      return folderFailureToast(
        this.toasts,
        $localize`:@@folder.deleteFailed:Could not delete`,
        r.failure,
        'Subjects',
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
