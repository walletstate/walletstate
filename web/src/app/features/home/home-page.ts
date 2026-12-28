import { LiveAnnouncer } from '@angular/cdk/a11y';
import { CdkDrag, type CdkDragDrop, CdkDropList } from '@angular/cdk/drag-drop';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import {
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormField, form, submit, validate } from '@angular/forms/signals';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import type { Card, DashboardView, WalletId } from '../../api/generated';
import { currencyOptions } from '../../core/analytics/currency-options';
import { SessionStore } from '../../core/auth/session';
import { errorText } from '../../core/errors/error-text';
import { ruleText } from '../../core/errors/rule-text';
import { serverErrors } from '../../core/errors/server-errors';
import { UnsavedChanges } from '../../core/page/unsaved-changes';
import { Button, IconButton } from '../../ui/button/button';
import { ConfirmDialog, type ConfirmData } from '../../ui/dialog/confirm-dialog';
import { Dialogs } from '../../ui/dialog/dialog';
import { Input } from '../../ui/field/field';
import { Icon } from '../../ui/icon/icon';
import { Empty, ErrorState } from '../../ui/states/states';
import { Toasts } from '../../ui/toast/toast';
import { PhoneWidth } from '../../core/page/breakpoints';
import { CardData } from './card-data';
import { CardEditor, type CardEditorData } from './card-editor';
import { CardGrid } from './card-grid';
import type { CardSize } from './card-resize';
import { cardName, cardTypes } from './cards/card-kinds';
import {
  MaxNameLength,
  DashboardNameDialog,
  type DashboardNameData,
} from './dashboard-name-dialog';
import { DashboardDraft, type Slot } from './dashboard-draft';
import { DashboardsStore } from './dashboards-store';
import { ViewButton } from './view-choice-button';
import { ViewChoiceRoute } from './view-choice-route';

/** What the edit mode learned from a refused save. */
type Conflict = 'changed' | 'deleted';

/** «Головна»: the wallet's dashboards as tabs, the cards of the open one, and its edit mode. */
@Component({
  selector: 'ws-home-page',
  imports: [
    Button,
    CardGrid,
    CdkDrag,
    CdkDropList,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    Empty,
    ErrorState,
    FormField,
    Icon,
    IconButton,
    Input,
    ViewButton,
  ],
  providers: [ViewChoiceRoute],
  templateUrl: './home-page.html',
  host: {
    class: 'page page-list',
    // The cards lay out by the width of the page, and an inline element is no query container.
    style: 'display: block',
    '(window:beforeunload)': 'warnBeforeUnload($event)',
  },
})
export class HomePage {
  protected readonly store = inject(DashboardsStore);
  private readonly data = inject(CardData);
  private readonly session = inject(SessionStore);
  private readonly router = inject(Router);
  private readonly dialogs = inject(Dialogs);
  private readonly toasts = inject(Toasts);
  private readonly announcer = inject(LiveAnnouncer);
  private readonly unsaved = inject(UnsavedChanges);
  private readonly grid = viewChild(CardGrid);
  private readonly viewRoute = inject(ViewChoiceRoute);

  /** `:dashboardId` of the address. */
  readonly dashboardId = input<string>();

  /** The name as typed in the edit bar. */
  private readonly nameModel = signal({ name: '' });
  protected readonly nameForm = form(this.nameModel, (p) => {
    validate(p.name, ({ value }) => {
      const length = value().trim().length;
      if (length === 0)
        return { kind: 'required', message: $localize`:@@dash.nameRequired:Enter a name.` };
      return length > MaxNameLength
        ? { kind: 'maxLength', message: ruleText({ kind: 'maxLength', maxLength: MaxNameLength }) }
        : null;
    });
  });

  protected readonly draft = signal<DashboardDraft | null>(null);
  protected readonly conflict = signal<Conflict | null>(null);
  protected readonly saving = signal(false);

  protected readonly current = computed<DashboardView | undefined>(() => {
    const id = this.dashboardId();
    return id === undefined ? this.store.main() : this.store.of(id);
  });

  /** What the grid shows: the draft while editing, the stored dashboard otherwise. */
  protected readonly slots = computed<readonly Slot[]>(
    () => this.draft()?.slots() ?? this.current()?.cards.map((card, key) => ({ key, card })) ?? [],
  );

  /** The common choice over the cards; the edit mode shows them as they are stored. */
  protected readonly view = computed(() => (this.draft() ? null : this.viewRoute.choice()));

  protected readonly menuLabel = computed(() => {
    const name = this.current()?.name ?? '';
    return $localize`:@@dash.menuLabel:Actions for dashboard “${name}:name:”`;
  });
  protected readonly canMoveLeft = computed(() => (this.current()?.idx ?? 0) > 0);
  protected readonly canMoveRight = computed(
    () => (this.current()?.idx ?? 0) < this.store.list().length - 1,
  );
  protected readonly nameError = computed(
    () => this.nameForm.name().errors()[0]?.message ?? this.nameForm().errors()[0]?.message ?? null,
  );
  protected readonly tabsLabel = $localize`:@@dash.tabs:Dashboards`;

  private dragged = false;
  /** The address (`:dashboardId`) the draft was opened at. */
  private editedAt: string | undefined;
  /** A touch has to rest on a tab before it drags, so a swipe still scrolls the row. */
  protected readonly tabDragDelay = { touch: 300, mouse: 0 };

  constructor() {
    let seenWallet: WalletId | null | undefined;
    effect(() => {
      const wallet = this.session.session()?.walletId ?? null;
      untracked(() => {
        // A draft belongs to a dashboard of the wallet it was opened in.
        if (seenWallet !== undefined && wallet !== seenWallet) {
          this.cancel();
          this.store.startEditing.set(null);
          this.viewRoute.leave();
        }
        seenWallet = wallet;
        this.store.enter(wallet);
        this.data.enter(wallet);
      });
    });
    effect(() => {
      const { currency } = this.viewRoute.choice();
      if (!currency || this.data.walletAssets.status() !== 'ready') return;
      const offered = currencyOptions(this.data.walletAssets.active(), this.data.reporting());
      if (offered.length < 2 || !offered.some((o) => o.id === currency))
        untracked(() => this.viewRoute.dropCurrency());
    });
    effect(() => {
      const ready = this.store.status() === 'ready';
      const id = this.dashboardId();
      if (ready && id !== undefined && !this.store.of(id) && !this.draft())
        untracked(() => void this.router.navigate(['/home'], { replaceUrl: true }));
    });
    effect(() => {
      const id = this.dashboardId();
      untracked(() => {
        // Another dashboard in the address (Back, a link) leaves the edit mode of the one the draft was opened on.
        if (this.draft() && id !== this.editedAt) this.cancel();
      });
    });
    effect(() => {
      const wanted = this.store.startEditing();
      const dashboard = this.current();
      if (wanted && dashboard && dashboard.id === wanted) {
        untracked(() => {
          this.store.startEditing.set(null);
          this.edit();
        });
      }
    });
    effect((onCleanup) => {
      if (this.draft()?.dirty()) onCleanup(this.unsaved.register(() => this.askToLeave()));
    });
  }

  /** The guard of the route: asks before leaving an edit with unsaved changes. */
  confirmLeave(): boolean | Promise<boolean> {
    return this.draft()?.dirty() ? this.askToLeave() : true;
  }

  protected warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.draft()?.dirty()) event.preventDefault();
  }

  protected reload(): void {
    void this.store.load();
  }

  // --- tabs and the dashboard's menu ---

  protected open(event: MouseEvent, id: string): void {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    // Another dashboard starts without a common choice; the shown one keeps it.
    if (!this.dragged)
      void this.router.navigate(['/home', id], {
        queryParamsHandling: id === this.current()?.id ? 'preserve' : '',
      });
  }

  protected dragStarted(): void {
    this.dragged = true;
  }

  protected dragEnded(): void {
    setTimeout(() => (this.dragged = false));
  }

  protected dropTab(event: CdkDragDrop<unknown>): void {
    const dashboard = this.store.list()[event.previousIndex];
    if (dashboard && event.previousIndex !== event.currentIndex)
      void this.moveDashboard(dashboard, event.currentIndex);
  }

  protected moveBy(direction: -1 | 1): void {
    const dashboard = this.current();
    if (dashboard) void this.moveDashboard(dashboard, dashboard.idx + direction);
  }

  private async moveDashboard(dashboard: DashboardView, index: number): Promise<void> {
    // On `/home` the first dashboard is shown: when the move changes which one is first, the address pins the shown one.
    const shown = this.current();
    if (this.dashboardId() === undefined && shown && (dashboard.idx === 0 || index === 0))
      void this.router.navigate(['/home', shown.id], {
        replaceUrl: true,
        queryParamsHandling: 'preserve',
      });
    const r = await this.store.move(dashboard.id, index);
    if (!r.ok)
      this.toasts.show(
        'err',
        $localize`:@@dash.moveFailed:Could not move`,
        errorText(r.failure).message,
      );
  }

  protected newDashboard(): void {
    const data: DashboardNameData = {
      heading: $localize`:@@dash.newHeading:New dashboard`,
      action: $localize`:@@dash.create:Create`,
      name: '',
      create: (name) => this.store.create(name),
    };
    this.dialogs
      .open<DashboardView, DashboardNameData>(DashboardNameDialog, data)
      .closed.subscribe((created) => {
        if (!created) return;
        this.store.startEditing.set(created.id);
        void this.router.navigate(['/home', created.id]);
      });
  }

  protected async confirmDelete(): Promise<void> {
    const dashboard = this.current();
    if (!dashboard) return;
    const name = dashboard.name;
    const yes = await this.ask({
      heading: $localize`:@@dash.deleteHeading:Delete the dashboard?`,
      text: $localize`:@@dash.deleteText:“${name}:name:” and its cards will be deleted for good for every member of the wallet.`,
      confirm: $localize`:@@dash.delete:Delete`,
      danger: true,
    });
    if (!yes) return;
    const r = await this.store.remove(dashboard.id);
    if (!r.ok && !(r.failure.kind === 'api' && r.failure.body.error === 'DashboardNotFound'))
      return void this.toasts.show(
        'err',
        $localize`:@@dash.deleteFailed:Could not delete`,
        errorText(r.failure).message,
      );
    this.toasts.show('ok', $localize`:@@dash.deleted:Dashboard deleted`, name);
    await this.router.navigate(['/home']);
  }

  // --- edit mode ---

  protected edit(): void {
    const dashboard = this.current();
    if (!dashboard) return;
    this.nameModel.set({ name: dashboard.name });
    this.conflict.set(null);
    this.editedAt = this.dashboardId();
    this.draft.set(
      new DashboardDraft(
        dashboard,
        computed(() => this.nameModel().name),
      ),
    );
  }

  protected cancel(): void {
    this.draft.set(null);
    this.conflict.set(null);
  }

  /** Takes the other member's version in place of the draft. */
  protected loadNew(): void {
    const draft = this.draft();
    if (!draft) return;
    const dashboard = this.store.of(draft.source.id);
    if (!dashboard) return this.cancel();
    this.nameModel.set({ name: dashboard.name });
    this.conflict.set(null);
    this.draft.set(
      new DashboardDraft(
        dashboard,
        computed(() => this.nameModel().name),
      ),
    );
  }

  protected async save(): Promise<void> {
    await submit(this.nameForm, async () => {
      const draft = this.draft();
      if (!draft) return undefined;
      this.saving.set(true);
      const r = await this.store.update(draft.source.id, draft.body());
      this.saving.set(false);
      // The wallet changed meanwhile: the draft is gone and the answer is not about this screen.
      if (this.draft() !== draft) return undefined;
      if (r.ok) {
        this.draft.set(null);
        this.conflict.set(null);
        return undefined;
      }
      const code = r.failure.kind === 'api' ? r.failure.body.error : null;
      if (code === 'DashboardVersionConflict' || code === 'DashboardNotFound') {
        this.conflict.set(code === 'DashboardNotFound' ? 'deleted' : 'changed');
        await this.store.reload();
        return undefined;
      }
      return serverErrors(r.failure, { fields: { name: this.nameForm.name } });
    });
  }

  /** The dashboard was deleted while edited: creates it again with the draft's name and cards. */
  protected async saveAsNew(): Promise<void> {
    const draft = this.draft();
    if (!draft) return;
    const r = await this.store.create(draft.body().name, draft.ownCards());
    if (this.draft() !== draft) return;
    if (!r.ok)
      return void this.toasts.show(
        'err',
        $localize`:@@dash.createFailed:Could not create`,
        errorText(r.failure).message,
      );
    this.cancel();
    await this.router.navigate(['/home', r.value.id]);
  }

  protected addCard(): void {
    this.openEditor(null, null);
  }

  protected setUp(key: number): void {
    if (!this.draft()) this.edit();
    const slot = this.draft()
      ?.slots()
      .find((s) => s.key === key);
    if (slot) this.openEditor(slot.key, slot.card);
  }

  private openEditor(key: number | null, card: Card | null): void {
    const draft = this.draft() ?? this.startDraft();
    if (!draft) return;
    const type = cardTypes[0] ?? 'NetWorth';
    const data: CardEditorData = { card, type };
    const phone = typeof matchMedia === 'function' && matchMedia(PhoneWidth).matches;
    this.dialogs
      .open<Card, CardEditorData>(CardEditor, data, { width: 940, fullscreen: phone })
      .closed.subscribe((result) => {
        if (!result) return;
        if (key === null) {
          draft.add(result);
          this.announce($localize`:@@dash.added:Card added`);
        } else draft.replace(key, result);
      });
  }

  private startDraft(): DashboardDraft | null {
    this.edit();
    return this.draft();
  }

  protected moved(event: { readonly from: number; readonly to: number }): void {
    const draft = this.draft();
    if (!draft) return;
    const slot = draft.slots()[event.from];
    const at = draft.move(event.from, event.to);
    if (at === null || !slot) return;
    const count = draft.slots().length;
    const name = cardName(slot.card);
    const position = at + 1;
    this.announce(
      $localize`:@@dash.moved:“${name}:name:” moved to position ${position}:position: of ${count}:count:`,
    );
    setTimeout(() => this.grid()?.focusCard(at));
  }

  protected resized(event: { readonly key: number; readonly size: CardSize }): void {
    const draft = this.draft();
    const slot = draft?.slots().find((s) => s.key === event.key);
    if (!draft || !slot || !draft.resize(event.key, event.size.width, event.size.height)) return;
    const name = cardName(slot.card);
    const { width, height } = event.size;
    this.announce(
      $localize`:@@dash.resized:“${name}:name:” is now ${width}:width: of 12 wide and ${height}:height: tall`,
    );
    setTimeout(() => this.grid()?.focusCard(draft.indexOf(event.key)));
  }

  protected removeCard(key: number): void {
    const draft = this.draft();
    const slot = draft?.slots().find((s) => s.key === key);
    if (!draft || !slot) return;
    const index = draft.indexOf(key);
    draft.remove(key);
    const name = cardName(slot.card);
    this.announce($localize`:@@dash.removed:Card “${name}:name:” removed`);
    setTimeout(() =>
      draft.slots().length === 0
        ? this.grid()?.focusAdd()
        : this.grid()?.focusCard(Math.min(index, draft.slots().length - 1)),
    );
  }

  private announce(message: string): void {
    void this.announcer.announce(message);
  }

  private async askToLeave(): Promise<boolean> {
    return this.ask({
      heading: $localize`:@@dash.leaveHeading:Leave without saving?`,
      text: $localize`:@@dash.leaveText:Changes to this dashboard have not been saved and will be lost.`,
      confirm: $localize`:@@dash.leave:Leave`,
      cancel: $localize`:@@dash.stay:Stay`,
      danger: true,
    });
  }

  private ask(data: ConfirmData): Promise<boolean> {
    return firstValueFrom(this.dialogs.open<boolean, ConfirmData>(ConfirmDialog, data).closed, {
      defaultValue: false,
    }).then((yes) => yes === true);
  }
}
