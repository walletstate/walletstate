import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import type { AssetId, AssetView, PriceId, PriceView } from '../../api/generated';
import { Button, IconButton } from '../../ui/button/button';
import { Dialogs } from '../../ui/dialog/dialog';
import { Icon } from '../../ui/icon/icon';
import { ErrorState, SkeletonRows } from '../../ui/states/states';
import { Toasts } from '../../ui/toast/toast';
import { errorText } from '../errors/error-text';
import { PhoneWidth } from '../page/breakpoints';
import { Wallets } from '../wallet/wallets';
import { WalletAssetsStore } from '../wallet-assets/wallet-assets-store';
import { type DeletePriceData, DeletePriceDialog } from './delete-price-dialog';
import { PriceChart } from './price-chart';
import { type PriceChoice, PriceDialog, type PriceDialogData } from './price-dialog';
import { priceLine, priceText, priceTime, sourceLabel } from './price-line';
import { PriceSeriesStore } from './price-series-store';
import { type PricesScope, PricesStore } from './prices-store';

interface Row {
  readonly key: string;
  readonly id: PriceId | null;
  readonly price: PriceView;
  readonly when: string;
  readonly other: string;
  readonly text: string;
  readonly source: 'Market' | 'Manual' | 'Derived';
  readonly entry: string | null;
  /** Whether the rows can be changed here: manual prices in a wallet, market prices in administration. */
  readonly editable: boolean;
  readonly actions: string;
}

/**
 * The prices of one asset: a table (a list on a phone) newest first, a filter by the other asset, «Show more», and
 * add, edit and delete for the prices that can be written here. The asset page shows the wallet's view, with a chart
 * of the price and a choice of sources; the administration page of a global asset shows the market prices.
 */
@Component({
  selector: 'ws-price-card',
  imports: [
    Button,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    ErrorState,
    Icon,
    IconButton,
    PriceChart,
    RouterLink,
    SkeletonRows,
  ],
  templateUrl: './price-card.html',
  providers: [PriceSeriesStore, PricesStore],
})
export class PriceCard {
  readonly asset = input.required<AssetView>();
  readonly scope = input<PricesScope>('wallet');
  /** Whether prices can be added: a wallet's manual prices need the asset enabled in the wallet. */
  readonly canAdd = input(true);
  /** The assets the other side of a price can be, when the page knows them (administration); else the wallet's enabled ones. */
  readonly candidates = input<readonly AssetView[] | null>(null);

  protected readonly store = inject(PricesStore);
  private readonly series = inject(PriceSeriesStore);
  private readonly walletAssets = inject(WalletAssetsStore);
  private readonly wallets = inject(Wallets);
  private readonly dialogs = inject(Dialogs);
  private readonly toasts = inject(Toasts);
  private readonly zone = this.wallets.zone;

  protected readonly sourceLabel = sourceLabel;
  protected readonly phone = signal(false);
  protected readonly market = computed(() => this.scope() === 'market');
  /** A custom asset that has never been priced explains what that means. */
  protected readonly firstPrice = computed(
    () =>
      this.scope() === 'wallet' &&
      this.asset().scope === 'Wallet' &&
      this.store.status() === 'ready' &&
      this.store.items().length === 0 &&
      this.store.counter() === null &&
      !this.store.filtered(),
  );
  /** A chart of an asset that has a price, in a wallet. */
  protected readonly charted = computed(() => {
    if (this.market()) return false;
    const answer = this.series.answer();
    return answer ? answer.sources.length > 0 : this.store.items().length > 0;
  });
  protected readonly switches = computed(() => {
    const sources = this.store.sources();
    if (this.market() || sources.length < 2) return [];
    const on = this.store.on();
    return sources.map((source) => ({
      source,
      label: sourceLabel(source),
      pressed: on.includes(source),
      last: on.length === 1 && on[0] === source,
    }));
  });
  protected readonly nothing = computed(
    () => this.store.status() === 'ready' && this.store.items().length === 0,
  );
  protected readonly filters = computed(() =>
    this.store.counters().map((id) => ({ id, ticker: this.store.describe(id).ticker })),
  );
  protected readonly rows = computed<Row[]>(() => {
    const asset = this.asset().id;
    return this.store.items().map((price, i) => {
      const line = priceLine(price);
      const when = priceTime(price.at, this.zone());
      const editable = price.id != null && (this.market() ? true : price.source === 'Manual');
      return {
        key: price.id ?? `derived-${price.entry}-${i}`,
        id: price.id ?? null,
        price,
        when,
        other: this.store.describe(price.base === asset ? price.quote : price.base).ticker,
        text: priceText(line, this.store.describe(line.unit), this.store.describe(line.counter)),
        source: price.source,
        entry: price.entry ?? null,
        editable,
        actions: $localize`:@@price.actions:Actions for the price of ${when}:when:`,
      };
    });
  });

  constructor() {
    effect(() => {
      const asset = this.asset();
      const scope = this.scope();
      untracked(() => {
        this.store.provide([asset]);
        void this.store.open(asset.id, scope);
      });
    });
    effect(() => {
      const known = this.candidates() ?? [];
      untracked(() => this.store.provide(known));
    });
    this.watchPhone();
  }

  /** The assets a price of this one can be paired with, the best first guess at the top. */
  private choices(keep?: AssetId): readonly PriceChoice[] {
    const own = this.asset().id;
    const pool: readonly AssetView[] =
      this.candidates() ?? this.walletAssets.active().map((w) => w.asset);
    const list = pool.filter((a) => a.id !== own && a.isActive);
    const kept = keep && !list.some((a) => a.id === keep) ? [this.store.describe(keep)] : [];
    const choices = [
      ...list.map((a) => ({
        id: a.id,
        ticker: a.ticker,
        unit: a.symbol ?? a.ticker,
        name: a.name,
      })),
      ...kept.map((a) => ({
        id: a.id,
        ticker: a.ticker,
        unit: a.symbol ?? a.ticker,
        name: a.ticker,
      })),
    ];
    const preferred = this.market() ? undefined : this.wallets.displayAsset();
    const first = choices.find((c) => (preferred ? c.id === preferred : c.ticker === 'USD'));
    return first ? [first, ...choices.filter((c) => c !== first)] : choices;
  }

  protected add(): void {
    this.open({ choices: this.choices() });
  }

  protected edit(row: Row): void {
    const price = row.price;
    const other = price.base === this.asset().id ? price.quote : price.base;
    this.open({ choices: this.choices(other), price });
  }

  protected confirmDelete(row: Row): void {
    const data: DeletePriceData = { text: row.text, at: row.when };
    this.dialogs.open<boolean, DeletePriceData>(DeletePriceDialog, data).closed.subscribe((yes) => {
      if (yes && row.id) void this.remove(row.id);
    });
  }

  protected async more(): Promise<void> {
    const failure = await this.store.more();
    if (failure) this.toasts.show('err', errorText(failure).message);
  }

  private open(data: Pick<PriceDialogData, 'choices' | 'price'>): void {
    const asset = this.asset();
    this.dialogs.open<PriceView, PriceDialogData>(PriceDialog, {
      ...data,
      store: this.store,
      asset: this.store.describe(asset.id),
      market: this.market(),
    });
  }

  private async remove(id: PriceId): Promise<void> {
    const r = await this.store.remove(id);
    if (r.ok) this.toasts.show('ok', $localize`:@@price.deleted:Price deleted`);
    else this.toasts.show('err', errorText(r.failure).message);
  }

  private watchPhone(): void {
    if (typeof matchMedia !== 'function') return;
    const query = matchMedia(PhoneWidth);
    this.phone.set(query.matches);
    const listener = (e: MediaQueryListEvent) => this.phone.set(e.matches);
    query.addEventListener('change', listener);
    inject(DestroyRef).onDestroy(() => query.removeEventListener('change', listener));
  }
}
