import { Component, computed, inject, signal } from '@angular/core';
import { FormField, form, submit, validate } from '@angular/forms/signals';

import {
  type AccountType,
  type AccountView,
  AssetsApi,
  type CreateAccountError,
  type FolderId,
  type FolderKind,
  type IconPurpose,
  type UpdateAccountError,
} from '../../../api/generated';
import { IconsStore } from '../../../core/icons/icons-store';
import { SessionStore } from '../../../core/auth/session';
import { ruleText } from '../../../core/errors/rule-text';
import { serverErrors } from '../../../core/errors/server-errors';
import { type ApiResult, request } from '../../../core/http/api-result';
import { walletAssetName } from '../../../core/wallet-assets/wallet-asset-order';
import { WalletAssetsStore } from '../../../core/wallet-assets/wallet-assets-store';
import { Button } from '../../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../../ui/dialog/dialog';
import { Field, Input, Select } from '../../../ui/field/field';
import { IconPicker } from '../../../ui/icon-picker/icon-picker';
import { Segmented, type SegmentOption } from '../../../ui/segmented/segmented';
import { TagInput, type KeyValueTag } from '../../../ui/tag-input/tag-input';
import { Toasts } from '../../../ui/toast/toast';
import { TagsStore } from '../../../core/tags/tags-store';
import { MaxNameLength } from '../../../core/folders/folder-dialog';
import type { FoldersStore } from '../../../core/folders/folders-store';
import { accountFailureToast } from './account-failure';
import { kindText, typeName } from './account-labels';
import type { TabTree } from './account-tree';
import { AssetPicker, type PickedAsset } from './asset-picker';
import type { AccountsStore } from './accounts-store';

/** `create` in `folder` (null: the top level) of the tab `kind`, or `edit` of `account`. */
export type AccountDialogData =
  | {
      readonly mode: 'create';
      readonly kind: FolderKind;
      readonly store: AccountsStore;
      readonly folders: FoldersStore;
      readonly tree: TabTree;
      readonly folder: FolderId | null;
    }
  | {
      readonly mode: 'edit';
      readonly kind: FolderKind;
      readonly store: AccountsStore;
      readonly folders: FoldersStore;
      readonly tree: TabTree;
      readonly account: AccountView;
    };

/** Failures that mean the screen is out of date: the dialog closes and the tab reloads. */
const leaving: readonly string[] = [
  'AccountNotFound',
  'AccountFolderNotFound',
  'AccountLimitReached',
  'SystemAccountReadOnly',
];

/** The account dialog closes with the saved account. */
@Component({
  selector: 'ws-account-dialog',
  imports: [
    AssetPicker,
    Button,
    DialogLayout,
    Field,
    FormField,
    IconPicker,
    Input,
    Segmented,
    Select,
    TagInput,
  ],
  providers: [TagsStore],
  template: `
    <form (submit)="save($event)" novalidate>
      <ws-dialog [heading]="heading" wide>
        @if (subtitle(); as text) {
          <p class="form-note">{{ text }}</p>
        }
        <ws-field
          i18n-label="@@account.name"
          label="Name"
          for="account-name"
          i18n-hint="@@account.nameHint"
          hint="Up to 64 characters."
          [field]="form.name"
        >
          <input
            wsInput
            id="account-name"
            autocomplete="off"
            [formField]="form.name"
            [wsInvalid]="form.name().touched() && form.name().invalid()"
          />
        </ws-field>
        @if (data.mode === 'create' && data.kind === 'Accounts') {
          <fieldset class="field">
            <legend i18n="@@account.type">Type</legend>
            <ws-segmented
              i18n-label="@@account.type"
              label="Type"
              [options]="types"
              [formField]="form.type"
            />
            <span class="field-hint" i18n="@@account.typeHint">
              The type cannot be changed after the account is created.
            </span>
          </fieldset>
        } @else if (data.mode === 'edit') {
          <fieldset class="field">
            <legend i18n="@@account.type">Type</legend>
            <span>{{ fixedType }}</span>
          </fieldset>
        }
        <ws-field i18n-label="@@account.folder" label="Folder" for="account-folder">
          <select wsSelect id="account-folder" [formField]="form.folder">
            <option value="" i18n="@@account.topLevel">Top level</option>
            @for (choice of choices; track choice.id) {
              <option [value]="choice.id">{{ choice.path }}</option>
            }
          </select>
        </ws-field>
        <ws-field
          i18n-label="@@account.assets"
          label="Currencies and assets"
          for="account-assets"
          i18n-hint="@@account.assetsHint"
          hint="Only the enabled assets of the wallet, in its order. The first one is the default in forms. Leave empty for any."
          [field]="form.assets"
        >
          <ws-asset-picker
            inputId="account-assets"
            i18n-label="@@account.assetsSearch"
            label="Find among the wallet’s assets"
            [formField]="form.assets"
          />
        </ws-field>
        <ws-field i18n-label="@@icon.label" label="Icon" for="account-icon" [field]="form.icon">
          <ws-icon-picker
            inputId="account-icon"
            [purpose]="purpose"
            [icons]="icons.list()"
            [actions]="icons.actions"
            [formField]="form.icon"
          />
        </ws-field>
        <ws-field
          label="Tags"
          i18n-label="@@account.tags"
          for="account-tags"
          i18n-hint="@@account.tagsHint"
          hint="Optional. Type key=value and press Enter."
        >
          <ws-tag-input
            inputId="account-tags"
            i18n-label="@@account.tagsNew"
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
        <button
          dialogActions
          wsButton="primary"
          type="submit"
          [disabled]="form().submitting() || !ready()"
        >
          @if (data.mode === 'create') {
            <span i18n="@@account.create">Create</span>
          } @else {
            <span i18n="@@account.save">Save</span>
          }
        </button>
      </ws-dialog>
    </form>
  `,
})
export class AccountDialog {
  protected readonly ref = inject<DialogRef<AccountView>>(DialogRef);
  protected readonly data = inject<AccountDialogData>(DIALOG_DATA);
  private readonly toasts = inject(Toasts);
  private readonly assets = inject(AssetsApi);
  private readonly walletAssets = inject(WalletAssetsStore);
  private readonly session = inject(SessionStore);
  protected readonly icons = inject(IconsStore);
  protected readonly tags = inject(TagsStore);
  protected readonly purpose: IconPurpose =
    this.data.kind === 'Accounts' ? 'Accounts' : 'Categories';

  private readonly text = kindText(this.data.kind);
  protected readonly heading =
    this.data.mode === 'create' ? this.text.newHeading : this.text.editHeading;
  protected readonly choices = this.data.tree.folderChoices();
  protected readonly types: readonly SegmentOption<'Asset' | 'Liability'>[] = [
    { value: 'Asset', label: typeName('Asset') },
    { value: 'Liability', label: typeName('Liability') },
  ];
  protected readonly fixedType =
    this.data.mode === 'edit'
      ? $localize`:@@account.typeFixed:${typeName(this.data.account.type)}:type: · the type does not change`
      : '';

  protected readonly subtitle = computed(() => {
    const id = this.data.mode === 'create' ? this.data.folder : null;
    const folder = id ? this.data.tree.folders.get(id) : undefined;
    return folder ? $localize`:@@account.inFolder:In folder “${folder.name}:name:”` : null;
  });

  private readonly loaded = signal(this.data.mode === 'create');
  protected readonly ready = this.loaded.asReadonly();

  private readonly model = signal<{
    name: string;
    type: 'Asset' | 'Liability';
    folder: string;
    assets: readonly PickedAsset[];
    icon: string | null;
    tags: readonly KeyValueTag[];
  }>({
    name: this.data.mode === 'edit' ? this.data.account.name : '',
    type: 'Asset',
    folder: this.data.mode === 'edit' ? (this.data.account.folder ?? '') : (this.data.folder ?? ''),
    assets: [],
    icon: this.data.mode === 'edit' ? (this.data.account.icon ?? null) : null,
    tags:
      this.data.mode === 'edit'
        ? this.data.account.tags.map((t) => ({ name: t.key, value: t.value }))
        : [],
  });
  protected readonly form = form(this.model, (p) => {
    validate(p.name, ({ value }) => {
      const length = value().trim().length;
      if (length === 0)
        return { kind: 'required', message: $localize`:@@account.nameRequired:Enter a name.` };
      return length > MaxNameLength
        ? { kind: 'maxLength', message: ruleText({ kind: 'maxLength', maxLength: MaxNameLength }) }
        : null;
    });
  });

  constructor() {
    void this.tags.load(['Account']);
    this.icons.enter(this.session.session()?.walletId ?? null);
    if (this.data.mode === 'edit') void this.loadAssets(this.data.account);
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.form, async () => {
      const m = this.model();
      const data = this.data;
      const body = {
        name: m.name.trim(),
        folder: (m.folder || null) as FolderId | null,
        supportedAssets: m.assets.map((a) => a.id),
        icon: m.icon,
        tags: m.tags.map((t) => ({ key: t.name, value: t.value })),
      };
      const r: ApiResult<AccountView, CreateAccountError | UpdateAccountError> =
        data.mode === 'create'
          ? await data.store.create({ ...body, type: this.createType(data.kind, m.type) })
          : await data.store.update(data.account.id, body);
      if (!r.ok) {
        const code = r.failure.kind === 'api' ? r.failure.body.error : '';
        if (leaving.includes(code)) {
          this.ref.close();
          accountFailureToast(
            this.toasts,
            data.mode === 'create'
              ? $localize`:@@account.createFailed:Could not create`
              : $localize`:@@account.saveFailed:Could not save`,
            r.failure,
          );
          void data.folders.reload();
          return undefined;
        }
        const errors = serverErrors(r.failure, {
          codes: {
            AccountNameTaken: this.form.name,
            SupportedAssetNotFound: this.form.assets,
            IconNotFound: this.form.icon,
          },
          fields: {
            name: this.form.name,
            supportedAssets: this.form.assets,
            folder: this.form.folder,
            icon: this.form.icon,
          },
        });
        return code === 'AccountNameTaken' && data.kind !== 'Accounts'
          ? errors.map((e) => ({
              ...e,
              message: $localize`:@@error.CategoryNameTaken:A category with this name already exists.`,
            }))
          : errors;
      }
      data.store.remember(m.assets);
      this.ref.close(r.value);
      const name = r.value.name;
      this.toasts.show(
        'ok',
        data.mode === 'create' ? this.text.created : $localize`:@@account.saved:Changes saved`,
        $localize`:@@account.quoted:“${name}:name:”`,
      );
      return undefined;
    });
  }

  private createType(kind: FolderKind, chosen: 'Asset' | 'Liability'): AccountType {
    return kind === 'Income' ? 'Income' : kind === 'Expense' ? 'Expense' : chosen;
  }

  /** The chips of an account being edited: each asset by its wallet name, else its catalogue name. An asset that cannot be read stays as its id. */
  private async loadAssets(account: AccountView): Promise<void> {
    const known = this.walletAssets.status() === 'ready';
    const found = await Promise.all(
      account.supportedAssets.map(async (id): Promise<PickedAsset> => {
        const inWallet = known ? this.walletAssets.of(id) : undefined;
        if (inWallet) return { id, ticker: inWallet.asset.ticker, name: walletAssetName(inWallet) };
        const r = await request(this.assets.getAsset(id));
        return r.ok
          ? { id, ticker: r.value.ticker, name: r.value.name }
          : { id, ticker: id, name: '' };
      }),
    );
    this.model.update((m) => ({ ...m, assets: found }));
    this.loaded.set(true);
  }
}
