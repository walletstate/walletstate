import { Component, computed, inject, signal } from '@angular/core';
import { type FieldTree, FormField, submit } from '@angular/forms/signals';

import type {
  ApiError,
  AssetView,
  BondTerms,
  BondTermsAmountsInvalid,
  SetBondTermsError,
} from '../../api/generated';
import { Button, IconButton } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef, Dialogs } from '../../ui/dialog/dialog';
import { Field, Input, Select } from '../../ui/field/field';
import { Icon } from '../../ui/icon/icon';
import { Segmented, type SegmentOption } from '../../ui/segmented/segmented';
import { ErrorState, SkeletonRows } from '../../ui/states/states';
import { Toasts } from '../../ui/toast/toast';
import { serverErrors } from '../errors/server-errors';
import { scaleFor } from '../format/amount';
import type { ApiFailure } from '../http/api-failure';
import {
  type BondTermsModel,
  MaxCoupons,
  type PaymentsPerYear,
  blankBondTerms,
  bondBody,
  bondForm,
  generateError,
  generatedRows,
  modelOfBond,
  paymentsPerYear,
} from './bond-form';
import { BondTermsStore, type TermsScope } from './bond-terms-store';
import { RemoveBondTermsDialog } from './remove-bond-terms-dialog';

export interface BondTermsDialogData {
  readonly asset: AssetView;
  readonly scope: TermsScope;
  /** The stored terms; null when the bond has none yet. */
  readonly terms: BondTerms | null;
}

/** The dialog closes with the saved terms, or with `null` when they were removed. */
export type BondTermsDialogResult = BondTerms | null;

/** Failures that mean the page is out of date: the dialog closes and the page reloads. */
const leaving: readonly string[] = ['AssetNotFound', 'BondTermsNotFound'];

/** «Умови облігації»: the face value, dates and coupons of a bond asset, with «Згенерувати купони»; saves as a whole. */
@Component({
  selector: 'ws-bond-terms-dialog',
  imports: [
    Button,
    DialogLayout,
    ErrorState,
    Field,
    FormField,
    Icon,
    IconButton,
    Input,
    Segmented,
    Select,
    SkeletonRows,
  ],
  templateUrl: './bond-terms-dialog.html',
})
export class BondTermsDialog {
  protected readonly ref = inject<DialogRef<BondTermsDialogResult>>(DialogRef);
  protected readonly data = inject<BondTermsDialogData>(DIALOG_DATA);
  private readonly store = inject(BondTermsStore);
  private readonly toasts = inject(Toasts);
  private readonly dialogs = inject(Dialogs);

  protected readonly editing = this.data.terms !== null;
  protected readonly maxCoupons = MaxCoupons;
  protected readonly heading = $localize`:@@bond.termsHeading:Bond terms`;
  protected readonly subheading =
    this.data.scope === 'admin'
      ? $localize`:@@bond.subheadingGlobal:${this.data.asset.ticker}:ticker: · global asset`
      : $localize`:@@bond.subheadingOwn:${this.data.asset.ticker}:ticker: · own asset`;

  protected readonly model = signal<BondTermsModel>(
    this.data.terms ? modelOfBond(this.data.terms) : blankBondTerms(),
  );
  protected readonly choices = signal<readonly AssetView[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadFailure = signal<ApiFailure<ApiError> | null>(null);
  protected readonly ready = computed(() => !this.loading() && this.loadFailure() === null);
  protected readonly generateNote = signal<string | null>(null);
  protected readonly loadHeading = $localize`:@@bond.faceAssetsFailed:Could not load the assets`;

  private readonly faceAsset = computed(() =>
    this.choices().find((a) => a.id === this.model().faceAsset),
  );
  /** The face asset's decimal places; 2 while none is chosen. */
  protected readonly scale = computed(() => {
    const asset = this.faceAsset();
    return asset ? scaleFor(asset) : 2;
  });
  protected readonly unit = computed(() => {
    const asset = this.faceAsset();
    return asset ? (asset.symbol ?? asset.ticker) : '';
  });
  protected readonly form = bondForm(this.model, () => this.scale());

  protected readonly perYearOptions: readonly SegmentOption<PaymentsPerYear>[] =
    paymentsPerYear.map((n) => ({ value: n, label: n }));
  protected readonly perYearLabel = $localize`:@@bond.perYear:Payments per year`;

  constructor() {
    void this.loadChoices();
  }

  protected async loadChoices(): Promise<void> {
    this.loading.set(true);
    this.loadFailure.set(null);
    const r = await this.store.faceAssets(this.data.scope);
    if (r.ok) {
      const kept = this.data.terms?.faceAsset;
      this.choices.set(r.value.filter((a) => a.isActive || a.id === kept));
      const current = this.model().faceAsset;
      if (current === '' || !this.choices().some((a) => a.id === current)) {
        const first = this.choices().find((a) => a.type === 'Fiat') ?? this.choices()[0];
        if (this.data.terms === null && first)
          this.model.update((m) => ({ ...m, faceAsset: first.id }));
      }
    } else {
      this.loadFailure.set(r.failure);
    }
    this.loading.set(false);
  }

  protected choiceLabel(a: AssetView): string {
    return `${a.ticker} · ${a.name}`;
  }

  protected addCoupon(): void {
    this.model.update((m) =>
      m.coupons.length >= MaxCoupons
        ? m
        : { ...m, coupons: [...m.coupons, { date: '', amount: '' }] },
    );
  }

  protected removeCoupon(index: number): void {
    this.model.update((m) => ({ ...m, coupons: m.coupons.filter((_, i) => i !== index) }));
  }

  protected generate(): void {
    const m = this.model();
    const problem = generateError(m);
    this.generateNote.set(problem);
    if (problem !== null) return;
    const rows = generatedRows(m, this.scale());
    if (rows) this.model.update((x) => ({ ...x, coupons: rows }));
  }

  protected couponLabel(kind: 'date' | 'amount' | 'remove', n: number): string {
    switch (kind) {
      case 'date':
        return $localize`:@@bond.couponDateN:Coupon ${n}:n: date`;
      case 'amount':
        return $localize`:@@bond.couponAmountN:Coupon ${n}:n: per unit`;
      case 'remove':
        return $localize`:@@bond.couponRemoveN:Remove coupon ${n}:n:`;
    }
  }

  protected formError(): string | null {
    return this.form().errors()[0]?.message ?? null;
  }

  /** Where a server field name (`faceValue`, `coupons[2].amount`) lands in the form. */
  private target(field: string): FieldTree<unknown> | undefined {
    const row = /^coupons\[(\d+)\]\.(date|amount)$/.exec(field);
    if (row) return this.form.coupons[Number(row[1])]?.[row[2] as 'date' | 'amount'];
    const named: Record<string, FieldTree<unknown>> = {
      faceValue: this.form.faceValue,
      faceAsset: this.form.faceAsset,
      issuedOn: this.form.issuedOn,
      maturesOn: this.form.maturesOn,
      coupons: this.form.coupons,
    };
    return named[field];
  }

  private failed(failure: ApiFailure<SetBondTermsError>) {
    const names = [
      'faceValue',
      'faceAsset',
      'issuedOn',
      'maturesOn',
      'coupons',
      ...this.model().coupons.flatMap((_, i) => [`coupons[${i}].date`, `coupons[${i}].amount`]),
    ];
    const fields: Record<string, FieldTree<unknown>> = {};
    for (const name of names) {
      const target = this.target(name);
      if (target) fields[name] = target;
    }
    const invalid =
      failure.kind === 'api' && failure.body.error === 'BondTermsAmountsInvalid'
        ? this.target((failure.body.details as BondTermsAmountsInvalid).field)
        : undefined;
    return serverErrors(failure, {
      codes: {
        BondFaceAssetInvalid: this.form.faceAsset,
        ...(invalid ? { BondTermsAmountsInvalid: invalid } : {}),
      },
      fields,
    });
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.ready()) return;
    await submit(this.form, async () => {
      const { asset, scope } = this.data;
      const r = await this.store.set(asset.id, scope, bondBody(this.model()));
      if (!r.ok) {
        const code = r.failure.kind === 'api' ? r.failure.body.error : '';
        if (leaving.includes(code)) {
          this.ref.close();
          this.toasts.show('err', $localize`:@@bond.saveFailed:Could not save the terms`);
          return undefined;
        }
        return this.failed(r.failure);
      }
      this.ref.close(r.value);
      this.toasts.show('ok', $localize`:@@bond.saved:Bond terms saved`);
      return undefined;
    });
  }

  protected confirmRemove(): void {
    this.dialogs.open<boolean>(RemoveBondTermsDialog).closed.subscribe((yes) => {
      if (yes) void this.remove();
    });
  }

  private async remove(): Promise<void> {
    const { asset, scope } = this.data;
    const r = await this.store.remove(asset.id, scope);
    if (!r.ok) {
      this.toasts.show('err', $localize`:@@bond.removeFailed:Could not remove the terms`);
      return;
    }
    this.ref.close(null);
    this.toasts.show('ok', $localize`:@@bond.removed:Bond terms removed`);
  }
}
