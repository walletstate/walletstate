import { Component, computed, inject, signal } from '@angular/core';
import { type FieldTree, FormField, submit } from '@angular/forms/signals';

import type {
  ApiError,
  AssetView,
  DistributionPaymentAssetInvalid,
  Distributions,
  DistributionsAmountsInvalid,
  SetDistributionsError,
} from '../../api/generated';
import { Button, IconButton } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef, Dialogs } from '../../ui/dialog/dialog';
import { Field, Input, Select } from '../../ui/field/field';
import { Icon } from '../../ui/icon/icon';
import { ErrorState, SkeletonRows } from '../../ui/states/states';
import { Toasts } from '../../ui/toast/toast';
import { serverErrors } from '../errors/server-errors';
import { scaleFor } from '../format/amount';
import type { ApiFailure } from '../http/api-failure';
import {
  type DistributionsModel,
  MaxPayments,
  blankDistributions,
  distributionsBody,
  distributionsForm,
  modelOfDistributions,
  nextPayment,
} from './distribution-form';
import { DistributionsStore, type DistributionsScope } from './distributions-store';
import { frequencies } from './frequency';
import { RemoveDistributionsDialog } from './remove-distributions-dialog';

export interface DistributionsDialogData {
  readonly asset: AssetView;
  readonly scope: DistributionsScope;
  /** The stored distributions; null when the asset has none yet. */
  readonly distributions: Distributions | null;
}

/** The dialog closes with the saved distributions, or with `null` when they were removed. */
export type DistributionsDialogResult = Distributions | null;

/** Failures that mean the page is out of date: the dialog closes and the page reloads. */
const leaving: readonly string[] = ['AssetNotFound', 'DistributionsNotFound'];

type RowField = 'recordDate' | 'payDate' | 'amount' | 'asset';

/** «Виплати»: the frequency and the announced payments of a fund or stock asset; saves as a whole. */
@Component({
  selector: 'ws-distributions-dialog',
  imports: [
    Button,
    DialogLayout,
    ErrorState,
    Field,
    FormField,
    Icon,
    IconButton,
    Input,
    Select,
    SkeletonRows,
  ],
  templateUrl: './distributions-dialog.html',
})
export class DistributionsDialog {
  protected readonly ref = inject<DialogRef<DistributionsDialogResult>>(DialogRef);
  protected readonly data = inject<DistributionsDialogData>(DIALOG_DATA);
  private readonly store = inject(DistributionsStore);
  private readonly toasts = inject(Toasts);
  private readonly dialogs = inject(Dialogs);

  protected readonly editing = this.data.distributions !== null;
  protected readonly maxPayments = MaxPayments;
  protected readonly frequencies = frequencies;
  protected readonly heading = $localize`:@@distribution.heading:Payments`;
  protected readonly subheading =
    this.data.scope === 'admin'
      ? $localize`:@@distribution.subheadingGlobal:${this.data.asset.name}:name: · global asset`
      : $localize`:@@distribution.subheadingOwn:${this.data.asset.name}:name: · own asset`;
  protected readonly loadHeading = $localize`:@@distribution.assetsFailed:Could not load the assets`;

  protected readonly model = signal<DistributionsModel>(
    this.data.distributions ? modelOfDistributions(this.data.distributions) : blankDistributions(),
  );
  protected readonly choices = signal<readonly AssetView[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadFailure = signal<ApiFailure<ApiError> | null>(null);
  protected readonly ready = computed(() => !this.loading() && this.loadFailure() === null);
  protected readonly form = distributionsForm(this.model, (id) => {
    const asset = this.choices().find((a) => a.id === id);
    return asset ? scaleFor(asset) : 2;
  });

  constructor() {
    void this.loadChoices();
  }

  protected async loadChoices(): Promise<void> {
    this.loading.set(true);
    this.loadFailure.set(null);
    const r = await this.store.paymentAssets(this.data.scope);
    if (!r.ok) {
      this.loadFailure.set(r.failure);
      this.loading.set(false);
      return;
    }
    const kept = new Set((this.data.distributions?.payments ?? []).map((p) => p.asset));
    const list = r.value.filter((a) => a.isActive || kept.has(a.id));
    for (const id of kept) {
      if (list.some((a) => a.id === id)) continue;
      const one = await this.store.asset(id);
      if (one.ok) list.push(one.value);
    }
    this.choices.set(list);
    this.loading.set(false);
  }

  protected choiceLabel(a: AssetView): string {
    return `${a.ticker} · ${a.name}`;
  }

  private fallbackAsset(): string {
    return (this.choices().find((a) => a.type === 'Fiat') ?? this.choices()[0])?.id ?? '';
  }

  protected addPayment(): void {
    this.model.update((m) =>
      m.payments.length >= MaxPayments
        ? m
        : {
            ...m,
            payments: [nextPayment(m.payments, m.frequency, this.fallbackAsset()), ...m.payments],
          },
    );
  }

  protected removePayment(index: number): void {
    this.model.update((m) => ({ ...m, payments: m.payments.filter((_, i) => i !== index) }));
  }

  protected rowLabel(kind: RowField | 'remove', n: number): string {
    switch (kind) {
      case 'recordDate':
        return $localize`:@@distribution.recordDateN:Payment ${n}:n: record date`;
      case 'payDate':
        return $localize`:@@distribution.payDateN:Payment ${n}:n: payment date`;
      case 'amount':
        return $localize`:@@distribution.amountN:Payment ${n}:n: per unit`;
      case 'asset':
        return $localize`:@@distribution.assetN:Payment ${n}:n: currency`;
      case 'remove':
        return $localize`:@@distribution.removeN:Remove payment ${n}:n:`;
    }
  }

  protected formError(): string | null {
    return this.form().errors()[0]?.message ?? null;
  }

  /** Where a server field name (`frequency`, `payments[2].amount`) lands in the form. */
  private target(field: string): FieldTree<unknown> | undefined {
    const row = /^payments\[(\d+)\]\.(recordDate|payDate|amount|asset)$/.exec(field);
    if (row) return this.form.payments[Number(row[1])]?.[row[2] as RowField];
    const named: Record<string, FieldTree<unknown>> = {
      frequency: this.form.frequency,
      payments: this.form.payments,
    };
    return named[field];
  }

  private failed(failure: ApiFailure<SetDistributionsError>) {
    const names = [
      'frequency',
      'payments',
      ...this.model().payments.flatMap((_, i) =>
        (['recordDate', 'payDate', 'amount', 'asset'] as const).map((f) => `payments[${i}].${f}`),
      ),
    ];
    const fields: Record<string, FieldTree<unknown>> = {};
    for (const name of names) {
      const target = this.target(name);
      if (target) fields[name] = target;
    }
    const body = failure.kind === 'api' ? failure.body : undefined;
    const placed =
      body?.error === 'DistributionsAmountsInvalid'
        ? this.target((body.details as DistributionsAmountsInvalid).field)
        : body?.error === 'DistributionPaymentAssetInvalid'
          ? this.target((body.details as DistributionPaymentAssetInvalid).field)
          : undefined;
    return serverErrors(failure, {
      codes: placed
        ? {
            DistributionsAmountsInvalid: placed,
            DistributionPaymentAssetInvalid: placed,
          }
        : {},
      fields,
    });
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.ready()) return;
    await submit(this.form, async () => {
      const { asset, scope } = this.data;
      const r = await this.store.set(asset.id, scope, distributionsBody(this.model()));
      if (!r.ok) {
        const code = r.failure.kind === 'api' ? r.failure.body.error : '';
        if (leaving.includes(code)) {
          this.ref.close();
          this.toasts.show(
            'err',
            $localize`:@@distribution.saveFailed:Could not save the payments`,
          );
          return undefined;
        }
        return this.failed(r.failure);
      }
      this.ref.close(r.value);
      this.toasts.show('ok', $localize`:@@distribution.saved:Payments saved`);
      return undefined;
    });
  }

  protected confirmRemove(): void {
    this.dialogs.open<boolean>(RemoveDistributionsDialog).closed.subscribe((yes) => {
      if (yes) void this.remove();
    });
  }

  private async remove(): Promise<void> {
    const { asset, scope } = this.data;
    const r = await this.store.remove(asset.id, scope);
    if (!r.ok) {
      const code = r.failure.kind === 'api' ? r.failure.body.error : '';
      if (leaving.includes(code)) this.ref.close();
      this.toasts.show(
        'err',
        $localize`:@@distribution.removeFailed:Could not remove the payments`,
      );
      return;
    }
    this.ref.close(null);
    this.toasts.show('ok', $localize`:@@distribution.removed:Payments removed`);
  }
}
