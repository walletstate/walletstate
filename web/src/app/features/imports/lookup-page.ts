import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormField, submit } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import type { ApiError, LookupId, LookupInUse, LookupTarget } from '../../api/generated';
import { SessionStore } from '../../core/auth/session';
import { EntryLookups } from '../../core/entries/entry-lookups';
import { errorText } from '../../core/errors/error-text';
import { serverErrors } from '../../core/errors/server-errors';
import { FoldersStore } from '../../core/folders/folders-store';
import type { ApiFailure } from '../../core/http/api-failure';
import { PageTitle } from '../../core/page/page-title';
import { WalletAssetsStore } from '../../core/wallet-assets/wallet-assets-store';
import { Button, IconButton } from '../../ui/button/button';
import { Dialogs } from '../../ui/dialog/dialog';
import { Field, Input, Select } from '../../ui/field/field';
import { Icon } from '../../ui/icon/icon';
import { Segmented, type SegmentOption } from '../../ui/segmented/segmented';
import { ErrorState, SkeletonRows } from '../../ui/states/states';
import { Toasts } from '../../ui/toast/toast';
import { DeleteImportDialog, type DeleteImportData } from './delete-import-dialog';
import { ImportsStore } from './imports-store';
import {
  MaxEntries,
  blankEntry,
  blankLookup,
  lookupBody,
  lookupForm,
  lookupModel,
  lookupUpdateBody,
  moved,
} from './lookup-form';
import { quotedList } from './quoted-list';
import { type RefSpot, refErrors, refText } from './ref-errors';
import { TargetSelect } from './target-select';

export const toLookupId = (value: string | undefined): LookupId | undefined =>
  value as LookupId | undefined;

/** One lookup: its name, its records in the order they are tried, and the default. New (no id) or existing. */
@Component({
  selector: 'ws-lookup-page',
  imports: [
    Button,
    ErrorState,
    Field,
    FormField,
    Icon,
    IconButton,
    Input,
    RouterLink,
    Segmented,
    Select,
    SkeletonRows,
    TargetSelect,
  ],
  templateUrl: './lookup-page.html',
  styles: `
    .lk-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 14px;
      table-layout: fixed;
      /* Ukrainian text is drawn in the system font, wider on some systems: the selects give it their spare room */
      --select-pad-end: 28px;
    }
    .col-kind {
      width: 8rem;
    }
    .col-value {
      width: 9.5rem;
    }
    .col-acts {
      width: 7.75rem;
    }
    .lk-table th {
      font-size: 12px;
      font-weight: 400;
      color: var(--text-3);
      text-align: left;
      padding: 8px var(--sp-2);
      border-bottom: 1px solid var(--border);
      white-space: nowrap;
    }
    .lk-table td {
      padding: 8px var(--sp-2);
      border-bottom: 1px solid var(--border);
      vertical-align: top;
    }
    .lk-table tr:last-child td {
      border-bottom: 0;
    }
    .lk-range {
      display: flex;
      gap: var(--sp-1);
      align-items: center;
    }
    .lk-range input {
      min-width: 0;
    }
    .lk-acts {
      display: flex;
      gap: 2px;
      justify-content: flex-end;
    }
    /* ws-icon's host is display: contents, so the turn goes on this wrapper */
    .icon-up {
      display: inline-flex;
      transform: rotate(180deg);
    }
    .lk-table-wrap {
      padding: 0 var(--sp-4) var(--sp-2);
      overflow-x: auto;
    }
    @media (max-width: 767px) {
      .lk-table,
      .lk-table tbody {
        display: block;
      }
      .lk-table colgroup,
      .lk-table thead {
        display: none;
      }
      .lk-table tr {
        display: grid;
        grid-template-columns: 9.5rem minmax(0, 1fr);
        gap: var(--sp-2);
        padding: var(--sp-3) 0;
        border-bottom: 1px solid var(--border);
      }
      .lk-table td {
        border: 0;
        padding: 0;
      }
      .lk-table td.lk-target,
      .lk-table td.lk-acts-cell {
        grid-column: 1 / -1;
      }
    }
  `,
})
export class LookupPage {
  readonly lookupId = input<LookupId | undefined, string | undefined>(undefined, {
    transform: toLookupId,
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

  protected readonly model = signal(blankLookup());
  protected readonly form = lookupForm(this.model);
  protected readonly status = signal<'loading' | 'ready' | 'failed'>('loading');
  protected readonly failure = signal<ApiFailure | null>(null);
  protected readonly inUse = signal<string | null>(null);
  protected readonly maxEntries = MaxEntries;

  protected readonly isNew = computed(() => this.lookupId() === undefined);
  protected readonly kinds: readonly SegmentOption<LookupTarget>[] = [
    { value: 'Account', label: $localize`:@@lookup.targetAccount:Accounts` },
    { value: 'Asset', label: $localize`:@@lookup.targetAsset:Assets` },
  ];
  protected readonly notSelected = $localize`:@@lookup.defaultNone:Not selected`;
  protected readonly isAccount = computed(() => this.model().target === 'Account');

  constructor() {
    effect(() => {
      const wallet = this.session.session()?.walletId ?? null;
      const id = this.lookupId();
      untracked(() => {
        this.store.enter(wallet);
        this.accounts.enter(wallet);
        this.assets.enter(wallet);
        this.folders.enter(wallet);
        void this.open(id);
      });
    });
  }

  protected reload(): void {
    void this.open(this.lookupId());
  }

  private async open(id: LookupId | undefined): Promise<void> {
    this.inUse.set(null);
    if (!id) {
      this.model.set(blankLookup());
      this.status.set('ready');
      return;
    }
    this.status.set('loading');
    const r = await this.store.getLookup(id);
    if (id !== this.lookupId()) return;
    if (!r.ok) {
      this.failure.set(r.failure);
      this.status.set('failed');
      return;
    }
    this.model.set(lookupModel(r.value));
    this.pageTitle.set(r.value.name);
    this.status.set('ready');
  }

  protected addEntry(): void {
    this.model.update((m) => ({ ...m, entries: [...m.entries, blankEntry()] }));
  }

  protected removeEntry(index: number): void {
    this.model.update((m) => ({ ...m, entries: m.entries.filter((_, i) => i !== index) }));
  }

  protected move(index: number, step: -1 | 1): void {
    this.model.update((m) => ({ ...m, entries: moved(m.entries, index, step) }));
  }

  protected setTarget(target: LookupTarget): void {
    if (!this.isNew()) return;
    this.model.set({ ...blankLookup(target), name: this.model().name });
  }

  protected rowLabel(what: 'kind' | 'value' | 'from' | 'to' | 'target', n: number): string {
    switch (what) {
      case 'kind':
        return $localize`:@@lookup.rowKind:How to compare, record ${n}:n:`;
      case 'value':
        return $localize`:@@lookup.rowValue:Value, record ${n}:n:`;
      case 'from':
        return $localize`:@@lookup.rowFrom:From, record ${n}:n:`;
      case 'to':
        return $localize`:@@lookup.rowTo:To, record ${n}:n:`;
      case 'target':
        return this.isAccount()
          ? $localize`:@@lookup.rowAccount:Account or category, record ${n}:n:`
          : $localize`:@@lookup.rowAsset:Asset, record ${n}:n:`;
    }
  }

  protected moveLabel(step: -1 | 1, n: number): string {
    return step < 0
      ? $localize`:@@lookup.rowUp:Move record ${n}:n: up`
      : $localize`:@@lookup.rowDown:Move record ${n}:n: down`;
  }

  protected removeLabel(n: number): string {
    return $localize`:@@lookup.rowRemove:Remove record ${n}:n:`;
  }

  protected formError(): string | null {
    return this.form().errors()[0]?.message ?? null;
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.form, async () => {
      const m = this.model();
      const id = this.lookupId();
      const r = id
        ? await this.store.updateLookup(id, lookupUpdateBody(m))
        : await this.store.createLookup(lookupBody(m));
      if (!r.ok)
        return (
          refErrors(r.failure, this.refRules()) ??
          serverErrors<ApiError>(r.failure, {
            fields: this.fieldMap(),
            codes: this.codeMap(),
          })
        );
      const name = r.value.name;
      this.toasts.show(
        'ok',
        $localize`:@@lookup.saved:Lookup saved`,
        $localize`:@@account.quoted:“${name}:name:”`,
      );
      void this.router.navigateByUrl('/imports/lookups');
      return undefined;
    });
  }

  /** Request fields the server names, by the form field that holds them. */
  private fieldMap() {
    const entries = this.model().entries;
    return {
      name: this.form.name,
      default: this.form.default,
      entries: this.form.entries,
      ...Object.fromEntries(
        entries.flatMap((e, i) => {
          const row = this.form.entries[i];
          return row
            ? [
                [`entries[${i}].match`, e.kind === 'Range' ? row.from : row.text],
                [`entries[${i}].target`, row.target],
              ]
            : [];
        }),
      ),
    };
  }

  /** The pickers that can hold what the server refuses: the record targets and the default. */
  private refRules() {
    const m = this.model();
    const spots: RefSpot[] = [
      ...m.entries.flatMap((e, i) => {
        const row = this.form.entries[i];
        return row ? [{ id: e.target, field: row.target as never }] : [];
      }),
      { id: m.default, field: this.form.default as never },
    ];
    return {
      LookupAccountNotFound: { key: 'account', text: refText.accountNotFound, spots },
      LookupAssetNotEnabled: { key: 'asset', text: refText.assetNotEnabled, spots },
    } as const;
  }

  private codeMap() {
    return { LookupNameTaken: this.form.name };
  }

  protected async remove(): Promise<void> {
    const id = this.lookupId();
    if (!id) return;
    const data: DeleteImportData = { kind: 'lookup', name: this.model().name };
    const yes = await firstValueFrom(
      this.dialogs.open<boolean, DeleteImportData>(DeleteImportDialog, data).closed,
      { defaultValue: false },
    );
    if (yes !== true) return;
    this.inUse.set(null);
    const r = await this.store.deleteLookup(id);
    if (r.ok) {
      const name = this.model().name;
      this.toasts.show(
        'ok',
        $localize`:@@lookup.deleted:Lookup deleted`,
        $localize`:@@account.quoted:“${name}:name:”`,
      );
      void this.router.navigateByUrl('/imports/lookups');
      return;
    }
    if (r.failure.kind === 'api' && r.failure.body.error === 'LookupInUse') {
      const used = (r.failure.body.details as LookupInUse).mappers;
      const names = used.map((m) => this.store.mappers().find((x) => x.id === m)?.name ?? m);
      this.inUse.set(inUseText(names));
      return;
    }
    this.toasts.show(
      'err',
      $localize`:@@lookup.deleteFailed:Could not delete`,
      errorText(r.failure).message,
    );
  }
}

/** «Довідник використовують мапери «A» і «B». Спершу приберіть його з них.» */
function inUseText(names: readonly string[]): string {
  const joined = quotedList(names);
  return $localize`:@@lookup.inUse:Used by the mappers ${joined}:mappers:. Remove the lookup from them first.`;
}
