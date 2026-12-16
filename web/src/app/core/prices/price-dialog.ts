import { Component, computed, inject, signal } from '@angular/core';
import { FormField, submit } from '@angular/forms/signals';

import type { AssetId, PriceView } from '../../api/generated';
import { Button } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../ui/dialog/dialog';
import { Field, Input, Select } from '../../ui/field/field';
import { type SegmentOption, Segmented } from '../../ui/segmented/segmented';
import { Toasts } from '../../ui/toast/toast';
import { serverErrors } from '../errors/server-errors';
import { Wallets } from '../wallet/wallets';
import { AssetSelect } from './asset-select';
import { type PriceAsset } from './price-line';
import {
  type PriceDirection,
  type PriceModel,
  blankPrice,
  modelOf,
  priceBody,
  priceForm,
} from './price-form';
import type { PricesStore } from './prices-store';

/** An asset the other side of the price can be: its ticker and name. */
export interface PriceChoice {
  readonly id: AssetId;
  readonly ticker: string;
  /** How an amount of it is written: its symbol, else its ticker. */
  readonly unit: string;
  readonly name: string;
}

/**
 * `create` or `edit` of a price seen from the asset of the page; the dialog closes with the saved price. Without
 * `asset` (the list of all market prices) the dialog first asks which asset is priced.
 */
export type PriceDialogData = PriceDialogBase &
  (
    | {
        readonly asset: PriceAsset;
        readonly price?: PriceView;
      }
    | {
        /** Without an asset the dialog asks for it, and only a new price can be written that way. */
        readonly asset?: undefined;
        readonly price?: undefined;
      }
  );

interface PriceDialogBase {
  /** What writes the price: a prices store, or anything with its `create` and `update`. */
  readonly store: Pick<PricesStore, 'create' | 'update'>;
  /**
   * With `asset`: the assets the other side can be, with the one to start from first. Without it: the assets that can
   * be priced, which are also the other side's choices (minus the one picked).
   */
  readonly choices: readonly PriceChoice[];
  /** Where the prices are written: the heading says whose they are. */
  readonly market: boolean;
}

/** The price dialog: the other asset, the direction, the moment and the value. */
@Component({
  selector: 'ws-price-dialog',
  imports: [AssetSelect, Button, DialogLayout, Field, FormField, Input, Segmented, Select],
  templateUrl: './price-dialog.html',
})
export class PriceDialog {
  protected readonly ref = inject<DialogRef<PriceView>>(DialogRef);
  protected readonly data = inject<PriceDialogData>(DIALOG_DATA);
  private readonly toasts = inject(Toasts);
  private readonly zone = inject(Wallets).zone();

  /** Whether the dialog asks which asset is priced (no asset was given). */
  protected readonly pickAsset = this.data.asset === undefined && !this.data.price;
  protected readonly heading = this.data.price
    ? $localize`:@@price.editHeading:Edit price`
    : this.pickAsset
      ? $localize`:@@price.newMarketHeading:New market price`
      : $localize`:@@price.newHeading:New price`;

  /** The asset the price is seen from: the given one, or the one picked in the first step. */
  protected readonly assetId = signal<AssetId>(this.data.asset?.id ?? this.firstAsset());
  /** The choices of the other side: every choice but the asset itself, USD first when the asset is picked here. */
  protected readonly counters = computed(() => {
    const own = this.assetId();
    const list = this.data.choices.filter((c) => c.id !== own);
    const usd = this.pickAsset ? list.find((c) => c.ticker === 'USD') : undefined;
    return usd ? [usd, ...list.filter((c) => c !== usd)] : list;
  });
  protected readonly model = signal<PriceModel>(
    this.data.price
      ? modelOf(this.data.price, this.assetId(), this.zone)
      : blankPrice(this.counters()[0]?.id ?? '', new Date().toISOString(), this.zone),
  );
  protected readonly form = priceForm(this.model);

  private readonly counter = computed(
    () => this.data.choices.find((c) => c.id === this.model().counter)?.unit ?? '…',
  );
  private readonly mineText = computed(() => {
    const given = this.data.asset;
    if (given) return given.symbol ?? given.ticker;
    return this.data.choices.find((c) => c.id === this.assetId())?.unit ?? '…';
  });
  private readonly theirs = computed(() => this.counter());

  protected readonly directions = computed<readonly SegmentOption<PriceDirection>[]>(() => {
    const mine = this.mineText();
    const theirs = this.theirs();
    return [
      {
        value: 'forward',
        label: $localize`:@@price.forward:1 ${mine}:mine: = … ${theirs}:theirs:`,
      },
      {
        value: 'inverse',
        label: $localize`:@@price.inverse:1 ${theirs}:theirs: = … ${mine}:mine:`,
      },
    ];
  });
  protected readonly valueLabel = computed(() => {
    const model = this.model();
    const unit = model.direction === 'forward' ? this.mineText() : this.theirs();
    return $localize`:@@price.valueLabel:1 ${unit}:unit: =`;
  });
  protected readonly valueUnit = computed(() =>
    this.model().direction === 'forward' ? this.theirs() : this.mineText(),
  );
  protected readonly walletHint = $localize`:@@price.walletHint:Only assets enabled in the wallet.`;
  protected readonly marketHint = $localize`:@@price.marketHint:Usually against the pivot currency, USD.`;
  protected readonly directionLabel = $localize`:@@price.direction:How to write it`;
  protected readonly assetHint = $localize`:@@price.assetHint:The asset whose price is recorded. Only active global assets.`;

  private firstAsset(): AssetId {
    return this.data.choices[0]?.id ?? ('' as AssetId);
  }

  /** The asset step: the other side must stay a different asset. */
  protected setAsset(id: AssetId | ''): void {
    if (id === '') return;
    this.assetId.set(id);
    this.model.update((m) =>
      m.counter === id ? { ...m, counter: this.counters()[0]?.id ?? '' } : m,
    );
  }

  protected setDirection(direction: PriceDirection): void {
    this.model.update((m) => ({ ...m, direction }));
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    await submit(this.form, async () => {
      const body = priceBody(this.model(), this.assetId(), this.zone, this.data.price);
      const id = this.data.price?.id;
      const r = id ? await this.data.store.update(id, body) : await this.data.store.create(body);
      if (!r.ok) {
        return serverErrors(r.failure, {
          codes: {
            PriceTaken: this.form.at,
            PriceAssetNotEnabled: this.form.counter,
            PriceAssetNotGlobal: this.form.counter,
          },
          fields: {
            at: this.form.at,
            value: this.form.value,
            base: this.form.counter,
            quote: this.form.counter,
          },
        });
      }
      this.ref.close(r.value);
      if (!this.data.price) this.toasts.show('ok', $localize`:@@price.created:Price added`);
      return undefined;
    });
  }
}
