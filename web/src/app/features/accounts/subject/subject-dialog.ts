import { Component, computed, inject, signal } from '@angular/core';
import { FormField, form, submit, validate } from '@angular/forms/signals';

import type {
  AccountId,
  AssetId,
  CreateSubjectError,
  FolderId,
  SubjectLink,
  SubjectView,
  UpdateSubjectError,
} from '../../../api/generated';
import { SessionStore } from '../../../core/auth/session';
import { IconsStore } from '../../../core/icons/icons-store';
import { EntryLookups } from '../../../core/entries/entry-lookups';
import { isHolding } from '../../../core/entries/entry-shape';
import { ruleText } from '../../../core/errors/rule-text';
import { serverErrors } from '../../../core/errors/server-errors';
import { MaxNameLength } from '../../../core/folders/folder-dialog';
import { holdingKinds } from '../../../core/holdings/holding-text';
import type { FoldersStore } from '../../../core/folders/folders-store';
import type { ApiResult } from '../../../core/http/api-result';
import type { SubjectsStore } from '../../../core/subjects/subjects-store';
import { WalletAssetsStore } from '../../../core/wallet-assets/wallet-assets-store';
import { Button } from '../../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../../ui/dialog/dialog';
import { Field, Input, Select } from '../../../ui/field/field';
import { IconPicker } from '../../../ui/icon-picker/icon-picker';
import { Segmented, type SegmentOption } from '../../../ui/segmented/segmented';
import { type KeyValueTag, TagInput } from '../../../ui/tag-input/tag-input';
import { Toasts } from '../../../ui/toast/toast';
import { TagsStore } from '../../../core/tags/tags-store';
import { subjectFailureToast } from './subject-failure';
import type { SubjectsTab } from './subject-tree';

/** `create` in `folder` (null: the top level), or `edit` of `subject`. */
export type SubjectDialogData =
  | {
      readonly mode: 'create';
      readonly store: SubjectsStore;
      readonly folders: FoldersStore;
      readonly tree: SubjectsTab;
      readonly folder: FolderId | null;
    }
  | {
      readonly mode: 'edit';
      readonly store: SubjectsStore;
      readonly folders: FoldersStore;
      readonly tree: SubjectsTab;
      readonly subject: SubjectView;
    };

type LinkKind = 'none' | 'asset' | 'account';

/** Failures that mean the screen is out of date: the dialog closes and the tab reloads. */
const leaving: readonly string[] = [
  'SubjectNotFound',
  'SubjectFolderNotFound',
  'SubjectLimitReached',
];

interface Choice {
  readonly id: string;
  readonly label: string;
}

/** The subject dialog closes with the saved subject. */
@Component({
  selector: 'ws-subject-dialog',
  imports: [Button, DialogLayout, Field, FormField, IconPicker, Input, Segmented, Select, TagInput],
  providers: [TagsStore],
  template: `
    <form (submit)="save($event)" novalidate>
      <ws-dialog [heading]="heading" wide>
        @if (subtitle(); as text) {
          <p class="form-note">{{ text }}</p>
        }
        <ws-field
          i18n-label="@@subject.name"
          label="Name"
          for="subject-name"
          i18n-hint="@@subject.nameHint"
          hint="Up to 64 characters."
          [field]="form.name"
        >
          <input
            wsInput
            id="subject-name"
            autocomplete="off"
            [formField]="form.name"
            [wsInvalid]="form.name().touched() && form.name().invalid()"
          />
        </ws-field>
        @if (data.mode === 'create') {
          <ws-field i18n-label="@@subject.folder" label="Folder" for="subject-folder">
            <select wsSelect id="subject-folder" [formField]="form.folder">
              <option value="" i18n="@@subject.topLevel">Top level</option>
              @for (choice of choices; track choice.id) {
                <option [value]="choice.id">{{ choice.path }}</option>
              }
            </select>
          </ws-field>
        }
        @if (isDeposit) {
          <ws-field
            i18n-label="@@subject.linkedTo"
            label="Linked to"
            for="subject-deposit-link"
            i18n-hint="@@subject.depositLinkHint"
            hint="A deposit keeps its account while it has deposit terms."
            [field]="form.linkKind"
          >
            <input wsInput id="subject-deposit-link" readonly [value]="linkName()" />
          </ws-field>
        } @else if (isHolding) {
          <ws-field
            i18n-label="@@subject.linkedTo"
            label="Linked to"
            for="subject-holding-link"
            i18n-hint="@@subject.holdingLinkHint"
            hint="A bond, fund or stock keeps its asset while it has payout settings."
            [field]="form.linkKind"
          >
            <input wsInput id="subject-holding-link" readonly [value]="linkName()" />
          </ws-field>
        } @else {
          <fieldset class="field">
            <legend i18n="@@subject.linkedTo">Linked to</legend>
            <ws-segmented
              i18n-label="@@subject.linkedTo"
              label="Linked to"
              [options]="kinds"
              [formField]="form.linkKind"
            />
            <span class="field-hint" i18n="@@subject.linkHint">
              For reference only: the link does not add postings to the subject.
            </span>
          </fieldset>
          @if (model().linkKind === 'asset') {
            <ws-field
              i18n-label="@@subject.asset"
              label="Asset"
              for="subject-asset"
              [field]="form.asset"
            >
              <select wsSelect id="subject-asset" [formField]="form.asset">
                <option value="" i18n="@@subject.choose">Choose…</option>
                @for (o of assetChoices(); track o.id) {
                  <option [value]="o.id">{{ o.label }}</option>
                }
              </select>
            </ws-field>
          }
          @if (model().linkKind === 'account') {
            <ws-field
              i18n-label="@@subject.account"
              label="Account"
              for="subject-account"
              [field]="form.account"
            >
              <select wsSelect id="subject-account" [formField]="form.account">
                <option value="" i18n="@@subject.choose">Choose…</option>
                @for (o of accountChoices(); track o.id) {
                  <option [value]="o.id">{{ o.label }}</option>
                }
              </select>
            </ws-field>
          }
        }
        <ws-field i18n-label="@@icon.label" label="Icon" for="subject-icon" [field]="form.icon">
          <ws-icon-picker
            inputId="subject-icon"
            purpose="Subjects"
            [icons]="icons.list()"
            [actions]="icons.actions"
            [formField]="form.icon"
          />
        </ws-field>
        <ws-field
          label="Tags"
          i18n-label="@@subject.tags"
          for="subject-tags"
          i18n-hint="@@subject.tagsHint"
          hint="Optional. Type key=value and press Enter."
        >
          <ws-tag-input
            inputId="subject-tags"
            i18n-label="@@subject.tagsNew"
            label="New tag"
            [suggestions]="tags.list()"
            [formField]="form.tags"
          />
        </ws-field>
        <button
          dialogActions
          wsButton="ghost"
          type="button"
          (click)="ref.close()"
          i18n="@@common.cancel"
        >
          Cancel
        </button>
        <button dialogActions wsButton="primary" type="submit" [disabled]="form().submitting()">
          @if (data.mode === 'create') {
            <span i18n="@@subject.create">Create</span>
          } @else {
            <span i18n="@@subject.save">Save</span>
          }
        </button>
      </ws-dialog>
    </form>
  `,
})
export class SubjectDialog {
  protected readonly ref = inject<DialogRef<SubjectView>>(DialogRef);
  protected readonly data = inject<SubjectDialogData>(DIALOG_DATA);
  private readonly toasts = inject(Toasts);
  private readonly session = inject(SessionStore);
  private readonly lookups = inject(EntryLookups);
  private readonly walletAssets = inject(WalletAssetsStore);
  protected readonly icons = inject(IconsStore);
  protected readonly tags = inject(TagsStore);

  protected readonly heading =
    this.data.mode === 'create'
      ? $localize`:@@subject.newHeading:New subject`
      : $localize`:@@subject.editHeading:Edit subject`;
  protected readonly choices = this.data.tree.folderChoices();
  protected readonly kinds: readonly SegmentOption<LinkKind>[] = [
    { value: 'none', label: $localize`:@@subject.linkNone:Nothing` },
    { value: 'asset', label: $localize`:@@subject.linkAsset:An asset` },
    { value: 'account', label: $localize`:@@subject.linkAccount:An account` },
  ];

  protected readonly subtitle = computed(() => {
    const id = this.data.mode === 'create' ? this.data.folder : null;
    const folder = id ? this.data.tree.folders.get(id) : undefined;
    return folder ? $localize`:@@subject.inFolder:In folder “${folder.name}:name:”` : null;
  });

  protected readonly isDeposit = this.data.mode === 'edit' && this.data.subject.kind === 'Deposit';
  protected readonly isHolding =
    this.data.mode === 'edit' && holdingKinds.includes(this.data.subject.kind);
  protected readonly linkName = computed(() => {
    const link = this.data.mode === 'edit' ? this.data.subject.link : null;
    if (link?.type === 'Account') return this.lookups.nameOf(link.account);
    return link?.type === 'Asset' ? (this.walletAssets.of(link.asset)?.asset.ticker ?? '') : '';
  });

  private readonly current = this.data.mode === 'edit' ? this.data.subject.link : null;

  protected readonly model = signal<{
    name: string;
    folder: string;
    linkKind: LinkKind;
    asset: string;
    account: string;
    icon: string | null;
    tags: readonly KeyValueTag[];
  }>({
    name: this.data.mode === 'edit' ? this.data.subject.name : '',
    folder: this.data.mode === 'create' ? (this.data.folder ?? '') : '',
    linkKind: this.current?.type === 'Asset' ? 'asset' : this.current ? 'account' : 'none',
    asset: this.current?.type === 'Asset' ? this.current.asset : '',
    account: this.current?.type === 'Account' ? this.current.account : '',
    icon: this.data.mode === 'edit' ? (this.data.subject.icon ?? null) : null,
    tags:
      this.data.mode === 'edit'
        ? this.data.subject.tags.map((t) => ({ name: t.key, value: t.value }))
        : [],
  });

  protected readonly form = form(this.model, (p) => {
    validate(p.name, ({ value }) => {
      const length = value().trim().length;
      if (length === 0)
        return { kind: 'required', message: $localize`:@@subject.nameRequired:Enter a name.` };
      return length > MaxNameLength
        ? { kind: 'maxLength', message: ruleText({ kind: 'maxLength', maxLength: MaxNameLength }) }
        : null;
    });
    validate(p.asset, ({ value, valueOf }) =>
      valueOf(p.linkKind) === 'asset' && value() === ''
        ? { kind: 'required', message: $localize`:@@subject.assetRequired:Choose an asset.` }
        : null,
    );
    validate(p.account, ({ value, valueOf }) =>
      valueOf(p.linkKind) === 'account' && value() === ''
        ? { kind: 'required', message: $localize`:@@subject.accountRequired:Choose an account.` }
        : null,
    );
  });

  /** The wallet's enabled assets; the asset the subject is already linked to stays choosable even when disabled. */
  protected readonly assetChoices = computed<Choice[]>(() => {
    const kept = this.current?.type === 'Asset' ? this.current.asset : null;
    return this.walletAssets
      .list()
      .filter((w) => w.isActive || w.asset.id === kept)
      .map((w) => ({
        id: w.asset.id,
        label: `${w.asset.ticker} · ${w.displayName || w.asset.name}`,
      }));
  });

  /** The active accounts that hold money; the account the subject is already linked to stays choosable. */
  protected readonly accountChoices = computed<Choice[]>(() => {
    const kept = this.current?.type === 'Account' ? this.current.account : null;
    return this.lookups
      .ordered(this.lookups.accounts())
      .filter((a) => a.id === kept || (a.isActive && isHolding(a)))
      .map((a) => ({ id: a.id, label: this.lookups.pathOfAccount(a) }));
  });

  constructor() {
    void this.tags.load(['Subject']);
    const wallet = this.session.session()?.walletId ?? null;
    this.lookups.enter(wallet);
    this.walletAssets.enter(wallet);
    this.icons.enter(wallet);
  }

  private link(): SubjectLink | null {
    const m = this.model();
    if (m.linkKind === 'asset') return { type: 'Asset', asset: m.asset as AssetId };
    if (m.linkKind === 'account') return { type: 'Account', account: m.account as AccountId };
    return null;
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.form, async () => {
      const m = this.model();
      const data = this.data;
      const body = {
        name: m.name.trim(),
        link: this.link(),
        icon: m.icon,
        tags: m.tags.map((t) => ({ key: t.name, value: t.value })),
      };
      const r: ApiResult<SubjectView, CreateSubjectError | UpdateSubjectError> =
        data.mode === 'create'
          ? await data.store.create({ ...body, folder: (m.folder || null) as FolderId | null })
          : await data.store.update(data.subject.id, body);
      if (!r.ok) {
        const code = r.failure.kind === 'api' ? r.failure.body.error : '';
        if (leaving.includes(code)) {
          this.ref.close();
          subjectFailureToast(
            this.toasts,
            data.mode === 'create'
              ? $localize`:@@subject.createFailed:Could not create`
              : $localize`:@@subject.saveFailed:Could not save`,
            r.failure,
          );
          void data.folders.reload();
          return undefined;
        }
        return serverErrors(r.failure, {
          codes: {
            SubjectNameTaken: this.form.name,
            SubjectLinkLocked: this.form.linkKind,
            SubjectLinkNotFound: m.linkKind === 'asset' ? this.form.asset : this.form.account,
            IconNotFound: this.form.icon,
          },
          fields: { name: this.form.name, folder: this.form.folder, icon: this.form.icon },
        });
      }
      this.ref.close(r.value);
      const name = r.value.name;
      this.toasts.show(
        'ok',
        data.mode === 'create'
          ? $localize`:@@subject.created:Subject created`
          : $localize`:@@subject.saved:Changes saved`,
        $localize`:@@subject.quoted:“${name}:name:”`,
      );
      return undefined;
    });
  }
}
