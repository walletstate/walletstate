import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { type FieldTree, FormField, submit } from '@angular/forms/signals';

import type {
  ApiError,
  AssetId,
  HoldingReferenceInvalid,
  HoldingSettings,
  SetHoldingSettingsError,
  SubjectView,
} from '../../../../api/generated';
import { SessionStore } from '../../../../core/auth/session';
import { BalancesStore } from '../../../../core/entries/balances-store';
import { signOf } from '../../../../core/entries/decimal';
import { BondTermsStore } from '../../../../core/bonds/bond-terms-store';
import { DistributionsStore } from '../../../../core/distributions/distributions-store';
import { MaxTaxes, type TaxModel } from '../../../../core/deposits/deposit-form';
import { EntryLookups } from '../../../../core/entries/entry-lookups';
import { serverErrors } from '../../../../core/errors/server-errors';
import type { ApiFailure } from '../../../../core/http/api-failure';
import {
  MaxPayouts,
  type PayoutModel,
  blankPayout,
  modelOfSettings,
  payoutForm,
  payoutRows,
  sentPayouts,
  settingsBody,
} from '../../../../core/holdings/holding-form';
import { acceptsAsset, isRegular, paysItself } from '../../../../core/holdings/payout-rules';
import { holdingKindText, holdingKinds, unitsText } from '../../../../core/holdings/holding-text';
import { HoldingsStore } from '../../../../core/holdings/holdings-store';
import { SubjectsStore } from '../../../../core/subjects/subjects-store';
import { WalletAssetsStore } from '../../../../core/wallet-assets/wallet-assets-store';
import { Button, IconButton } from '../../../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef, Dialogs } from '../../../../ui/dialog/dialog';
import { Field, Input, Select } from '../../../../ui/field/field';
import { Icon } from '../../../../ui/icon/icon';
import { ErrorState, SkeletonRows } from '../../../../ui/states/states';
import { Toasts } from '../../../../ui/toast/toast';
import { RemovePayoutDialog } from './remove-payout-dialog';

export interface PayoutDialogData {
  readonly subject: SubjectView;
}

interface Choice {
  readonly id: string;
  readonly label: string;
}

/** Failures that mean the page is out of date: the dialog closes and the lists reload. */
const leaving: readonly string[] = ['SubjectNotFound', 'HoldingSettingsNotFound'];

/** «Налаштування виплат»: the payout account, income category and taxes of a bond holding; closes with the saved settings. */
@Component({
  selector: 'ws-payout-dialog',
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
  templateUrl: './payout-dialog.html',
})
export class PayoutDialog {
  protected readonly ref = inject<DialogRef<HoldingSettings>>(DialogRef);
  protected readonly data = inject<PayoutDialogData>(DIALOG_DATA);
  private readonly holdings = inject(HoldingsStore);
  private readonly subjects = inject(SubjectsStore);
  private readonly lookups = inject(EntryLookups);
  private readonly walletAssets = inject(WalletAssetsStore);
  private readonly balances = inject(BalancesStore);
  private readonly bonds = inject(BondTermsStore);
  private readonly distributions = inject(DistributionsStore);
  private readonly session = inject(SessionStore);
  private readonly toasts = inject(Toasts);
  private readonly dialogs = inject(Dialogs);

  /** The settings are read here, never taken from the overview, which may not be loaded yet. */
  private readonly held = holdingKinds.includes(this.data.subject.kind);
  private readonly existing = signal<HoldingSettings | undefined>(undefined);
  /** The asset the payments are in: a bond's face asset or a fund's last payment asset; known once they are read. */
  private readonly paymentAsset = signal<AssetId | null>(null);
  private prefillDone = false;
  private rowsDone = false;
  private asked = 0;
  protected readonly loading = signal(true);
  protected readonly loadFailure = signal<ApiFailure<ApiError> | null>(null);
  protected readonly ready = computed(() => !this.loading() && this.loadFailure() === null);
  protected readonly editing = computed(() => this.existing() !== undefined);
  protected readonly note = signal<string | null>(null);
  protected readonly maxTaxes = MaxTaxes;
  protected readonly loadHeading = $localize`:@@holding.loadFailed:Could not load the payout settings`;
  protected readonly heading = $localize`:@@holding.settingsHeading:Payout settings`;

  protected readonly model = signal<PayoutModel>(blankPayout());
  protected readonly form = payoutForm(this.model, (account) => this.needsPayout(account));
  protected readonly maxPayouts = MaxPayouts;
  protected readonly emptyRow = { account: '', payoutAccount: '' };
  protected readonly unitsText = unitsText;

  private readonly linked = computed(() => {
    const link = this.data.subject.link;
    return link?.type === 'Asset' ? this.walletAssets.of(link.asset)?.asset : undefined;
  });
  protected readonly subheading = this.data.subject.name;
  /** The kind the subject has or would get: by its settings, else by the type of the asset it is linked to. */
  private readonly kind = computed<'Bond' | 'Fund' | 'Stock'>(() => {
    const type = this.linked()?.type ?? this.data.subject.kind;
    return type === 'Fund' || type === 'Stock' ? type : 'Bond';
  });
  protected readonly assetLabel = computed(() => holdingKindText(this.kind()));
  protected readonly incomeLabel = computed(() => {
    switch (this.kind()) {
      case 'Fund':
        return $localize`:@@holding.incomeAccountFund:Distribution income category`;
      case 'Stock':
        return $localize`:@@holding.incomeAccountStock:Dividend income category`;
      case 'Bond':
        return $localize`:@@holding.incomeAccount:Coupon income category`;
    }
  });
  protected readonly taxesHint = computed(() =>
    this.kind() === 'Bond'
      ? $localize`:@@holding.taxesHint:Withheld from every coupon. Without rows the whole coupon reaches the account.`
      : $localize`:@@holding.taxesHintFund:Withheld from every payment. Without rows the whole payment reaches the account.`,
  );
  protected readonly bondName = computed(() => {
    const a = this.linked();
    return a ? `${a.name} · ${a.ticker}` : '';
  });
  protected readonly payoutHint = computed(() => {
    const id = this.paymentAsset();
    const ticker = id ? this.lookups.assetOf(id).ticker : '';
    return ticker
      ? $localize`:@@holding.payoutHintAsset:Accounts that accept ${ticker}:asset:, the currency of the payments.`
      : $localize`:@@holding.payoutHint:Where the payments go.`;
  });

  /** The wallet asset the subject is linked to: the security whose holders are listed. */
  private readonly securityId = computed(() => {
    const link = this.data.subject.link;
    return link?.type === 'Asset' ? link.asset : null;
  });

  /** The accounts that hold the security now, with their units. */
  private readonly holders = computed(() => {
    const asset = this.securityId();
    return [...this.balances.byAccount()].flatMap(([account, list]) => {
      const held = list.find((b) => b.asset === asset && signOf(b.amount) > 0);
      return held ? [{ account: account as string, units: held.amount }] : [];
    });
  });
  protected readonly unitsOf = (account: string): string | null =>
    this.holders().find((h) => h.account === account)?.units ?? null;
  protected readonly isHolder = (account: string): boolean => this.unitsOf(account) !== null;

  /** Whether the holding account cannot be paid to itself, so its row needs a payout account. */
  protected needsPayout(account: string): boolean {
    const found = this.lookups.index().get(account as never);
    return account !== '' && !paysItself(found, this.paymentAsset());
  }

  protected rowName(account: string): string {
    return account === '' ? '' : this.lookups.nameOf(account as never);
  }

  protected readonly paymentTicker = computed(() => {
    const id = this.paymentAsset();
    return id ? this.lookups.assetOf(id).ticker : '';
  });

  /** The accounts a row can pay to: active accounts accepting the payment asset, and the one it has. */
  protected payoutChoices(row: { account: string; payoutAccount: string }): Choice[] {
    const asset = this.paymentAsset();
    return this.lookups
      .ordered(this.lookups.accounts())
      .filter(
        (a) =>
          a.id === row.payoutAccount ||
          (a.id !== row.account && isRegular(a) && acceptsAsset(a, asset)),
      )
      .map((a) => ({ id: a.id, label: this.lookups.pathOfAccount(a) }));
  }

  /** The accounts a new row can take: regular accounts that have no row yet, and the one it has. */
  protected holdingChoices(row: { account: string }): Choice[] {
    const used = new Set(this.model().payouts.map((r) => r.account));
    return this.lookups
      .ordered(this.lookups.accounts())
      .filter((a) => a.id === row.account || (isRegular(a) && !used.has(a.id)))
      .map((a) => ({ id: a.id, label: this.lookups.pathOfAccount(a) }));
  }

  protected readonly incomeChoices = computed<Choice[]>(() => this.categories('Income'));
  protected readonly expenseChoices = computed<Choice[]>(() => this.categories('Expense'));

  constructor() {
    const wallet = this.session.session()?.walletId ?? null;
    this.lookups.enter(wallet);
    this.walletAssets.enter(wallet);
    this.balances.enter(wallet);
    effect(() => {
      if (this.held || this.prefillDone || this.holdings.status() !== 'ready') return;
      if (!this.linked() || this.balances.status() === 'loading') return;
      const kind = this.kind();
      untracked(() => {
        this.prefillDone = true;
        const holders = this.holders().map((h) => h.account);
        const latest = this.holdings.latest(kind, this.data.subject.id);
        if (!latest) {
          this.model.update((m) => ({ ...m, payouts: payoutRows([], holders) }));
          return;
        }
        const name = latest.subject.name;
        const copied = latest.settings.payouts.filter((r) => holders.includes(r.account));
        this.model.set({
          ...modelOfSettings(latest.settings),
          payouts: payoutRows(copied, holders),
        });
        this.note.set(
          kind === 'Bond'
            ? $localize`:@@holding.prefilled:The payout accounts, category and taxes are taken from the bond “${name}:name:”.`
            : $localize`:@@holding.prefilledFund:The payout accounts, category and taxes are taken from “${name}:name:”, the last holding of this kind.`,
        );
      });
    });
    effect(() => {
      const settings = this.existing();
      if (!settings || this.rowsDone || this.balances.status() === 'loading') return;
      untracked(() => {
        this.rowsDone = true;
        const holders = this.holders().map((h) => h.account);
        this.model.update((m) => ({ ...m, payouts: payoutRows(settings.payouts, holders) }));
      });
    });
    void this.loadAll();
  }

  protected async loadAll(): Promise<void> {
    const turn = ++this.asked;
    this.loading.set(true);
    this.loadFailure.set(null);
    const link = this.data.subject.link;
    const type = this.linked()?.type ?? this.data.subject.kind;
    const unknown = type !== 'Bond' && type !== 'Fund' && type !== 'Stock';
    const wantTerms = link?.type === 'Asset' && (type === 'Bond' || unknown);
    const wantPayments = link?.type === 'Asset' && (type === 'Fund' || type === 'Stock' || unknown);
    const [settings, terms, payments] = await Promise.all([
      this.held ? this.holdings.settings(this.data.subject.id) : Promise.resolve(null),
      wantTerms ? this.bonds.get(link.asset, 'wallet') : Promise.resolve(null),
      wantPayments ? this.distributions.get(link.asset, 'wallet') : Promise.resolve(null),
    ]);
    if (turn !== this.asked) return;
    if (terms?.ok) this.paymentAsset.set(terms.value.faceAsset);
    else if (payments?.ok) {
      const latest = payments.value.payments.reduce<
        (typeof payments.value.payments)[number] | undefined
      >((best, p) => (!best || p.payDate > best.payDate ? p : best), undefined);
      if (latest) this.paymentAsset.set(latest.asset);
    }
    if (settings === null) {
      this.loading.set(false);
      return;
    }
    if (settings.ok) {
      this.existing.set(settings.value);
      this.model.set(modelOfSettings(settings.value));
    } else if (settings.failure.kind === 'api' && leaving.includes(settings.failure.body.error)) {
      this.ref.close();
      this.toasts.show('err', $localize`:@@holding.loadFailed:Could not load the payout settings`);
      void this.subjects.reload();
      void this.holdings.reload();
    } else {
      this.loadFailure.set(settings.failure);
    }
    this.loading.set(false);
  }

  private categories(type: 'Income' | 'Expense'): Choice[] {
    const existing = this.existing();
    const kept: readonly string[] = existing
      ? type === 'Income'
        ? [existing.incomeAccount]
        : existing.taxes.map((t) => t.account)
      : [];
    const keep = new Set(kept);
    return this.lookups
      .ordered(this.lookups.accounts())
      .filter((a) => a.type === type && !a.role && (a.isActive || keep.has(a.id)))
      .map((a) => ({ id: a.id, label: this.lookups.pathOfAccount(a) }));
  }

  protected addTax(): void {
    this.model.update((m) =>
      m.taxes.length >= MaxTaxes
        ? m
        : { ...m, taxes: [...m.taxes, { name: '', rate: '', account: '' } satisfies TaxModel] },
    );
  }

  protected addRow(): void {
    this.model.update((m) =>
      m.payouts.length >= MaxPayouts
        ? m
        : { ...m, payouts: [...m.payouts, { account: '', payoutAccount: '' }] },
    );
  }

  protected removeRow(index: number): void {
    this.model.update((m) => ({ ...m, payouts: m.payouts.filter((_, i) => i !== index) }));
  }

  protected removeTax(index: number): void {
    this.model.update((m) => ({ ...m, taxes: m.taxes.filter((_, i) => i !== index) }));
  }

  protected rowLabel(kind: 'account' | 'payout' | 'remove', account: string, n: number): string {
    const name = account === '' ? `${n}` : this.rowName(account);
    switch (kind) {
      case 'account':
        return $localize`:@@holding.rowAccountN:Account with the securities, row ${name}:name:`;
      case 'payout':
        return $localize`:@@holding.rowPayoutN:Payout account for ${name}:name:`;
      case 'remove':
        return $localize`:@@holding.rowRemoveN:Remove the row ${name}:name:`;
    }
  }

  protected formError(): string | null {
    return this.form().errors()[0]?.message ?? null;
  }

  protected taxLabel(kind: 'name' | 'rate' | 'account' | 'remove', n: number): string {
    switch (kind) {
      case 'name':
        return $localize`:@@holding.taxNameN:Tax ${n}:n: name`;
      case 'rate':
        return $localize`:@@holding.taxRateN:Tax ${n}:n: rate`;
      case 'account':
        return $localize`:@@holding.taxCategoryN:Tax ${n}:n: category`;
      case 'remove':
        return $localize`:@@holding.taxRemoveN:Remove tax ${n}:n:`;
    }
  }

  /** Where a server field name (`payoutAccount`, `taxes[1].account`) lands in the form. */
  private target(field: string): FieldTree<unknown> | undefined {
    const payout = /^payouts\[(\d+)\]\.(account|payoutAccount)$/.exec(field);
    if (payout) {
      const at = sentPayouts(this.model())[Number(payout[1])];
      return at === undefined
        ? undefined
        : this.form.payouts[at]?.[payout[2] as 'account' | 'payoutAccount'];
    }
    const row = /^taxes\[(\d+)\]\.(name|rate|account)$/.exec(field);
    if (row) return this.form.taxes[Number(row[1])]?.[row[2] as keyof TaxModel];
    return field === 'incomeAccount' ? this.form.incomeAccount : undefined;
  }

  private failed(failure: ApiFailure<SetHoldingSettingsError>) {
    const names = [
      ...sentPayouts(this.model()).flatMap((_, k) => [
        `payouts[${k}].account`,
        `payouts[${k}].payoutAccount`,
      ]),
      'incomeAccount',
      ...this.model().taxes.flatMap((_, i) => [
        `taxes[${i}].name`,
        `taxes[${i}].rate`,
        `taxes[${i}].account`,
      ]),
    ];
    const fields: Record<string, FieldTree<unknown>> = {};
    for (const name of names) {
      const target = this.target(name);
      if (target) fields[name] = target;
    }
    const referenced =
      failure.kind === 'api' && failure.body.error === 'HoldingReferenceInvalid'
        ? this.target((failure.body.details as HoldingReferenceInvalid).field)
        : undefined;
    return serverErrors(failure, {
      codes: referenced ? { HoldingReferenceInvalid: referenced } : {},
      fields,
    });
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.ready()) return;
    await submit(this.form, async () => {
      const subject = this.data.subject;
      const r = await this.holdings.set(subject.id, settingsBody(this.model()));
      if (!r.ok) {
        const code = r.failure.kind === 'api' ? r.failure.body.error : '';
        if (leaving.includes(code)) {
          this.ref.close();
          this.toasts.show('err', $localize`:@@holding.saveFailed:Could not save the settings`);
          void this.subjects.reload();
          return undefined;
        }
        return this.failed(r.failure);
      }
      void this.subjects.reload();
      this.ref.close(r.value);
      const name = subject.name;
      this.toasts.show(
        'ok',
        $localize`:@@holding.saved:Payout settings saved`,
        $localize`:@@subject.quoted:“${name}:name:”`,
      );
      return undefined;
    });
  }

  protected confirmRemove(): void {
    this.dialogs
      .open<boolean, { name: string }>(RemovePayoutDialog, { name: this.data.subject.name })
      .closed.subscribe((yes) => {
        if (yes) void this.remove();
      });
  }

  private async remove(): Promise<void> {
    const subject = this.data.subject;
    const r = await this.holdings.remove(subject.id);
    if (!r.ok) {
      this.toasts.show('err', $localize`:@@holding.removeFailed:Could not remove the settings`);
      void this.holdings.reload();
      return;
    }
    void this.subjects.reload();
    this.ref.close();
    const name = subject.name;
    this.toasts.show(
      'ok',
      $localize`:@@holding.removed:Payout settings removed`,
      $localize`:@@subject.quoted:“${name}:name:”`,
    );
  }
}
