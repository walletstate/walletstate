import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormField, submit } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import type {
  AccountType,
  ApiError,
  Delimiter,
  FieldType,
  MapperFieldInUse,
  MapperFormat,
  MapperId,
  MapperInUse,
} from '../../api/generated';
import { SessionStore } from '../../core/auth/session';
import { EntryLookups } from '../../core/entries/entry-lookups';
import { errorText } from '../../core/errors/error-text';
import { serverErrors } from '../../core/errors/server-errors';
import { FoldersStore } from '../../core/folders/folders-store';
import type { ApiFailure } from '../../core/http/api-failure';
import { PageTitle } from '../../core/page/page-title';
import { WalletAssetsStore } from '../../core/wallet-assets/wallet-assets-store';
import { Button, IconButton } from '../../ui/button/button';
import { Checkbox } from '../../ui/checkbox/checkbox';
import { Dialogs } from '../../ui/dialog/dialog';
import { Field, Input, Select } from '../../ui/field/field';
import { Icon } from '../../ui/icon/icon';
import { type SegmentOption, Segmented } from '../../ui/segmented/segmented';
import { ErrorState, SkeletonRows } from '../../ui/states/states';
import { type TabOption, Tabs } from '../../ui/tabs/tabs';
import { Toasts } from '../../ui/toast/toast';
import { type DeleteImportData, DeleteImportDialog } from './delete-import-dialog';
import { FieldSelect } from './field-select';
import { ImportsStore } from './imports-store';
import {
  type AccountMode,
  type AssetMode,
  MaxCounterpartFields,
  MaxFees,
  MaxFields,
  MaxTags,
  blankField,
  blankMapper,
  fieldNames,
  mapperBody,
  mapperForm,
  mapperModel,
  renamedBetween,
  renamedField,
} from './mapper-form';
import { MapperPreview } from './mapper-preview';
import { quotedList } from './quoted-list';
import { type RefSpot, refErrors, refText } from './ref-errors';
import { TargetSelect } from './target-select';

export const toMapperId = (value: string | undefined): MapperId | undefined =>
  value as MapperId | undefined;

type PaneId = 'form' | 'preview';

/** One mapper: format and rows, fields, and the operation they make, beside the preview on a sample. */
@Component({
  selector: 'ws-mapper-page',
  imports: [
    Button,
    Checkbox,
    ErrorState,
    Field,
    FieldSelect,
    FormField,
    Icon,
    IconButton,
    Input,
    MapperPreview,
    RouterLink,
    Segmented,
    Select,
    SkeletonRows,
    Tabs,
    TargetSelect,
  ],
  templateUrl: './mapper-page.html',
  styles: `
    :host {
      display: block;
      container: mapper / inline-size;
    }
    .mp-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) clamp(380px, 38.5%, 440px);
      gap: var(--sp-5);
      align-items: start;
      padding: var(--sp-5);
      max-width: 1440px;
      box-sizing: border-box;
    }
    .mp-col {
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
      min-width: 0;
      container: mapper-form / inline-size;
    }
    .mp-side {
      position: sticky;
      top: 0;
      min-width: 0;
    }
    .mp-t {
      width: 100%;
      border-collapse: collapse;
      font-size: 13.5px;
      table-layout: fixed;
      --select-pad-end: 28px;
    }
    .col-type {
      width: 8.5rem;
    }
    .col-change {
      width: 12rem;
    }
    .col-remove {
      width: 46px;
    }
    .mp-t th {
      font-size: 12px;
      font-weight: 400;
      color: var(--text-3);
      text-align: left;
      padding: 6px var(--sp-1);
      border-bottom: 1px solid var(--border);
    }
    .mp-t td {
      padding: 6px var(--sp-1);
      border-bottom: 1px solid var(--border);
      vertical-align: top;
    }
    .mp-t tr:last-child td {
      border-bottom: 0;
    }
    .mp-transform {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sp-2);
      align-items: center;
    }
    .mp-transform .input {
      flex: none;
      width: 4rem;
    }
    /* the browser keeps room for the arrow of the list of formats inside the input */
    .mp-change .input[list] {
      padding-right: 0;
    }
    .mp-bind {
      display: grid;
      grid-template-columns: 150px minmax(0, 1fr);
      gap: var(--sp-2) var(--sp-4);
      align-items: start;
    }
    .mp-bind > label,
    .mp-bind > .mp-label {
      font-size: 13.5px;
      font-weight: 600;
      padding-top: 9px;
    }
    .mp-pair {
      display: flex;
      gap: var(--sp-2);
      align-items: center;
      flex-wrap: wrap;
    }
    .mp-pair ws-target-select,
    .mp-pair ws-field-select,
    .mp-pair .select {
      width: auto;
      min-width: 0;
      flex: 1 1 140px;
    }
    .mp-cap,
    .mp-tabs,
    .mp-tab-save {
      display: none;
    }
    /* A field is a block where its row does not fit: its name and source, then its type and transform. */
    @container mapper-form (max-width: 659.98px) {
      .mp-t,
      .mp-t tbody {
        display: block;
      }
      .mp-t colgroup,
      .mp-t thead,
      .mp-t .mp-none {
        display: none;
      }
      .mp-t tr {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
        gap: var(--sp-2);
        padding: var(--sp-3) 0;
        border-bottom: 1px solid var(--border);
      }
      .mp-t tr:first-child {
        padding-top: 0;
      }
      .mp-t tr:last-child {
        border-bottom: 0;
      }
      .mp-t td {
        border: 0;
        padding: 0;
      }
      .mp-t td.mp-type {
        grid-area: 2 / 1;
      }
      .mp-t td.mp-change {
        grid-area: 2 / 2 / auto / -1;
      }
      /* level with the inputs, under the line of captions */
      .mp-t td.mp-remove {
        grid-area: 1 / 3;
        padding-top: 23px;
      }
      .mp-cap {
        display: block;
        margin-bottom: 4px;
        font-size: 12px;
        line-height: 18px;
        color: var(--text-3);
      }
    }
    /* The form and the check side by side need 980 px; below it they are two tabs. */
    @container mapper (max-width: 979.98px) {
      .mp-tabs {
        display: block;
        padding: var(--sp-5) var(--sp-5) 0;
      }
      .mp-grid {
        grid-template-columns: minmax(0, 1fr);
      }
      .mp-off {
        display: none;
      }
      .mp-side {
        position: static;
      }
      .mp-tab-save {
        display: flex;
        margin: var(--sp-4) 0 0 auto;
      }
    }
    @media (max-width: 767px) {
      .mp-tab-save {
        width: 100%;
        justify-content: center;
      }
      .mp-tabs {
        padding: var(--sp-3) var(--sp-3) 0;
      }
      /* the end of the scroll clears the floating button, as on every .page */
      .mp-grid {
        padding: var(--sp-3) var(--sp-3) calc(var(--sp-9) + 40px);
      }
      .mp-bind {
        grid-template-columns: minmax(0, 1fr);
      }
      .mp-bind > label,
      .mp-bind > .mp-label {
        padding-top: 0;
      }
    }
  `,
})
export class MapperPage {
  readonly mapperId = input<MapperId | undefined, string | undefined>(undefined, {
    transform: toMapperId,
  });

  protected readonly store = inject(ImportsStore);
  private readonly accounts = inject(EntryLookups);
  private readonly assets = inject(WalletAssetsStore);
  private readonly folders = inject(FoldersStore);
  private readonly session = inject(SessionStore);
  private readonly pageTitle = inject(PageTitle);
  private readonly router = inject(Router);
  private readonly dialogs = inject(Dialogs);
  private readonly toasts = inject(Toasts);

  protected readonly model = signal(blankMapper());
  protected readonly form = mapperForm(this.model);
  protected readonly sample = signal('');
  protected readonly pane = signal<PaneId>('form');
  protected readonly loaded = signal<'loading' | 'ready' | 'failed'>('loading');
  protected readonly failure = signal<ApiFailure | null>(null);
  protected readonly inUse = signal<string | null>(null);

  protected readonly isNew = computed(() => this.mapperId() === undefined);
  protected readonly status = computed(() => {
    if (this.loaded() === 'failed' || this.store.status() === 'failed') return 'failed';
    return this.loaded() === 'ready' && this.store.status() === 'ready' ? 'ready' : 'loading';
  });
  protected readonly loadFailure = computed(() => this.failure() ?? this.store.failure());

  protected readonly body = computed(() => mapperBody(this.model()));
  protected readonly isJson = computed(() => this.model().format === 'Json');

  protected readonly maxFields = MaxFields;
  protected readonly maxFees = MaxFees;
  protected readonly maxTags = MaxTags;
  protected readonly maxCounterpartFields = MaxCounterpartFields;
  protected readonly balanceTypes: readonly AccountType[] = ['Asset', 'Liability'];
  protected readonly expenseTypes: readonly AccountType[] = ['Expense'];

  protected readonly formats: readonly SegmentOption<MapperFormat>[] = [
    { value: 'Json', label: 'JSON' },
    { value: 'Csv', label: 'CSV' },
  ];
  protected readonly accountModes: readonly SegmentOption<AccountMode>[] = [
    { value: 'lookup', label: $localize`:@@mapper.fromLookup:From a lookup` },
    { value: 'fixed', label: $localize`:@@mapper.oneAccount:One account` },
  ];
  protected readonly assetModes: readonly SegmentOption<AssetMode>[] = [
    { value: 'none', label: $localize`:@@mapper.assetFromAccount:From the account` },
    { value: 'lookup', label: $localize`:@@mapper.fromLookup:From a lookup` },
    { value: 'fixed', label: $localize`:@@mapper.oneAsset:One asset` },
  ];
  protected readonly panes = computed<readonly TabOption<PaneId>[]>(() => [
    { value: 'form', label: $localize`:@@mapper.paneMapper:Mapper` },
    { value: 'preview', label: $localize`:@@mapper.paneCheck:Check` },
  ]);
  protected readonly fieldTypes: readonly { value: FieldType; label: string }[] = [
    { value: 'Text', label: $localize`:@@mapper.typeText:Text` },
    { value: 'Number', label: $localize`:@@mapper.typeNumber:Number` },
    { value: 'DateTime', label: $localize`:@@mapper.typeDate:Date and time` },
  ];
  protected readonly delimiters: readonly { value: Delimiter; label: string }[] = [
    { value: 'Comma', label: $localize`:@@mapper.delimComma:Comma ,` },
    { value: 'Semicolon', label: $localize`:@@mapper.delimSemicolon:Semicolon ;` },
    { value: 'Tab', label: $localize`:@@mapper.delimTab:Tab` },
  ];
  protected readonly notSelected = $localize`:@@mapper.notSelected:Not selected`;
  protected readonly noLookup = $localize`:@@mapper.noLookup:No lookup`;

  protected readonly accountLookups = computed(() =>
    this.store.lookups().filter((l) => l.target === 'Account'),
  );
  protected readonly assetLookups = computed(() =>
    this.store.lookups().filter((l) => l.target === 'Asset'),
  );
  protected readonly numberFields = computed(() => fieldNames(this.model(), 'Number'));
  protected readonly dateFields = computed(() => fieldNames(this.model(), 'DateTime'));
  protected readonly textFields = computed(() => fieldNames(this.model(), 'Text'));
  protected readonly labelFields = computed(() => fieldNames(this.model(), 'Text', 'Number'));
  protected readonly anyFields = computed(() => fieldNames(this.model()));
  /** Fields the counterpart does not use yet. */
  protected readonly freeCounterpartFields = computed(() => {
    const used = this.model().counterpartFields;
    return this.labelFields().filter((n) => !used.includes(n));
  });

  protected readonly accountLookupName = computed(() => {
    const m = this.model();
    return m.accountMode === 'lookup'
      ? (this.store.lookups().find((l) => l.id === m.accountLookup)?.name ?? null)
      : null;
  });

  private names: string[] = [];

  constructor() {
    effect(() => {
      const wallet = this.session.session()?.walletId ?? null;
      const id = this.mapperId();
      untracked(() => {
        this.store.enter(wallet);
        this.accounts.enter(wallet);
        this.assets.enter(wallet);
        this.folders.enter(wallet);
        void this.open(id);
      });
    });
    // Renaming a field carries every binding that names it along.
    effect(() => {
      const next = this.model().fields.map((f) => f.name.trim());
      const change = renamedBetween(this.names, next);
      this.names = next;
      if (change)
        untracked(() => this.model.update((m) => renamedField(m, change.from, change.to)));
    });
  }

  protected reload(): void {
    void this.store.load();
    void this.open(this.mapperId());
  }

  private async open(id: MapperId | undefined): Promise<void> {
    this.sample.set('');
    this.pane.set('form');
    if (!id) {
      this.model.set(blankMapper());
      this.names = this.model().fields.map((f) => f.name.trim());
      this.loaded.set('ready');
      return;
    }
    this.loaded.set('loading');
    this.failure.set(null);
    const r = await this.store.getMapper(id);
    if (id !== this.mapperId()) return;
    if (!r.ok) {
      this.failure.set(r.failure);
      this.loaded.set('failed');
      return;
    }
    this.model.set(mapperModel(r.value));
    this.names = this.model().fields.map((f) => f.name.trim());
    this.pageTitle.set(r.value.name);
    this.loaded.set('ready');
  }

  protected setFormat(format: MapperFormat): void {
    this.model.update((m) => ({ ...m, format }));
  }

  protected setAccountMode(accountMode: AccountMode): void {
    this.model.update((m) => ({ ...m, accountMode }));
  }

  protected setAssetMode(assetMode: AssetMode): void {
    this.model.update((m) => ({ ...m, assetMode }));
  }

  protected addField(): void {
    this.model.update((m) => ({ ...m, fields: [...m.fields, blankField()] }));
  }

  protected removeField(index: number): void {
    this.model.update((m) => {
      const gone = m.fields[index]?.name.trim() ?? '';
      const fields = m.fields.filter((_, i) => i !== index);
      this.names = fields.map((f) => f.name.trim());
      return renamedField({ ...m, fields }, gone, '');
    });
  }

  protected addCounterpartField(name: string): void {
    if (name === '') return;
    this.model.update((m) => ({ ...m, counterpartFields: [...m.counterpartFields, name] }));
  }

  protected removeCounterpartField(index: number): void {
    this.model.update((m) => ({
      ...m,
      counterpartFields: m.counterpartFields.filter((_, i) => i !== index),
    }));
  }

  protected addFee(): void {
    this.model.update((m) => ({ ...m, fees: [...m.fees, { field: '', category: '' }] }));
  }

  protected removeFee(index: number): void {
    this.model.update((m) => ({ ...m, fees: m.fees.filter((_, i) => i !== index) }));
  }

  protected addTag(): void {
    this.model.update((m) => ({ ...m, tags: [...m.tags, { key: '', field: '' }] }));
  }

  protected removeTag(index: number): void {
    this.model.update((m) => ({ ...m, tags: m.tags.filter((_, i) => i !== index) }));
  }

  protected rowLabel(
    what: 'name' | 'source' | 'type' | 'scale' | 'format' | 'remove',
    n: number,
  ): string {
    switch (what) {
      case 'name':
        return $localize`:@@mapper.rowName:Field name, row ${n}:n:`;
      case 'source':
        return $localize`:@@mapper.rowSource:Source, field ${n}:n:`;
      case 'type':
        return $localize`:@@mapper.rowType:Type, field ${n}:n:`;
      case 'scale':
        return $localize`:@@mapper.rowScale:Decimal places, field ${n}:n:`;
      case 'format':
        return $localize`:@@mapper.rowFormat:Date format, field ${n}:n:`;
      case 'remove':
        return $localize`:@@mapper.rowRemove:Remove field ${n}:n:`;
    }
  }

  protected itemLabel(
    what: 'fee' | 'feeCategory' | 'feeRemove' | 'tagKey' | 'tagField' | 'tagRemove',
    n: number,
  ): string {
    switch (what) {
      case 'fee':
        return $localize`:@@mapper.feeField:Fee field ${n}:n:`;
      case 'feeCategory':
        return $localize`:@@mapper.feeCategory:Fee category ${n}:n:`;
      case 'feeRemove':
        return $localize`:@@mapper.feeRemove:Remove fee ${n}:n:`;
      case 'tagKey':
        return $localize`:@@mapper.tagKey:Tag key ${n}:n:`;
      case 'tagField':
        return $localize`:@@mapper.tagField:Tag field ${n}:n:`;
      case 'tagRemove':
        return $localize`:@@mapper.tagRemove:Remove tag ${n}:n:`;
    }
  }

  protected removeFieldLabel(name: string): string {
    return $localize`:@@mapper.removeCounterpartField:Remove ${name}:name:`;
  }

  protected formError(): string | null {
    return this.form().errors()[0]?.message ?? null;
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.form, async () => {
      const id = this.mapperId();
      const body = this.body();
      const r = id ? await this.store.updateMapper(id, body) : await this.store.createMapper(body);
      if (!r.ok) {
        if (r.failure.kind === 'api' && r.failure.body.error === 'MapperFieldInUse') {
          const { field, sources } = r.failure.body.details as MapperFieldInUse;
          return [
            { kind: 'server', message: fieldInUseText(field, this.store.sourceNames(sources)) },
          ];
        }
        return (
          refErrors(r.failure, this.refRules()) ??
          serverErrors<ApiError>(r.failure, {
            fields: this.fieldMap(),
            codes: { MapperNameTaken: this.form.name },
          })
        );
      }
      const name = r.value.name;
      this.toasts.show(
        'ok',
        $localize`:@@mapper.saved:Mapper saved`,
        $localize`:@@account.quoted:“${name}:name:”`,
      );
      void this.router.navigateByUrl('/imports/mappers');
      return undefined;
    });
  }

  /** The pickers that can hold what the server refuses, by the error. */
  private refRules() {
    const f = this.form;
    const m = this.model();
    const spot = (id: string, field: unknown): RefSpot => ({ id, field: field as never });
    const lookups = [
      spot(m.accountLookup, f.accountLookup),
      spot(m.assetLookup, f.assetLookup),
      spot(m.counterpartLookup, f.counterpartLookup),
    ];
    const accounts = [
      spot(m.accountFixed, f.accountFixed),
      ...m.fees.flatMap((fee, i) => (f.fees[i] ? [spot(fee.category, f.fees[i].category)] : [])),
    ];
    return {
      MapperLookupNotFound: { key: 'lookup', text: refText.lookupNotFound, spots: lookups },
      MapperLookupWrongTarget: { key: 'lookup', text: refText.lookupWrongTarget, spots: lookups },
      MapperAccountNotFound: { key: 'account', text: refText.accountNotFound, spots: accounts },
      MapperAccountWrongType: {
        key: 'account',
        text: (d: Readonly<Record<string, string>>) => refText.accountWrongType(d['expected']),
        spots: accounts,
      },
      MapperAssetNotEnabled: {
        key: 'asset',
        text: refText.assetNotEnabled,
        spots: [spot(m.assetFixed, f.assetFixed)],
      },
    } as const;
  }

  /** Request fields the server names, by the form field that holds them. */
  private fieldMap() {
    const f = this.form;
    const m = this.model();
    const map: Record<string, ReturnType<typeof Object>> = {};
    const set = (path: string, field: unknown) => (map[path] = field as never);
    set('name', f.name);
    set('format', f.format);
    set('extract.itemsPath', f.itemsPath);
    set('extract.delimiter', f.delimiter);
    set('extract.header', f.header);
    set('extract.skipRows', f.skipRows);
    set('extract.fields', f.fields);
    m.fields.forEach((_, i) => {
      const row = f.fields[i];
      if (!row) return;
      set(`extract.fields[${i}].name`, row.name);
      set(`extract.fields[${i}].source`, row.source);
      set(`extract.fields[${i}].type`, row.type);
      set(`extract.fields[${i}].transform.scale`, row.scale);
      set(`extract.fields[${i}].transform.format`, row.format);
    });
    set('bindings.account', m.accountMode === 'fixed' ? f.accountFixed : f.accountLookup);
    set('bindings.account.lookup', f.accountLookup);
    set('bindings.account.field', f.accountField);
    set('bindings.account.fixed', f.accountFixed);
    set('bindings.asset', m.assetMode === 'fixed' ? f.assetFixed : f.assetLookup);
    set('bindings.asset.lookup', f.assetLookup);
    set('bindings.asset.field', f.assetField);
    set('bindings.asset.fixed', f.assetFixed);
    set('bindings.amount', f.amount);
    set('bindings.datetime', f.datetime);
    set('bindings.description', f.description);
    set('bindings.counterpart', f.counterpartLookup);
    set('bindings.counterpart.fields', f.counterpartFields);
    set('bindings.fees', f.fees);
    m.fees.forEach((_, i) => {
      const row = f.fees[i];
      if (!row) return;
      set(`bindings.fees[${i}].field`, row.field);
      set(`bindings.fees[${i}].category`, row.category);
    });
    set('bindings.tags', f.tags);
    m.tags.forEach((_, i) => {
      const row = f.tags[i];
      if (!row) return;
      set(`bindings.tags[${i}].key`, row.key);
      set(`bindings.tags[${i}].field`, row.field);
    });
    return map as never;
  }

  protected async remove(): Promise<void> {
    const id = this.mapperId();
    if (!id) return;
    const data: DeleteImportData = { kind: 'mapper', name: this.model().name };
    const yes = await firstValueFrom(
      this.dialogs.open<boolean, DeleteImportData>(DeleteImportDialog, data).closed,
      { defaultValue: false },
    );
    if (yes !== true) return;
    this.inUse.set(null);
    const r = await this.store.deleteMapper(id);
    if (!r.ok) {
      if (r.failure.kind === 'api' && r.failure.body.error === 'MapperInUse') {
        const names = this.store.sourceNames((r.failure.body.details as MapperInUse).sources);
        this.inUse.set(inUseText(names));
        return;
      }
      this.toasts.show(
        'err',
        $localize`:@@mapper.deleteFailed:Could not delete`,
        errorText(r.failure).message,
      );
      return;
    }
    const name = this.model().name;
    this.toasts.show(
      'ok',
      $localize`:@@mapper.deleted:Mapper deleted`,
      $localize`:@@account.quoted:“${name}:name:”`,
    );
    void this.router.navigateByUrl('/imports/mappers');
  }
}

/** «Мапер використовують джерела «A» і «B». Спершу змініть їх.» */
const inUseText = (names: readonly string[]): string => {
  const joined = quotedList(names);
  return $localize`:@@mapper.inUse:Used by the sources ${joined}:sources:. Change or delete them first.`;
};

const fieldInUseText = (field: string, names: readonly string[]): string => {
  const joined = quotedList(names);
  return $localize`:@@mapper.fieldInUse:The field ${field}:field: is the dedup key of the sources ${joined}:sources:. Change their key first.`;
};
