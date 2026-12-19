import { Clipboard } from '@angular/cdk/clipboard';
import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormField, submit } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import type { ApiError, SourceId } from '../../api/generated';
import { SessionStore } from '../../core/auth/session';
import { EntryLookups } from '../../core/entries/entry-lookups';
import { errorText } from '../../core/errors/error-text';
import { serverErrors } from '../../core/errors/server-errors';
import { PageTitle } from '../../core/page/page-title';
import { WalletAssetsStore } from '../../core/wallet-assets/wallet-assets-store';
import { Button } from '../../ui/button/button';
import { Checkbox } from '../../ui/checkbox/checkbox';
import { Dialogs } from '../../ui/dialog/dialog';
import { Field, Input, Select } from '../../ui/field/field';
import { Icon } from '../../ui/icon/icon';
import { type SegmentOption, Segmented } from '../../ui/segmented/segmented';
import { ErrorState, SkeletonRows } from '../../ui/states/states';
import { Switch } from '../../ui/switch/switch';
import { type TabOption, Tabs } from '../../ui/tabs/tabs';
import { Toasts } from '../../ui/toast/toast';
import { ConfirmDialog, type ConfirmData } from '../../ui/dialog/confirm-dialog';
import { FieldSelect } from './field-select';
import { ImportsStore } from './imports-store';
import {
  type CommitModeId,
  MaxKeyFields,
  MinKeyFields,
  blankSource,
  allFields,
  keyFields,
  newSourceBody,
  sourceBody,
  sourceForm,
  sourceModel,
} from './source-form';
import { SourceDeliveries } from './source-deliveries';
import { SourceFeed } from './source-feed';
import { SourceItems } from './source-items';
import { type DedupKind, dedupLabels } from './source-text';

export const toSourceId = (value: string | undefined): SourceId | undefined =>
  value as SourceId | undefined;

type PaneId = 'items' | 'deliveries';

/** One source: its settings, and for a saved one the webhook address, its items and its deliveries. New (no id) or existing. */
@Component({
  selector: 'ws-source-page',
  imports: [
    Button,
    Checkbox,
    ErrorState,
    Field,
    FieldSelect,
    FormField,
    Icon,
    Input,
    NgTemplateOutlet,
    RouterLink,
    Segmented,
    Select,
    SkeletonRows,
    SourceDeliveries,
    SourceItems,
    Switch,
    Tabs,
  ],
  providers: [SourceFeed],
  templateUrl: './source-page.html',
  styles: `
    .sp-sub {
      font-size: 12.5px;
      color: var(--text-2);
    }
    .sp-url {
      display: flex;
      gap: var(--sp-2);
      align-items: center;
      flex-wrap: wrap;
    }
    .sp-url .input {
      flex: 1 1 100%;
      font-family: var(--font-mono);
      font-size: 12px;
    }
    .sp-head {
      display: flex;
      align-items: center;
      gap: var(--sp-2);
    }
    .sp-head h2 {
      margin: 0;
      font-size: 15px;
    }
    .sp-keys {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sp-2) var(--sp-4);
    }
    .sp-state {
      display: flex;
      gap: var(--sp-2);
      align-items: center;
    }
    .sp-state span {
      font-size: 13px;
      color: var(--text-2);
    }
    .sp-blocked {
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
    }
    .sp-blocked .form-error {
      display: flex;
      gap: var(--sp-2);
    }
    .sp-bottom {
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
    }
    .sp-summary,
    .sp-tabs {
      display: none;
    }
    @media (min-width: 1100px) {
      .page-detail {
        grid-template-columns: minmax(0, 2fr) minmax(300px, 1fr);
      }
    }
    @media (max-width: 767px) {
      .sp-summary {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: var(--sp-3);
      }
      .sp-tabs {
        display: block;
      }
      .sp-off {
        display: none;
      }
      .sp-summary-hidden {
        display: none;
      }
    }
  `,
})
export class SourcePage {
  readonly sourceId = input<SourceId | undefined, string | undefined>(undefined, {
    transform: toSourceId,
  });

  protected readonly store = inject(ImportsStore);
  protected readonly feed = inject(SourceFeed);
  private readonly accounts = inject(EntryLookups);
  private readonly assets = inject(WalletAssetsStore);
  private readonly session = inject(SessionStore);
  private readonly pageTitle = inject(PageTitle);
  private readonly router = inject(Router);
  private readonly dialogs = inject(Dialogs);
  private readonly toasts = inject(Toasts);
  private readonly clipboard = inject(Clipboard);

  protected readonly model = signal(blankSource());
  protected readonly form = sourceForm(this.model);
  protected readonly status = signal<'loading' | 'ready' | 'failed'>('loading');
  protected readonly failure = this.feed.sourceFailure;
  /** True once the server refused to delete the source because entries were written from it. */
  protected readonly blocked = signal(false);
  /** The settings of a saved source open for editing; on a phone they show as a summary until then. */
  protected readonly editing = signal(false);
  protected readonly pane = signal<PaneId>('items');

  protected readonly isNew = computed(() => this.sourceId() === undefined);
  protected readonly source = this.feed.source;

  protected readonly mapper = computed(() =>
    this.store.mappers().find((m) => m.id === this.model().mapper),
  );
  protected readonly fields = computed(() => keyFields(this.mapper()));
  protected readonly everyField = computed(() => allFields(this.mapper()));

  protected readonly kinds: readonly SegmentOption<DedupKind>[] = (
    ['Field', 'Fields', 'RowHash', 'PayloadHash'] as const
  ).map((value) => ({ value, label: dedupLabels[value]() }));
  protected readonly modes: readonly SegmentOption<CommitModeId>[] = [
    { value: 'Auto', label: $localize`:@@source.modeAuto:Automatic` },
    { value: 'Review', label: $localize`:@@source.modeReview:Review` },
  ];
  protected readonly panes = computed<readonly TabOption<PaneId>[]>(() => [
    {
      value: 'items',
      label: $localize`:@@source.items:Items`,
      badge: this.source()?.pending ?? 0,
    },
    { value: 'deliveries', label: $localize`:@@source.deliveries:Deliveries` },
  ]);
  protected readonly notSelected = $localize`:@@source.fieldNone:Not selected`;
  protected readonly chooseMapper = $localize`:@@source.chooseMapper:Choose a mapper`;

  /** The address the bank posts to: this app's own origin and the secret. */
  protected readonly url = computed(() => {
    const secret = this.source()?.webhook?.secret;
    return secret ? `${window.location.origin}/api/imports/hooks/${secret}` : null;
  });

  /** The mapper and the key in a line, for the summary a phone shows instead of the settings. */
  protected readonly summary = computed(() => {
    const s = this.source();
    if (!s) return '';
    const mapper = this.store.mappers().find((m) => m.id === s.mapper)?.name ?? '';
    const key =
      s.dedup.kind === 'Field'
        ? s.dedup.field
        : s.dedup.kind === 'Fields'
          ? s.dedup.fields.join(', ')
          : dedupLabels[s.dedup.kind]().toLowerCase();
    return $localize`:@@source.summary:mapper “${mapper}:mapper:” · key ${key}:key:`;
  });

  protected summaryHead(): string {
    const mode = this.modes.find((o) => o.value === this.source()?.commitMode)?.label ?? '';
    return $localize`:@@source.summaryHead:Webhook · ${mode}:mode:`;
  }

  constructor() {
    effect(() => {
      const wallet = this.session.session()?.walletId ?? null;
      const id = this.sourceId();
      untracked(() => {
        this.store.enter(wallet);
        this.accounts.enter(wallet);
        this.assets.enter(wallet);
        void this.open(id);
      });
    });
    // A new source starts on the first mapper, once the mappers are here.
    effect(() => {
      const mappers = this.store.mappers();
      if (this.isNew() && this.model().mapper === '' && mappers[0]) {
        untracked(() => this.model.update((m) => ({ ...m, mapper: mappers[0]?.id ?? '' })));
      }
    });
    // A key field the chosen mapper does not have is dropped.
    effect(() => {
      const fields = this.fields();
      const every = this.everyField();
      if (this.store.status() !== 'ready' || !this.mapper()) return;
      untracked(() =>
        this.model.update((m) => ({
          ...m,
          dedupField: fields.includes(m.dedupField) ? m.dedupField : '',
          dedupFields: m.dedupFields.filter((f) => every.includes(f)),
        })),
      );
    });
  }

  protected reload(): void {
    void this.open(this.sourceId());
  }

  private async open(id: SourceId | undefined): Promise<void> {
    this.blocked.set(false);
    this.editing.set(false);
    this.pane.set('items');
    if (!id) {
      this.feed.close();
      this.model.set(blankSource(this.store.mappers()[0]?.id ?? ''));
      this.status.set('ready');
      return;
    }
    this.status.set('loading');
    await this.feed.open(id);
    if (id !== this.sourceId()) return;
    const source = this.feed.source();
    if (!source) {
      this.status.set('failed');
      return;
    }
    this.model.set(sourceModel(source));
    this.pageTitle.set(source.name);
    this.status.set('ready');
  }

  protected setKind(kind: DedupKind): void {
    this.model.update((m) => ({ ...m, dedupKind: kind }));
  }

  protected setMode(mode: CommitModeId): void {
    this.model.update((m) => ({ ...m, commitMode: mode }));
  }

  protected inKey(field: string): boolean {
    return this.model().dedupFields.includes(field);
  }

  protected toggleKeyField(field: string): void {
    this.model.update((m) => ({
      ...m,
      dedupFields: m.dedupFields.includes(field)
        ? m.dedupFields.filter((f) => f !== field)
        : [...m.dedupFields, field],
    }));
  }

  protected kindHint(): string {
    switch (this.model().dedupKind) {
      case 'Field':
        return $localize`:@@source.hintField:The key is the value of one field of the row, such as the bank's operation id.`;
      case 'Fields':
        return $localize`:@@source.hintFields:The key is made of the values of several fields. Pick the ones that together tell a row apart.`;
      case 'RowHash':
        return $localize`:@@source.hintRowHash:The key is a hash of all the fields of the row. It suits a bank that gives no id; changing the fields of the mapper changes the key.`;
      case 'PayloadHash':
        return $localize`:@@source.hintPayloadHash:The key is a hash of the whole delivery with the row number. The same delivery sent twice is not written twice.`;
    }
  }

  protected keysHint(): string {
    const min = MinKeyFields;
    const max = MaxKeyFields;
    return $localize`:@@source.keyFieldsHint:From ${min}:min: to ${max}:max: fields of the mapper, in the order you pick them.`;
  }

  protected modeHint(): string {
    return this.model().commitMode === 'Auto'
      ? $localize`:@@source.hintAuto:Entries appear as soon as the bank sends the data.`
      : $localize`:@@source.hintReview:Items wait until you write or reject them.`;
  }

  protected formError(): string | null {
    return this.form().errors()[0]?.message ?? null;
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.form, async () => {
      const m = this.model();
      const id = this.sourceId();
      const r = id
        ? await this.store.updateSource(id, sourceBody(m))
        : await this.store.createSource(newSourceBody(m));
      if (!r.ok)
        return serverErrors<ApiError>(r.failure, {
          fields: {
            name: this.form.name,
            mapper: this.form.mapper,
            'dedup.field': this.form.dedupField,
            'dedup.fields': this.form.dedupFields,
            'dedup.fields[]': this.form.dedupFields,
            commitMode: this.form.commitMode,
          },
          codes: {
            SourceNameTaken: this.form.name,
            SourceMapperNotFound: this.form.mapper,
            SourceDedupFieldInvalid:
              m.dedupKind === 'Fields' ? this.form.dedupFields : this.form.dedupField,
          },
        });
      const name = r.value.name;
      this.toasts.show(
        'ok',
        $localize`:@@source.saved:Source saved`,
        $localize`:@@account.quoted:“${name}:name:”`,
      );
      this.blocked.set(false);
      if (id) {
        this.feed.source.set(r.value);
        this.editing.set(false);
        this.pageTitle.set(r.value.name);
      } else {
        void this.router.navigateByUrl(`/imports/sources/${r.value.id}`);
      }
      return undefined;
    });
  }

  private ask(data: ConfirmData): Promise<boolean> {
    return firstValueFrom(this.dialogs.open<boolean, ConfirmData>(ConfirmDialog, data).closed, {
      defaultValue: false,
    }).then((yes) => yes === true);
  }

  protected async remove(): Promise<void> {
    const id = this.sourceId();
    if (!id) return;
    const name = this.model().name;
    const yes = await this.ask({
      heading: $localize`:@@source.deleteHeading:Delete the source?`,
      text: $localize`:@@source.deleteText:The source “${name}:name:”, its deliveries and its items will be deleted. Entries already written stay.`,
      confirm: $localize`:@@import.delete:Delete`,
      danger: true,
    });
    if (!yes) return;
    this.blocked.set(false);
    const r = await this.store.deleteSource(id);
    if (r.ok) {
      this.toasts.show(
        'ok',
        $localize`:@@source.deleted:Source deleted`,
        $localize`:@@account.quoted:“${name}:name:”`,
      );
      void this.router.navigateByUrl('/imports');
      return;
    }
    if (r.failure.kind === 'api' && r.failure.body.error === 'SourceHasEntries') {
      this.blocked.set(true);
      return;
    }
    this.toasts.show(
      'err',
      $localize`:@@source.deleteFailed:Could not delete`,
      errorText(r.failure).message,
    );
  }

  /** Turns the source off: the way out when it cannot be deleted. */
  protected async deactivate(): Promise<void> {
    const id = this.sourceId();
    const source = this.source();
    if (!id || !source) return;
    const body = { ...sourceBody(sourceModel(source)), isActive: false };
    const r = await this.store.updateSource(id, body);
    if (!r.ok) {
      this.toasts.show(
        'err',
        $localize`:@@source.deactivateFailed:Could not turn the source off`,
        errorText(r.failure).message,
      );
      return;
    }
    this.feed.source.set(r.value);
    this.model.update((m) => ({ ...m, isActive: false }));
    this.blocked.set(false);
    this.toasts.show('ok', $localize`:@@source.deactivated:Source turned off`);
  }

  protected copyUrl(): void {
    const url = this.url();
    if (!url) return;
    this.clipboard.copy(url);
    this.toasts.show(
      'ok',
      $localize`:@@source.urlCopied:Address copied`,
      $localize`:@@source.urlCopiedText:Paste it in the webhook settings of the bank`,
    );
  }

  protected async rotate(): Promise<void> {
    const id = this.sourceId();
    if (!id) return;
    const yes = await this.ask({
      heading: $localize`:@@source.rotateHeading:New secret?`,
      text: $localize`:@@source.rotateText:The old address stops receiving data at once. Give the new address to the bank, or deliveries will be lost.`,
      confirm: $localize`:@@source.rotateConfirm:Generate`,
    });
    if (!yes) return;
    const r = await this.store.rotateSecret(id);
    if (!r.ok) {
      this.toasts.show(
        'err',
        $localize`:@@source.rotateFailed:Could not change the secret`,
        errorText(r.failure).message,
      );
      return;
    }
    this.feed.source.set(r.value);
    this.toasts.show(
      'info',
      $localize`:@@source.rotated:Secret changed`,
      $localize`:@@source.rotatedText:Update the address at the bank`,
    );
  }
}
