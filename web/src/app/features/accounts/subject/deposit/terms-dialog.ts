import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { type FieldTree, FormField, submit } from '@angular/forms/signals';

import type {
  AccountId,
  AccountView,
  ApiError,
  DepositRecordedPeriodsMoved,
  DepositReferenceInvalid,
  DepositTerms,
  SetDepositTermsError,
  SubjectView,
} from '../../../../api/generated';
import { SessionStore } from '../../../../core/auth/session';
import {
  MaxRates,
  MaxTaxes,
  type TermUnitChoice,
  type TermsModel,
  blankTerms,
  modelOfTerms,
  prefilled,
  termsBody,
  termsForm,
} from '../../../../core/deposits/deposit-form';
import { DepositsStore } from '../../../../core/deposits/deposits-store';
import { EntryLookups } from '../../../../core/entries/entry-lookups';
import { dayKey } from '../../../../core/entries/entry-time';
import { Wallets } from '../../../../core/wallet/wallets';
import { errorMessages } from '../../../../core/errors/messages';
import { serverErrors } from '../../../../core/errors/server-errors';
import type { ApiFailure } from '../../../../core/http/api-failure';
import { shortDate } from '../../../../core/deposits/deposit-text';
import { SubjectsStore } from '../../../../core/subjects/subjects-store';
import { WalletAssetsStore } from '../../../../core/wallet-assets/wallet-assets-store';
import { Button, IconButton } from '../../../../ui/button/button';
import { Checkbox } from '../../../../ui/checkbox/checkbox';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../../../ui/dialog/dialog';
import { Field, Input, Select } from '../../../../ui/field/field';
import { Icon } from '../../../../ui/icon/icon';
import { Segmented, type SegmentOption } from '../../../../ui/segmented/segmented';
import { ErrorState, SkeletonRows } from '../../../../ui/states/states';
import { Dialogs } from '../../../../ui/dialog/dialog';
import { Toasts } from '../../../../ui/toast/toast';
import { RemoveTermsDialog, type RemoveTermsData } from './remove-terms-dialog';

export interface TermsDialogData {
  readonly subject: SubjectView;
}

interface Choice {
  readonly id: string;
  readonly label: string;
}

/** Failures that mean the page is out of date: the dialog closes and the lists reload. */
const leaving: readonly string[] = ['SubjectNotFound', 'DepositTermsNotFound'];

/** «Умови депозиту»: the deposit account, term, rates, interest, income category and taxes of a subject; closes with the saved terms. */
@Component({
  selector: 'ws-terms-dialog',
  imports: [
    Button,
    Checkbox,
    DialogLayout,
    ErrorState,
    Field,
    FormField,
    IconButton,
    Icon,
    Input,
    Segmented,
    Select,
    SkeletonRows,
  ],
  templateUrl: './terms-dialog.html',
})
export class TermsDialog {
  protected readonly ref = inject<DialogRef<DepositTerms>>(DialogRef);
  protected readonly data = inject<TermsDialogData>(DIALOG_DATA);
  private readonly deposits = inject(DepositsStore);
  private readonly subjects = inject(SubjectsStore);
  private readonly lookups = inject(EntryLookups);
  private readonly walletAssets = inject(WalletAssetsStore);
  private readonly session = inject(SessionStore);
  private readonly toasts = inject(Toasts);
  private readonly dialogs = inject(Dialogs);

  /** A deposit's terms are read here, never taken from the overview, which may not be loaded yet. */
  private readonly deposit = this.data.subject.kind === 'Deposit';
  private readonly existing = signal<DepositTerms | undefined>(undefined);
  private readonly zone = inject(Wallets).zone();
  private prefillDone = false;
  private asked = 0;
  protected readonly loading = signal(this.deposit);
  protected readonly loadFailure = signal<ApiFailure<ApiError> | null>(null);
  protected readonly ready = computed(() => !this.loading() && this.loadFailure() === null);
  protected readonly editing = computed(() => this.existing() !== undefined);
  protected readonly note = signal<string | null>(null);
  protected readonly maxRates = MaxRates;
  protected readonly maxTaxes = MaxTaxes;
  protected readonly loadHeading = $localize`:@@deposit.termsLoadFailed:Could not load the terms`;

  protected readonly heading = $localize`:@@deposit.termsHeading:Deposit terms`;
  protected readonly pickHint = $localize`:@@deposit.pickHint:The account that holds the money. It becomes the subject's link and cannot be changed while the terms exist.`;
  protected readonly lockedHint = $localize`:@@deposit.lockedHint:The subject's link. It cannot be changed while the terms exist.`;

  private readonly link = this.data.subject.link;
  protected readonly model = signal<TermsModel>({
    ...blankTerms(dayKey(Date.now(), this.zone), '', this.link?.type !== 'Account'),
    account: this.link?.type === 'Account' ? this.link.account : '',
  });
  protected readonly form = termsForm(this.model);

  protected readonly units: readonly { value: TermUnitChoice; label: string }[] = [
    { value: 'Month', label: $localize`:@@deposit.unitMonths:months` },
    { value: 'Day', label: $localize`:@@deposit.unitDays:days` },
    { value: 'None', label: $localize`:@@deposit.noTerm:No term` },
  ];
  protected readonly destinations: readonly SegmentOption<'Capitalize' | 'Payout'>[] = [
    { value: 'Capitalize', label: $localize`:@@deposit.optCapitalize:Capitalize` },
    { value: 'Payout', label: $localize`:@@deposit.optPayout:Pay out to an account` },
  ];
  protected readonly destinationLabel = $localize`:@@deposit.interest:Interest`;

  /** The deposit account: the subject's link, or (without one) any active asset account no other deposit uses. */
  private readonly takenAccounts = computed(
    () =>
      new Set(
        this.deposits
          .list()
          .filter((d) => d.subject.id !== this.data.subject.id)
          .map((d) => d.terms.account),
      ),
  );
  protected readonly accountChoices = computed<Choice[]>(() =>
    this.lookups
      .ordered(this.lookups.accounts())
      .filter((a) => a.isActive && !a.role && a.type === 'Asset' && !this.takenAccounts().has(a.id))
      .map((a) => ({ id: a.id, label: this.lookups.pathOfAccount(a) })),
  );
  protected readonly accountName = computed(() => {
    const account = this.model().account;
    return account ? this.lookups.pathOf(account as AccountId) : '';
  });

  private readonly depositAccount = computed<AccountView | undefined>(() => {
    return this.lookups.index().get(this.model().account as AccountId);
  });

  /** The assets the deposit account takes (any active wallet asset without a restriction); the kept one stays choosable. */
  protected readonly assetChoices = computed<Choice[]>(() => {
    const supported = this.depositAccount()?.supportedAssets ?? [];
    const kept = this.existing()?.asset;
    return this.walletAssets
      .list()
      .filter(
        (w) =>
          w.asset.id === kept ||
          (w.isActive && w.asset.isActive && (!supported.length || supported.includes(w.asset.id))),
      )
      .map((w) => ({
        id: w.asset.id,
        label: `${w.asset.ticker} · ${w.displayName || w.asset.name}`,
      }));
  });

  protected readonly payoutChoices = computed<Choice[]>(() => {
    const m = this.model();
    const deposit = this.depositAccount()?.id;
    return this.lookups
      .ordered(this.lookups.accounts())
      .filter(
        (a) =>
          a.isActive &&
          !a.role &&
          a.type === 'Asset' &&
          a.id !== deposit &&
          (!a.supportedAssets.length || a.supportedAssets.includes(m.asset as never)),
      )
      .map((a) => ({ id: a.id, label: this.lookups.pathOfAccount(a) }));
  });
  protected readonly incomeChoices = computed<Choice[]>(() => this.categories('Income'));
  protected readonly expenseChoices = computed<Choice[]>(() => this.categories('Expense'));

  constructor() {
    const wallet = this.session.session()?.walletId ?? null;
    this.lookups.enter(wallet);
    this.walletAssets.enter(wallet);
    effect(() => {
      const choices = this.assetChoices();
      const current = this.model().asset;
      if (this.loading()) return;
      if (choices.length && !choices.some((c) => c.id === current))
        untracked(() => this.model.update((m) => ({ ...m, asset: choices[0]?.id ?? '' })));
    });
    effect(() => {
      if (this.deposit || this.prefillDone || this.deposits.status() !== 'ready') return;
      const latest = this.deposits.latest();
      untracked(() => {
        this.prefillDone = true;
        if (!latest) return;
        const name = latest.subject.name;
        this.model.update((m) =>
          m.taxes.length || m.incomeAccount ? m : prefilled(m, latest.terms),
        );
        this.note.set(
          $localize`:@@deposit.prefilled:Taxes, income category and day basis are taken from the deposit “${name}:name:”.`,
        );
      });
    });
    if (this.deposit) void this.loadTerms();
  }

  protected async loadTerms(): Promise<void> {
    const turn = ++this.asked;
    this.loading.set(true);
    this.loadFailure.set(null);
    const r = await this.deposits.terms(this.data.subject.id);
    if (turn !== this.asked) return;
    if (r.ok) {
      this.existing.set(r.value);
      this.model.set(modelOfTerms(r.value));
    } else if (r.failure.kind === 'api' && leaving.includes(r.failure.body.error)) {
      this.ref.close();
      this.toasts.show('err', $localize`:@@deposit.termsLoadFailed:Could not load the terms`);
      void this.subjects.reload();
      void this.deposits.reload();
    } else {
      this.loadFailure.set(r.failure);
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

  protected addRate(): void {
    this.model.update((m) =>
      m.rates.length >= MaxRates ? m : { ...m, rates: [...m.rates, { from: '', rate: '' }] },
    );
  }

  protected removeRate(index: number): void {
    this.model.update((m) => ({ ...m, rates: m.rates.filter((_, i) => i !== index) }));
  }

  protected addTax(): void {
    this.model.update((m) =>
      m.taxes.length >= MaxTaxes
        ? m
        : { ...m, taxes: [...m.taxes, { name: '', rate: '', account: '' }] },
    );
  }

  protected removeTax(index: number): void {
    this.model.update((m) => ({ ...m, taxes: m.taxes.filter((_, i) => i !== index) }));
  }

  protected formError(): string | null {
    return this.form().errors()[0]?.message ?? null;
  }

  protected rateLabel(kind: 'from' | 'rate', n: number): string {
    return kind === 'from'
      ? $localize`:@@deposit.rateFromN:Rate ${n}:n: starts`
      : $localize`:@@deposit.rateValueN:Rate ${n}:n:`;
  }

  protected taxLabel(kind: 'name' | 'rate' | 'account' | 'remove', n: number): string {
    switch (kind) {
      case 'name':
        return $localize`:@@deposit.taxNameN:Tax ${n}:n: name`;
      case 'rate':
        return $localize`:@@deposit.taxRateN:Tax ${n}:n: rate`;
      case 'account':
        return $localize`:@@deposit.taxCategoryN:Tax ${n}:n: category`;
      case 'remove':
        return $localize`:@@deposit.taxRemoveN:Remove tax ${n}:n:`;
    }
  }

  protected rateRemoveLabel(n: number): string {
    return $localize`:@@deposit.rateRemoveN:Remove rate ${n}:n:`;
  }

  /** Where a server field name (`rates[0].rate`, `taxes[1].account`, `payoutAccount`) lands in the form. */
  private target(field: string): FieldTree<unknown> | undefined {
    const f = this.form;
    const row = /^(rates|taxes)\[(\d+)\]\.(\w+)$/.exec(field);
    if (row) {
      const rows = (row[1] === 'rates' ? f.rates : f.taxes) as unknown as Record<
        string,
        Record<string, FieldTree<unknown>> | undefined
      >;
      return rows[row[2] ?? '']?.[row[3] ?? ''];
    }
    const named: Record<string, FieldTree<unknown>> = {
      account: f.account,
      asset: f.asset,
      openedOn: f.openedOn,
      term: f.termCount,
      'term.count': f.termCount,
      'term.unit': f.termCount,
      autoRenew: f.autoRenew,
      dayCount: f.dayCount,
      interestPeriod: f.interestPeriod,
      interestTo: f.interestTo,
      payoutAccount: f.payoutAccount,
      incomeAccount: f.incomeAccount,
    };
    return named[field];
  }

  private failed(failure: ApiFailure<SetDepositTermsError>) {
    if (failure.kind === 'api' && failure.body.error === 'DepositRecordedPeriodsMoved') {
      const dates = (failure.body.details as DepositRecordedPeriodsMoved).dates
        .map(shortDate)
        .join(', ');
      const text = errorMessages.DepositRecordedPeriodsMoved;
      return [
        {
          kind: 'server',
          message: $localize`:@@deposit.periodsMoved:${text}:text: Recorded periods ending on: ${dates}:dates:.`,
        },
      ];
    }
    const m = this.model();
    const names = [
      ...['openedOn', 'asset', 'term', 'term.count', 'term.unit', 'autoRenew', 'dayCount'],
      ...['interestPeriod', 'interestTo', 'payoutAccount', 'incomeAccount'],
      ...m.rates.flatMap((_, i) => [`rates[${i}].from`, `rates[${i}].rate`]),
      ...m.taxes.flatMap((_, i) => [`taxes[${i}].name`, `taxes[${i}].rate`, `taxes[${i}].account`]),
    ];
    const fields: Record<string, FieldTree<unknown>> = {};
    for (const name of names) {
      const target = this.target(name);
      if (target) fields[name] = target;
    }
    const referenced =
      failure.kind === 'api' && failure.body.error === 'DepositReferenceInvalid'
        ? this.target((failure.body.details as DepositReferenceInvalid).field)
        : undefined;
    return serverErrors(failure, {
      codes: {
        ...(referenced ? { DepositReferenceInvalid: referenced } : {}),
        ...(m.pickAccount ? { DepositAccountInvalid: this.form.account } : {}),
      },
      fields,
    });
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.ready()) return;
    await submit(this.form, async () => {
      const m = this.model();
      const subject = this.data.subject;
      if (m.pickAccount) {
        const linked = await this.subjects.update(subject.id, {
          name: subject.name,
          link: { type: 'Account', account: m.account as AccountId },
          tags: subject.tags.map((t) => ({ key: t.key, value: t.value })),
        });
        if (!linked.ok) {
          return serverErrors(linked.failure, {
            codes: { SubjectLinkNotFound: this.form.account, SubjectLinkLocked: this.form.account },
          });
        }
        const link = linked.value.link;
        this.model.update((x) => ({
          ...x,
          pickAccount: false,
          account: link?.type === 'Account' ? link.account : x.account,
        }));
      }
      const r = await this.deposits.set(subject.id, termsBody(this.model()));
      if (!r.ok) {
        const code = r.failure.kind === 'api' ? r.failure.body.error : '';
        if (leaving.includes(code)) {
          this.ref.close();
          this.toasts.show('err', $localize`:@@deposit.saveFailed:Could not save the terms`);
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
        $localize`:@@deposit.saved:Deposit terms saved`,
        $localize`:@@subject.quoted:“${name}:name:”`,
      );
      return undefined;
    });
  }

  protected confirmRemove(): void {
    this.dialogs
      .open<boolean, RemoveTermsData>(RemoveTermsDialog, { name: this.data.subject.name })
      .closed.subscribe((yes) => {
        if (yes) void this.remove();
      });
  }

  private async remove(): Promise<void> {
    const subject = this.data.subject;
    const r = await this.deposits.remove(subject.id);
    if (!r.ok) {
      this.toasts.show('err', $localize`:@@deposit.removeFailed:Could not remove the terms`);
      void this.deposits.reload();
      return;
    }
    void this.subjects.reload();
    this.ref.close();
    const name = subject.name;
    this.toasts.show(
      'ok',
      $localize`:@@deposit.removed:Deposit terms removed`,
      $localize`:@@subject.quoted:“${name}:name:”`,
    );
  }
}
