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
import { FormField, form } from '@angular/forms/signals';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';

import type {
  AccountBalance,
  AccountId,
  ApiError,
  AssetId,
  Tag as TagValue,
} from '../../../api/generated';
import { EntityIcon } from '../../../ui/entity-icon/entity-icon';
import { SessionStore } from '../../../core/auth/session';
import { AsOfRoute, DateFieldCommit, isDay, pastDay } from '../../../core/entries/as-of-date';
import { BalancesStore } from '../../../core/entries/balances-store';
import { EntriesStore } from '../../../core/entries/entries-store';
import { toAccountId } from '../../../core/entries/ids';
import { kindName } from '../../../core/entries/entry-labels';
import { EntryLookups, accountName } from '../../../core/entries/entry-lookups';
import { dayKey, endOfDay, shortDateTimeOf } from '../../../core/entries/entry-time';
import { NewEntry } from '../../../core/entries/new-entry';
import { shownAmount } from '../../../core/entries/shown-sign';
import type { ApiFailure } from '../../../core/http/api-failure';
import { LedgerFilterRoute } from '../../../core/ledger-filter/ledger-filter-route';
import { ledgerFilterParams, parseLedgerFilter } from '../../../core/ledger-filter/ledger-filter';
import { LedgerLookups } from '../../../core/ledger-filter/ledger-lookups';
import { TagRoute } from '../../../core/tags/tag-route';
import { PageTitle } from '../../../core/page/page-title';
import { Wallets } from '../../../core/wallet/wallets';
import { walletAssetName } from '../../../core/wallet-assets/wallet-asset-order';
import { WalletAssetsStore } from '../../../core/wallet-assets/wallet-assets-store';
import { Amount } from '../../../ui/amount/amount';
import { Button } from '../../../ui/button/button';
import { Field, Input } from '../../../ui/field/field';
import { Icon } from '../../../ui/icon/icon';
import { FiltersButton } from '../../../ui/ledger-filter/filters-button';
import { LedgerScreen } from '../../../ui/ledger-filter/ledger-screen';
import { ActiveFilters } from '../../../ui/tag-filter/active-filters';
import { Tag } from '../../../ui/tag/tag';
import { Empty, ErrorState, SkeletonRows } from '../../../ui/states/states';
import { typeName } from '../account/account-labels';
import { AccountActions } from './account-actions';
import { RegisterStore } from './register-store';

interface Figure {
  readonly asset: AssetId;
  readonly amount: string;
  readonly caption: string;
}

/** One account: its balances at a date and its register with the balance after each posting. */
@Component({
  selector: 'ws-account-page',
  imports: [
    ActiveFilters,
    EntityIcon,
    Amount,
    Button,
    Empty,
    ErrorState,
    Field,
    FiltersButton,
    FormField,
    Icon,
    Input,
    RouterLink,
    SkeletonRows,
    Tag,
  ],
  providers: [RegisterStore, AccountActions, LedgerFilterRoute, LedgerScreen],
  templateUrl: './account-page.html',
})
export class AccountPage {
  readonly accountId = input.required({ transform: toAccountId });
  /** `?date=` of the address: the day of the balance, nothing meaning today. */
  readonly date = input<string>();

  protected readonly register = inject(RegisterStore);
  protected readonly actions = inject(AccountActions);
  protected readonly lookups = inject(EntryLookups);
  private readonly walletAssets = inject(WalletAssetsStore);
  private readonly balances = inject(BalancesStore);
  private readonly entries = inject(EntriesStore);
  private readonly session = inject(SessionStore);
  private readonly pageTitle = inject(PageTitle);
  private readonly newEntry = inject(NewEntry);
  private readonly tagRoute = inject(TagRoute);
  private readonly ledgerLookups = inject(LedgerLookups);
  protected readonly screen = inject(LedgerScreen);

  private readonly wallets = inject(Wallets);
  private readonly zone = this.wallets.zone;
  private readonly asOfRoute = inject(AsOfRoute);
  private readonly route = inject(ActivatedRoute);
  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  private readonly today = () => dayKey(Date.now(), this.zone());
  protected readonly model = signal({ date: this.today() });
  /** The day of the address when it is a valid one other than today. */
  private readonly addressDate = computed(() => {
    const d = this.date();
    return isDay(d) && d !== this.today() ? d : null;
  });
  protected readonly form = form(this.model);
  /** The day of the balance: the address's, or today. The field may hold more while it is typed. */
  private readonly balanceDay = computed(() => this.addressDate() ?? this.today());
  protected readonly dateField = new DateFieldCommit((field) => this.setDate(field));
  /** The one asset the register is limited to (the pills); the panel's «Активи» can pick more. */
  protected readonly picked = computed(() => {
    const { assets } = this.screen.filter();
    return assets.length === 1 ? (assets[0] as AssetId) : null;
  });
  private readonly seen = signal<readonly AssetId[]>([]);
  /** The assets the account holds now, whatever the date asked for: older pages of the register may be the only ones with another asset. */
  private readonly held = signal<readonly AssetId[]>([]);
  private asked = 0;
  private registerKey = '';
  private figuresKey = '';

  protected readonly figures = signal<readonly AccountBalance[] | null>(null);
  protected readonly figuresFailure = signal<ApiFailure<ApiError> | null>(null);

  protected readonly account = computed(() => this.lookups.index().get(this.accountId()));
  protected readonly ready = computed(
    () => this.lookups.status() === 'ready' && this.walletAssets.status() === 'ready',
  );
  protected readonly lookupFailure = computed(() =>
    this.lookups.status() === 'failed' || this.walletAssets.status() === 'failed'
      ? (this.lookups.failure() ?? this.walletAssets.failure())
      : null,
  );
  /** The chips name ids from the panel's lookups; until they are loaded the chips wait. */
  protected readonly chips = computed(() =>
    this.ledgerLookups.status() === 'ready' ? this.screen.chips() : [],
  );
  protected readonly name = computed(() => {
    const a = this.account();
    return a ? accountName(a) : '';
  });
  protected readonly kind = computed(() => {
    const a = this.account();
    if (!a) return '';
    return a.role ? $localize`:@@entry.aboutSystem:System account` : typeName(a.type);
  });
  protected readonly folder = computed(() => {
    const a = this.account();
    return a ? this.lookups.folderPath(a) : '';
  });

  protected readonly shown = computed<Figure[]>(() => {
    const order = new Map(this.walletAssets.list().map((w, i) => [w.asset.id, i] as const));
    const rank = (b: AccountBalance) => order.get(b.asset) ?? Number.MAX_SAFE_INTEGER;
    const type = this.account()?.type;
    return [...(this.figures() ?? [])]
      .sort((a, b) => rank(a) - rank(b))
      .map((b) => {
        const w = this.walletAssets.of(b.asset);
        return {
          asset: b.asset,
          amount: shownAmount(type, b.amount),
          caption: w ? `${w.asset.ticker} · ${walletAssetName(w)}` : b.asset,
        };
      });
  });

  /** The assets to filter by: those the account has postings in, once there are several. */
  protected readonly assets = computed(() => {
    const order = new Map(this.walletAssets.list().map((w, i) => [w.asset.id, i] as const));
    const rank = (id: AssetId) => order.get(id) ?? Number.MAX_SAFE_INTEGER;
    return [...new Set([...this.seen(), ...this.held()])]
      .sort((a, b) => rank(a) - rank(b))
      .map((id) => ({ id, ticker: this.lookups.assetOf(id).ticker }));
  });

  protected readonly rows = computed(() => {
    const type = this.account()?.type;
    return this.register.rows().map((r, i) => {
      const amount = shownAmount(type, r.amount);
      return {
        key: `${r.entry}-${r.idx}-${i}`,
        entry: r.entry,
        title: r.description || kindName(r.kind),
        sub: [
          shortDateTimeOf(r.datetime, this.zone()),
          kindName(r.kind),
          r.otherAccounts.map((a) => this.lookups.nameOf(a)).join(', '),
        ]
          .filter(Boolean)
          .join(' · '),
        asset: r.asset,
        amount,
        balance: shownAmount(type, r.balance),
        positive: !amount.trim().startsWith('-'),
        postingTags: r.tags,
        entryTags: r.entryTags,
      };
    });
  });

  constructor() {
    effect(() => {
      const wallet = this.session.session()?.walletId ?? null;
      untracked(() => {
        this.lookups.enter(wallet);
        this.walletAssets.enter(wallet);
        this.ledgerLookups.enter(wallet);
        this.balances.enter(wallet);
      });
    });
    effect(() => {
      const next = this.balanceDay();
      untracked(() => {
        if (this.model().date !== next) this.model.set({ date: next });
      });
    });
    effect(() => {
      // Invalid filter parameters are dropped by their own navigation; a second one now would cancel it.
      if (parseLedgerFilter(this.query()).invalid.length > 0) return;
      if (this.date() !== undefined && this.addressDate() === null)
        untracked(() => this.asOfRoute.set(null, true));
    });
    effect(() => {
      const id = this.accountId();
      untracked(() => {
        this.newEntry.account.set(id);
        this.seen.set([]);
        this.held.set([]);
      });
    });
    inject(DestroyRef).onDestroy(() => this.newEntry.account.set(null));
    effect(() => {
      const id = this.accountId();
      const filter = this.screen.filter();
      this.entries.written();
      untracked(() => {
        const key = `${id}/${JSON.stringify(ledgerFilterParams(filter))}`;
        const quiet = key === this.registerKey;
        this.registerKey = key;
        void this.register.load(id, filter, quiet);
      });
    });
    effect(() => {
      const id = this.accountId();
      const date = this.balanceDay();
      this.entries.written();
      this.session.session();
      untracked(() => {
        const key = `${id}/${date}`;
        const quiet = key === this.figuresKey;
        this.figuresKey = key;
        void this.loadFigures(quiet);
      });
    });
    effect(() => {
      const id = this.accountId();
      this.entries.written();
      untracked(() => void this.loadHeld(id));
    });
    effect(() => {
      // The register of all assets shows which assets the account has postings in.
      const rows = this.register.rows();
      if (this.screen.filter().assets.length > 0) return;
      untracked(() =>
        this.seen.update((known) => [...new Set([...known, ...rows.map((r) => r.asset)])]),
      );
    });
    effect(() => {
      this.pageTitle.navigations();
      const name = this.name();
      const type = this.account()?.type;
      const past = pastDay(this.date(), this.zone());
      untracked(() => {
        if (name) this.pageTitle.set(name);
        this.pageTitle.section.set(type === 'Income' || type === 'Expense' ? 'categories' : null);
        if (type === 'Income')
          this.pageTitle.back.set({
            label: $localize`:@@accounts.tabIncome:Income`,
            link: '/categories/income',
          });
        else if (type === 'Expense')
          this.pageTitle.back.set({
            label: $localize`:@@accounts.tabExpenses:Expenses`,
            link: '/categories/expenses',
          });
        else if (past)
          this.pageTitle.back.set({
            label: $localize`:@@nav.accounts:Accounts`,
            link: '/accounts',
            query: { date: past },
          });
      });
    });
  }

  protected readonly asset = (id: AssetId) => this.lookups.assetOf(id);

  private async loadHeld(id: AccountId): Promise<void> {
    const r = await this.balances.forAccount(id);
    if (id !== this.accountId()) return;
    if (r.ok) this.held.set(r.value.map((b) => b.asset));
  }

  private async loadFigures(quiet: boolean): Promise<void> {
    const turn = ++this.asked;
    const id: AccountId = this.accountId();
    const date = this.balanceDay();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    if (!quiet) this.figures.set(null);
    this.figuresFailure.set(null);
    const r = await this.balances.forAccount(id, endOfDay(date, this.zone()));
    if (turn !== this.asked) return;
    if (r.ok) this.figures.set(r.value);
    else this.figuresFailure.set(r.failure);
  }

  /** The date field commits (see `DateFieldCommit`): a valid day goes into the address; anything else is undone. */
  private setDate(field: HTMLInputElement): void {
    const day = field.value;
    if (!isDay(day)) {
      field.value = this.balanceDay();
      this.model.set({ date: this.balanceDay() });
      return;
    }
    if (day !== this.balanceDay()) this.asOfRoute.set(day === this.today() ? null : day);
  }

  protected applyTag(tag: TagValue): void {
    this.screen.route.addTag({ key: tag.key, value: tag.value });
  }

  protected tagLabel(tag: TagValue): string {
    const text = `${tag.key}=${tag.value}`;
    return $localize`:@@account.tagFilterLabel:Postings with the tag ${text}:tag:`;
  }

  protected accountTagLabel(tag: TagValue): string {
    const text = `${tag.key}=${tag.value}`;
    return $localize`:@@account.tagFilterTree:Accounts with the tag ${text}:tag:`;
  }

  /** The account's own tags open «Рахунки» (or the category's tab) filtered by the tag. */
  protected openAccounts(tag: TagValue): void {
    const type = this.account()?.type;
    const path =
      type === 'Income'
        ? ['/categories', 'income']
        : type === 'Expense'
          ? ['/categories', 'expenses']
          : ['/accounts'];
    this.tagRoute.open(path, { key: tag.key, value: tag.value });
  }

  protected pick(asset: AssetId | null): void {
    this.screen.set({ ...this.screen.filter(), assets: asset ? [asset] : [] });
  }

  protected retry(): void {
    void this.lookups.load();
    void this.walletAssets.load();
    void this.ledgerLookups.reload();
    void this.register.load(this.accountId(), this.screen.filter());
    void this.loadFigures(false);
  }

  protected add(): void {
    this.newEntry.open();
  }
}
