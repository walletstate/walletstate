import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  booleanAttribute,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  model,
  signal,
  viewChild,
} from '@angular/core';
import type { FormValueControl } from '@angular/forms/signals';

import type { IconPurpose, IconView } from '../../api/generated';
import {
  badFileText,
  fileSummary,
  fitsIcon,
  groupIcons,
  iconName,
  iconTypes,
  purposeGroupLabel,
  purposeLabel,
} from '../../core/icons/icon-text';
import type { IconActions } from '../../core/icons/icons-store';
import { watchPhone } from '../../core/page/breakpoints';
import { Button, IconButton } from '../button/button';
import { EntityIcon } from '../entity-icon/entity-icon';
import { Icon } from '../icon/icon';
import { InView } from '../in-view/in-view';
import { KeywordInput } from '../keyword-input/keyword-input';
import { PurposePills } from '../purpose-pills/purpose-pills';

type Step = 'pick' | 'upload' | 'edit';

let nextPicker = 0;

/**
 * The icon of an account, category, asset or subject, chosen from the wallet's library. It shows the picked icon
 * and opens a panel under it: search, «Без іконки», the icons made for the form's purpose, the others, and an
 * upload tile; a picture is loaded only when its cell comes into view. Uploading and editing go through `actions`;
 * their errors are shown in the panel.
 */
@Component({
  selector: 'ws-icon-picker',
  template: `
    <div class="pic-field">
      <button
        #trigger
        type="button"
        class="pic-cell"
        aria-haspopup="dialog"
        [attr.id]="inputId()"
        [attr.aria-expanded]="isOpen()"
        [attr.aria-describedby]="uid + '-name'"
        [disabled]="disabled()"
        (click)="toggle()"
      >
        <ws-entity-icon [iconId]="value()" [global]="global()" [round]="purpose() === 'Assets'">
          <ws-icon name="none" [size]="20" />
        </ws-entity-icon>
      </button>
      <span class="pic-field-name" [attr.id]="uid + '-name'">{{ shownName() }}</span>
    </div>
    @if (isOpen()) {
      <div
        class="menu pic-panel"
        role="dialog"
        i18n-aria-label="@@icons.pickerLabel"
        aria-label="Choose an icon"
        (keydown.escape)="escape($event)"
      >
        @switch (step()) {
          @case ('upload') {
            <div class="pic-step">
              <div class="pic-step-head">
                <button
                  type="button"
                  wsIconButton
                  i18n-label="@@icons.backLabel"
                  label="Back to icons"
                  (click)="backToPick()"
                >
                  <ws-icon name="back" />
                </button>
                <h2 i18n="@@icons.newIcon">New icon</h2>
              </div>
              <div class="pic-file">
                <div class="pic-preview">
                  @if (previewUrl(); as url) {
                    <img class="ent-icon" [src]="url" alt="" />
                  }
                </div>
                <div class="pic-file-meta">
                  <span class="mono">{{ chosenFile()?.name }}</span>
                  <span>{{ summary() }}</span>
                  <span>{{ purposeNote() }}</span>
                </div>
              </div>
              <div class="field">
                <label [attr.for]="uid + '-keywords'" i18n="@@icons.keywords">Keywords</label>
                <ws-keyword-input
                  [inputId]="uid + '-keywords'"
                  i18n-label="@@icons.newKeyword"
                  label="New keyword"
                  [(value)]="keywords"
                />
                <span class="field-hint" i18n="@@icons.keywordsHint">
                  Enter or a comma adds a word. The first word is the tooltip of the icon.
                </span>
              </div>
              @if (error(); as message) {
                <div class="pic-error" role="alert">
                  <ws-icon name="alert" [size]="16" /><span>{{ message }}</span>
                </div>
              }
              <div class="pic-actions">
                <span class="topbar-spacer"></span>
                <button
                  type="button"
                  wsButton="ghost"
                  size="sm"
                  (click)="backToPick()"
                  i18n="@@common.cancel"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  wsButton="primary"
                  size="sm"
                  [disabled]="busy()"
                  (click)="sendUpload()"
                  i18n="@@icons.upload"
                >
                  Upload
                </button>
              </div>
            </div>
          }
          @case ('edit') {
            <div class="pic-step">
              <div class="pic-step-head">
                <button
                  type="button"
                  wsIconButton
                  i18n-label="@@icons.backLabel"
                  label="Back to icons"
                  (click)="backToPick()"
                >
                  <ws-icon name="back" />
                </button>
                <h2 i18n="@@icons.editIcon">Edit icon</h2>
              </div>
              <div class="pic-file">
                <div class="pic-preview">
                  <ws-entity-icon [iconId]="value()" [global]="global()" />
                </div>
                <span class="pic-foot-note" i18n="@@icons.editNote"
                  >An icon of this wallet. The picture cannot be changed: upload a new one
                  instead.</span
                >
              </div>
              <div class="field">
                <span i18n="@@icons.purposes">Purposes</span>
                <ws-purpose-pills
                  i18n-label="@@icons.purposes"
                  label="Purposes"
                  [(value)]="editPurposes"
                />
                <span class="field-hint" i18n="@@icons.purposesHint">
                  The icon comes first in forms of these purposes and under «Others» in the rest.
                </span>
              </div>
              <div class="field">
                <label [attr.for]="uid + '-edit-keywords'" i18n="@@icons.keywords">Keywords</label>
                <ws-keyword-input
                  [inputId]="uid + '-edit-keywords'"
                  i18n-label="@@icons.newKeyword"
                  label="New keyword"
                  [(value)]="keywords"
                />
              </div>
              @if (error(); as message) {
                <div class="pic-error" role="alert">
                  <ws-icon name="alert" [size]="16" /><span>{{ message }}</span>
                </div>
              }
              <div class="pic-actions">
                <span class="topbar-spacer"></span>
                <button
                  type="button"
                  wsButton="ghost"
                  size="sm"
                  (click)="backToPick()"
                  i18n="@@common.cancel"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  wsButton="primary"
                  size="sm"
                  [disabled]="busy()"
                  (click)="sendEdit()"
                  i18n="@@icons.saveEdit"
                >
                  Save
                </button>
              </div>
            </div>
          }
          @default {
            <div class="search-box">
              <ws-icon name="search" [size]="16" />
              <input
                #searchInput
                class="input"
                i18n-placeholder="@@icons.searchPlaceholder"
                placeholder="Search by keywords"
                i18n-aria-label="@@icons.searchLabel"
                aria-label="Search icons"
                [value]="search()"
                (input)="search.set($any($event.target).value)"
                (keydown.enter)="$event.preventDefault()"
              />
            </div>
            @if (error(); as message) {
              <div class="pic-error" role="alert">
                <ws-icon name="alert" [size]="16" /><span>{{ message }}</span>
              </div>
            }
            <div
              class="pic-list"
              role="radiogroup"
              i18n-aria-label="@@icons.listLabel"
              aria-label="Icons"
            >
              @if (anyShown()) {
                <p class="pic-group">{{ groupLabel() }}</p>
              }
              <div class="pic-grid">
                <button
                  type="button"
                  class="pic-cell none"
                  role="radio"
                  i18n-aria-label="@@icons.none"
                  aria-label="No icon"
                  i18n-title="@@icons.none"
                  title="No icon"
                  data-id=""
                  [class.selected]="value() === null"
                  [attr.aria-checked]="value() === null"
                  [attr.tabindex]="tabStop() === '' ? 0 : -1"
                  (click)="choose(null)"
                  (keydown)="radioKey($event)"
                >
                  <ws-icon name="none" [size]="20" />
                </button>
                @for (icon of groups().matching; track icon.id) {
                  <ng-container *ngTemplateOutlet="cell; context: { $implicit: icon }" />
                }
                <button
                  type="button"
                  class="pic-cell upload"
                  i18n-aria-label="@@icons.uploadTile"
                  aria-label="Upload an icon"
                  i18n-title="@@icons.uploadTitle"
                  title="Upload"
                  (click)="fileInput().nativeElement.click()"
                >
                  <ws-icon name="upload" [size]="20" />
                </button>
              </div>
              @if (groups().others.length) {
                <p class="pic-group" i18n="@@icons.others">Others</p>
                <div class="pic-grid">
                  @for (icon of groups().others; track icon.id) {
                    <ng-container *ngTemplateOutlet="cell; context: { $implicit: icon }" />
                  }
                </div>
              }
            </div>
            @if (libraryStatus() === 'loading' && icons().length === 0) {
              <p class="pic-note" i18n="@@icons.loading">Loading icons…</p>
            } @else if (libraryStatus() === 'failed') {
              <div class="pic-error" role="alert">
                <ws-icon name="alert" [size]="16" />
                <span i18n="@@icons.loadFailed">The icons could not be loaded.</span>
                <button
                  type="button"
                  wsButton="ghost"
                  size="sm"
                  (click)="actions().reload()"
                  i18n="@@icons.retry"
                >
                  Try again
                </button>
              </div>
            } @else if (icons().length === 0) {
              <p class="pic-note" i18n="@@icons.empty">
                There are no icons yet. Upload a PNG, JPEG, WebP, AVIF or SVG picture up to 100 KB:
                the whole wallet will be able to use it.
              </p>
            } @else if (!anyShown()) {
              <p class="pic-note">{{ nothingFound() }}</p>
            }
            <input #fileEl type="file" hidden [attr.accept]="accept" (change)="picked($event)" />
            <div class="pic-foot">
              @if (selected()) {
                <span class="pic-foot-note">{{ selectedText() }}</span>
              }
              <span class="topbar-spacer"></span>
              @if (selected()?.scope === 'Wallet') {
                <button type="button" wsButton="ghost" size="sm" (click)="startEdit()">
                  <ws-icon name="edit" [size]="14" /><span i18n="@@icons.edit">Edit</span>
                </button>
              }
              @if (phone()) {
                <button
                  type="button"
                  wsButton="primary"
                  size="sm"
                  (click)="close()"
                  i18n="@@icons.done"
                >
                  Done
                </button>
              }
            </div>
          }
        }
      </div>
    }
    <ng-template #cell let-icon>
      <button
        type="button"
        class="pic-cell"
        role="radio"
        [class.selected]="icon.id === value()"
        [attr.aria-checked]="icon.id === value()"
        [attr.data-id]="icon.id"
        [attr.aria-label]="iconLabel(icon)"
        [attr.title]="iconLabel(icon)"
        [attr.tabindex]="tabStop() === icon.id ? 0 : -1"
        (click)="choose(icon.id)"
        (keydown)="radioKey($event)"
        (wsInView)="markInView(icon.id)"
      >
        <ws-entity-icon
          [iconId]="inView().has(icon.id) ? icon.id : null"
          [global]="global()"
          [round]="purpose() === 'Assets'"
        />
      </button>
    </ng-template>
  `,
  imports: [
    Button,
    EntityIcon,
    Icon,
    IconButton,
    InView,
    KeywordInput,
    NgTemplateOutlet,
    PurposePills,
  ],
})
export class IconPicker implements FormValueControl<string | null> {
  private readonly injector = inject(Injector);

  readonly value = model<string | null>(null);
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly inputId = input<string>();
  /** The purpose of the form: its icons come first. */
  readonly purpose = input.required<IconPurpose>();
  /** Every icon the wallet sees. */
  readonly icons = input.required<readonly IconView[]>();
  readonly actions = input.required<IconActions>();
  /** Pictures are fetched through the admin route, which needs no wallet. */
  readonly global = input(false, { transform: booleanAttribute });

  protected readonly accept = iconTypes.join(',');
  protected readonly uid = `ws-icon-picker-${nextPicker++}`;
  protected readonly libraryStatus = computed(() => this.actions().status());
  protected readonly phone = watchPhone();

  protected readonly isOpen = signal(false);
  protected readonly step = signal<Step>('pick');
  protected readonly search = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly chosenFile = signal<File | null>(null);
  protected readonly previewUrl = signal<string | null>(null);
  protected readonly keywords = signal<readonly string[]>([]);
  protected readonly editPurposes = signal<readonly IconPurpose[]>([]);
  /** The icons whose cells have come into view: only their pictures are loaded, the library can be hundreds. */
  protected readonly inView = signal<ReadonlySet<string>>(new Set());

  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');
  protected readonly fileInput = viewChild.required<ElementRef<HTMLInputElement>>('fileEl');

  protected readonly groups = computed(() =>
    groupIcons(this.icons(), this.purpose(), this.search()),
  );
  protected readonly anyShown = computed(
    () => this.groups().matching.length + this.groups().others.length > 0,
  );
  protected readonly groupLabel = computed(() => purposeGroupLabel(this.purpose()));
  protected readonly selected = computed(() => {
    const id = this.value();
    return id ? this.icons().find((i) => i.id === id) : undefined;
  });
  protected readonly shownName = computed(() => {
    const icon = this.selected();
    return icon ? iconName(icon) : $localize`:@@icons.none:No icon`;
  });
  protected readonly selectedText = computed(() => {
    const icon = this.selected();
    if (!icon) return '';
    const name = iconName(icon);
    return icon.scope === 'Global'
      ? $localize`:@@icons.selectedGlobal:Selected: “${name}:name:” · global`
      : $localize`:@@icons.selectedOwn:Selected: “${name}:name:” · wallet icon`;
  });
  protected readonly summary = computed(() => {
    const file = this.chosenFile();
    return file ? fileSummary(file) : '';
  });
  protected readonly purposeNote = computed(() => {
    const label = purposeLabel(this.purpose());
    return $localize`:@@icons.purposeNote:Purpose: “${label}:purpose:”`;
  });
  protected readonly nothingFound = computed(() => {
    const text = this.search().trim();
    return $localize`:@@icons.nothingFound:No icons with the word “${text}:text:”. Upload your own or change the search.`;
  });

  /** The one radio reachable with Tab: the selected icon when it is shown, else «Без іконки». */
  protected readonly tabStop = computed(() => {
    const id = this.value();
    if (!id) return '';
    const { matching, others } = this.groups();
    return [...matching, ...others].some((i) => i.id === id) ? id : '';
  });

  protected markInView(id: string): void {
    this.inView.update((ids) => new Set(ids).add(id));
  }

  protected iconLabel(icon: IconView): string {
    return iconName(icon);
  }

  protected toggle(): void {
    if (this.isOpen()) {
      this.close();
      return;
    }
    this.step.set('pick');
    this.search.set('');
    this.error.set(null);
    this.isOpen.set(true);
    afterNextRender(() => this.searchInput()?.nativeElement.focus(), { injector: this.injector });
  }

  protected close(): void {
    this.isOpen.set(false);
    this.backToPick();
    this.trigger().nativeElement.focus();
  }

  protected escape(event: Event): void {
    event.stopPropagation();
    if (this.step() === 'pick') this.close();
    else this.backToPick();
  }

  protected choose(id: string | null): void {
    this.value.set(id);
    this.error.set(null);
    if (!this.phone()) this.close();
  }

  protected backToPick(): void {
    this.step.set('pick');
    this.error.set(null);
    this.busy.set(false);
    this.forgetFile();
  }

  /** Arrow keys move through the icons and select as they go, like any radio group. */
  protected radioKey(event: KeyboardEvent): void {
    const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown';
    const back = event.key === 'ArrowLeft' || event.key === 'ArrowUp';
    if (!forward && !back) return;
    const radios = Array.from(
      (event.target as HTMLElement)
        .closest('[role="radiogroup"]')
        ?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? [],
    );
    const at = radios.indexOf(event.target as HTMLButtonElement);
    if (at < 0) return;
    event.preventDefault();
    const next = radios[(at + (forward ? 1 : -1) + radios.length) % radios.length];
    next?.focus();
    this.value.set(next?.dataset['id'] || null);
  }

  protected picked(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!fitsIcon(file)) {
      this.error.set(badFileText());
      return;
    }
    this.error.set(null);
    this.chosenFile.set(file);
    this.keywords.set([]);
    this.previewUrl.set(
      typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : null,
    );
    this.step.set('upload');
  }

  protected async sendUpload(): Promise<void> {
    const file = this.chosenFile();
    if (!file || this.busy()) return;
    this.busy.set(true);
    const outcome = await this.actions().upload({
      file,
      purpose: this.purpose(),
      keywords: this.keywords(),
    });
    this.busy.set(false);
    if (!outcome.ok) {
      this.error.set(outcome.message);
      return;
    }
    this.backToPick();
    this.choose(outcome.icon.id);
  }

  protected startEdit(): void {
    const icon = this.selected();
    if (!icon) return;
    this.keywords.set(icon.keywords);
    this.editPurposes.set(icon.purposes);
    this.error.set(null);
    this.step.set('edit');
  }

  protected async sendEdit(): Promise<void> {
    const icon = this.selected();
    if (!icon || this.busy()) return;
    this.busy.set(true);
    const failure = await this.actions().edit(icon.id, this.editPurposes(), this.keywords());
    this.busy.set(false);
    if (failure) {
      this.error.set(failure);
      return;
    }
    this.backToPick();
  }

  private forgetFile(): void {
    const url = this.previewUrl();
    if (url && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
    this.previewUrl.set(null);
    this.chosenFile.set(null);
  }
}
