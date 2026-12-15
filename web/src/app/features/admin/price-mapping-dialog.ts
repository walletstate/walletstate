import { Component, inject, signal } from '@angular/core';
import { FormField, form, maxLength, submit, validate } from '@angular/forms/signals';

import {
  AdminApi,
  type ApiError,
  type AssetView,
  type MappingView,
  type PriceJobView,
} from '../../api/generated';
import { serverErrors } from '../../core/errors/server-errors';
import type { ApiFailure } from '../../core/http/api-failure';
import { request } from '../../core/http/api-result';
import { Button } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../ui/dialog/dialog';
import { Field, Input, Select } from '../../ui/field/field';
import { jobText } from './price-job-format';

export interface PriceMappingData {
  readonly job: PriceJobView;
  /** The mapping to change the key of; none when adding. */
  readonly mapping?: MappingView;
  /** The global assets that can be added: active, of the job's types, not yet in the mapping. */
  readonly choices: readonly AssetView[];
}

/** Adds an asset to a job's mapping, or changes the key of one; closes with the saved row. */
@Component({
  selector: 'ws-price-mapping-dialog',
  imports: [Button, DialogLayout, Field, FormField, Input, Select],
  template: `
    <form (submit)="save($event)" novalidate>
      <ws-dialog [heading]="heading">
        <div class="page-stack">
          @if (data.mapping; as m) {
            <div class="field">
              <span class="field-label" i18n="@@priceJob.mapAsset">Asset</span>
              <span
                >{{ m.name }} <span class="mono">{{ m.ticker }}</span></span
              >
            </div>
          } @else {
            <ws-field
              i18n-label="@@priceJob.mapAsset"
              label="Asset"
              for="map-asset"
              [hint]="assetHint"
              [field]="form.asset"
            >
              <select
                wsSelect
                id="map-asset"
                [formField]="form.asset"
                [wsInvalid]="form.asset().touched() && form.asset().invalid()"
              >
                <option value="" i18n="@@priceJob.mapChoose">Choose an asset</option>
                @for (c of data.choices; track c.id) {
                  <option [value]="c.id">{{ c.ticker }} · {{ c.name }}</option>
                }
              </select>
            </ws-field>
          }
          @if (data.job.hasKey) {
            <ws-field
              i18n-label="@@priceJob.mapKey"
              label="Source key"
              for="map-key"
              [hint]="keyHint"
              [field]="form.key"
            >
              <input
                wsInput
                class="mono"
                id="map-key"
                autocomplete="off"
                autocapitalize="none"
                spellcheck="false"
                [formField]="form.key"
                [wsInvalid]="form.key().touched() && form.key().invalid()"
              />
            </ws-field>
          }
          @if (formError(); as message) {
            <p class="form-error" role="alert">{{ message }}</p>
          }
        </div>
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
          @if (data.mapping) {
            <span i18n="@@priceJob.mapSave">Save</span>
          } @else {
            <span i18n="@@priceJob.mapAdd">Add</span>
          }
        </button>
      </ws-dialog>
    </form>
  `,
})
export class PriceMappingDialog {
  protected readonly ref = inject<DialogRef<MappingView>>(DialogRef);
  protected readonly data = inject<PriceMappingData>(DIALOG_DATA);
  private readonly api = inject(AdminApi);

  private readonly text = jobText(this.data.job.key);
  protected readonly heading = this.data.mapping
    ? $localize`:@@priceJob.mapEditHeading:Source key of ${this.data.mapping.ticker}:ticker:`
    : $localize`:@@priceJob.mapAddHeading:Add an asset to “${this.text.name}:name:”`;
  protected readonly assetHint = $localize`:@@priceJob.mapAssetHint:Only global assets.`;
  protected readonly keyHint = this.text.keyHint;

  protected readonly model = signal<{ asset: string; key: string }>({
    asset: this.data.mapping?.asset ?? '',
    key: this.data.mapping?.key ?? '',
  });
  protected readonly form = form(this.model, (p) => {
    validate(p.asset, ({ value }) =>
      this.data.mapping || value() !== ''
        ? null
        : { kind: 'required', message: $localize`:@@priceJob.mapAssetRequired:Choose an asset.` },
    );
    validate(p.key, ({ value }) =>
      !this.data.job.hasKey || value().trim() !== ''
        ? null
        : { kind: 'required', message: $localize`:@@priceJob.mapKeyRequired:Enter the key.` },
    );
    maxLength(p.key, 128, {
      message: $localize`:@@priceJob.mapKeyLong:The key has at most 128 characters.`,
    });
  });

  protected formError(): string | null {
    const own = this.form().errors();
    return own[0]?.message ?? null;
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.form, async () => {
      const { asset, key } = this.model();
      const body = this.data.job.hasKey ? { key: key.trim() } : {};
      const r = this.data.mapping
        ? await request(
            this.api.changePriceJobAsset(this.data.job.key, this.data.mapping.asset, body),
          )
        : await request(this.api.addPriceJobAsset(this.data.job.key, { asset, ...body }));
      if (r.ok) {
        this.ref.close(r.value);
        return undefined;
      }
      const failure: ApiFailure<ApiError> = r.failure;
      if (failure.kind === 'api' && failure.body.error === 'PriceJobAssetTaken') {
        const onAsset = failure.body.details.field === 'asset';
        return [
          {
            kind: 'server',
            fieldTree: onAsset ? this.form.asset : this.form.key,
            message: onAsset
              ? $localize`:@@priceJob.mapAssetTaken:This asset is already in the job.`
              : $localize`:@@priceJob.mapKeyTaken:This key already has another asset.`,
          },
        ];
      }
      return serverErrors(failure, {
        codes: { PriceJobAssetInvalid: this.form.asset },
        fields: { key: this.form.key, asset: this.form.asset },
      });
    });
  }
}
