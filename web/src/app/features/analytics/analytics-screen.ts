import {
  type ElementRef,
  Injectable,
  type Signal,
  computed,
  effect,
  inject,
  untracked,
} from '@angular/core';

import { currencyOptions } from '../../core/analytics/currency-options';
import { SessionStore } from '../../core/auth/session';
import { EntryLookups } from '../../core/entries/entry-lookups';
import { LedgerLookups } from '../../core/ledger-filter/ledger-lookups';
import { watchWidth } from '../../core/page/breakpoints';
import { startAfterChange } from '../../core/page/start-after-change';
import { Wallets } from '../../core/wallet/wallets';
import { WalletAssetsStore } from '../../core/wallet-assets/wallet-assets-store';
import { LedgerScreen } from '../../ui/ledger-filter/ledger-screen';
import { ViewRoute } from './view-route';

/**
 * What the analytics pages share: the lookups they name things with, the currencies to choose from and the filter's
 * chips and column. A page provides it with `LedgerScreen` and `ViewRoute`.
 */
@Injectable()
export class AnalyticsScreen {
  private readonly lookups = inject(EntryLookups);
  private readonly walletAssets = inject(WalletAssetsStore);
  private readonly ledgerLookups = inject(LedgerLookups);
  private readonly session = inject(SessionStore);
  private readonly viewRoute = inject(ViewRoute);
  private readonly ledger = inject(LedgerScreen);

  readonly wallet = computed(() => this.session.session()?.walletId ?? null);
  readonly reporting = inject(Wallets).displayAsset;
  readonly currencies = computed(() =>
    currencyOptions(this.walletAssets.active(), this.reporting()),
  );
  readonly reportingTicker = computed(() => {
    const id = this.reporting();
    return id ? this.lookups.assetOf(id).ticker : '';
  });

  /** The state of the lookups. */
  readonly status = computed(() => {
    const parts = [this.lookups.status(), this.walletAssets.status(), this.ledgerLookups.status()];
    if (parts.includes('failed')) return 'failed';
    if (parts.includes('loading')) return 'loading';
    return 'ready';
  });
  readonly failure = computed(
    () => this.lookups.failure() ?? this.walletAssets.failure() ?? this.ledgerLookups.failure(),
  );
  /** The toolbar, chips and panel wait for the lookups they name things with. */
  readonly showFilters = computed(() => this.status() === 'ready');
  readonly chips = computed(() => (this.showFilters() ? this.ledger.chips() : []));

  constructor() {
    effect(() => {
      const choice = this.viewRoute.currency();
      if (
        choice.kind === 'asset' &&
        this.walletAssets.status() === 'ready' &&
        !this.currencies().some((c) => c.id === choice.asset)
      )
        untracked(() => this.viewRoute.dropCurrency());
    });
    effect(() => {
      const wallet = this.wallet();
      untracked(() => {
        this.lookups.enter(wallet);
        this.walletAssets.enter(wallet);
        this.ledgerLookups.enter(wallet);
      });
    });
  }

  /** Whether the filter shows as a column: it needs a page of 1176 px (272 px column, the gap and 880 px for tabular rows). */
  filterColumn(page: () => ElementRef<HTMLElement> | undefined): Signal<boolean> {
    const wide = watchWidth(page, 1176);
    const column = computed(() => this.showFilters() && wide());
    effect(() => {
      if (column()) this.ledger.closeSheet();
    });
    startAfterChange(page, column, this.ledger.filter);
    return column;
  }

  reload(): void {
    void this.lookups.load();
    void this.walletAssets.load();
    void this.ledgerLookups.reload();
  }
}
