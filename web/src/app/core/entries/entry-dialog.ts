import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { type FieldTree, FormField, submit } from '@angular/forms/signals';

import type {
  AccountId,
  AccountView,
  ApiError,
  AssetId,
  EntryId,
  EntryView,
  PostingBody,
  SubjectId,
} from '../../api/generated';
import { Button, IconButton } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../ui/dialog/dialog';
import { Field, Input, Select } from '../../ui/field/field';
import { Icon } from '../../ui/icon/icon';
import { type TabOption, Tabs } from '../../ui/tabs/tabs';
import { TagInput } from '../../ui/tag-input/tag-input';
import { Toasts } from '../../ui/toast/toast';
import { SessionStore } from '../auth/session';
import { type ErrorTargets, serverErrors } from '../errors/server-errors';
import { formatAmount } from '../format/amount';
import type { ApiFailure } from '../http/api-failure';
import type { ApiResult } from '../http/api-result';
import { SubjectsStore } from '../subjects/subjects-store';
import { TagsStore } from '../tags/tags-store';
import { Wallets } from '../wallet/wallets';
import { WalletAssetsStore } from '../wallet-assets/wallet-assets-store';
import { AssetSwitch } from './asset-switch';
import { BalancesStore } from './balances-store';
import { negateAmount, sameAmount, signOf } from './decimal';
import { EntriesStore } from './entries-store';
import {
  type AssetOption,
  type EntryModel,
  type EntryTab,
  allowedAssets,
  amountOf,
  blankLine,
  blankModel,
  completionModel,
  entryForm,
  formBody,
  headerOf,
  modelOf,
  valuesOf,
} from './entry-form';
import { entryFailureToast, kindName } from './entry-labels';
import { EntryLookups } from './entry-lookups';
import {
  type Sum,
  completionOf,
  formOf,
  isBalanced,
  isHolding,
  postingsOf,
  sums,
} from './entry-shape';

/** `create` (with an account preselected, e.g. from its page) or `edit` of an entry; the dialog closes with the saved entry. */
export type EntryDialogData =
  | { readonly mode: 'create'; readonly account?: AccountId }
  | { readonly mode: 'edit'; readonly entry: EntryView };

interface Choice {
  readonly id: string;
  readonly label: string;
}

const MaxLines = 100;

const simpleTabs: readonly EntryTab[] = ['Spending', 'Income', 'Transfer', 'Exchange'];

/** The entry dialog: the four simple forms and the advanced one with its postings. */
@Component({
  selector: 'ws-entry-dialog',
  imports: [
    AssetSwitch,
    Button,
    DialogLayout,
    Field,
    FormField,
    Icon,
    IconButton,
    Input,
    NgTemplateOutlet,
    Select,
    Tabs,
    TagInput,
  ],
  providers: [TagsStore],
  templateUrl: './entry-dialog.html',
})
export class EntryDialog {
  protected readonly ref = inject<DialogRef<EntryView>>(DialogRef);
  protected readonly data = inject<EntryDialogData>(DIALOG_DATA);
  private readonly session = inject(SessionStore);
  private readonly toasts = inject(Toasts);
  protected readonly lookups = inject(EntryLookups);
  private readonly walletAssets = inject(WalletAssetsStore);
  private readonly balances = inject(BalancesStore);
  private readonly entries = inject(EntriesStore);
  private readonly subjects = inject(SubjectsStore);
  protected readonly tags = inject(TagsStore);

  private readonly editing = signal<EntryView | null>(
    this.data.mode === 'edit' ? this.data.entry : null,
  );
  /** The wallet's zone, in which the entry's time is shown and taken. */
  protected readonly zone = inject(Wallets).zone();
  protected readonly version = computed(() => this.editing()?.version ?? null);
  /** The version the server holds after a conflict; shown in the banner until the next save. */
  protected readonly conflict = signal<number | null>(null);

  /** Set once the accounts are known: the entry being edited is on `Unsorted` and its known side is filled in. */
  private readonly completing = signal(false);

  protected readonly heading = computed(() =>
    this.data.mode === 'create'
      ? $localize`:@@entry.new:New entry`
      : this.completing()
        ? $localize`:@@entry.completeHeading:Complete the entry`
        : $localize`:@@entry.editHeading:Edit entry`,
  );

  /** False until the accounts are known: the first tab and the form's values depend on them. */
  protected readonly initialised = signal(false);
  protected readonly tab = signal<EntryTab>('Spending');
  private advancedAtStart = false;
  protected readonly model = signal<EntryModel>(blankModel(this.zone, new Date().toISOString()));
  private lastDerived = JSON.stringify(this.model().lines);

  protected readonly tabs: readonly TabOption<EntryTab>[] = [
    { value: 'Spending', label: $localize`:@@entry.tab.Spending:Spending` },
    { value: 'Income', label: $localize`:@@entry.tab.Income:Income` },
    { value: 'Transfer', label: $localize`:@@entry.tab.Transfer:Transfer` },
    { value: 'Exchange', label: $localize`:@@entry.tab.Exchange:Exchange` },
    { value: 'Advanced', label: $localize`:@@entry.tab.Advanced:Advanced` },
  ];
  protected readonly maxLines = MaxLines;
  protected readonly fromLabel = $localize`:@@entry.from:From account`;
  protected readonly toLabel = $localize`:@@entry.to:To account`;

  /** The assets the entry being edited already has: they stay choosable even when disabled or dropped from an account. */
  private readonly original = new Set<string>(
    this.data.mode === 'edit' ? this.data.entry.postings.map((p) => p.asset) : [],
  );

  /** The subjects the entry being edited already has: they stay choosable even when retired since. */
  private readonly originalSubjects = new Set<string>(
    this.data.mode === 'edit'
      ? this.data.entry.postings.flatMap((p) => (p.subject ? [p.subject] : []))
      : [],
  );

  private readonly enabled = computed(() => this.walletAssets.active());

  /** The amounts the entry being edited already has, per asset: an older amount finer than its asset stays editable. */
  private readonly originalAmounts =
    this.data.mode === 'edit'
      ? this.data.entry.postings.map((p) => ({ asset: p.asset as string, amount: p.amount }))
      : [];

  protected readonly form = entryForm(this.model, this.tab, {
    scaleOf: (asset) => this.walletAssets.of(asset as AssetId)?.asset.scale ?? undefined,
    originalOf: (asset, text) => {
      const typed = amountOf(text, true);
      if (typed === null) return null;
      const same = this.originalAmounts.find(
        (o) =>
          o.asset === asset &&
          (sameAmount(o.amount, typed) || sameAmount(o.amount, negateAmount(typed))),
      );
      return same ? typed : null;
    },
  });

  /** The active subjects, plus a retired one already on the entry or chosen now. */
  protected readonly subjectChoices = computed<Choice[]>(() => {
    const m = this.model();
    const chosen = new Set([m.subject, ...m.lines.map((l) => l.subject)]);
    return this.subjects
      .list()
      .filter((s) => s.isActive || this.originalSubjects.has(s.id) || chosen.has(s.id))
      .map((s) => ({
        id: s.id,
        label: s.isActive ? s.name : $localize`:@@entry.subjectArchived:${s.name}:name: (archived)`,
      }));
  });

  protected readonly subjectHint = computed(() =>
    this.tab() === 'Transfer' || this.tab() === 'Exchange'
      ? $localize`:@@entry.subjectHintBoth:Goes on both accounts and the fee, not on the conversion.`
      : $localize`:@@entry.subjectHint:The posting on the category goes into the result of the subject.`,
  );

  // ---- Pickers ----

  private readonly selected = computed(() => {
    const m = this.model();
    return new Set<string>([
      m.account,
      m.category,
      m.from,
      m.to,
      m.fromAccount,
      m.toAccount,
      m.feeCategory,
      ...m.lines.map((l) => l.account),
    ]);
  });

  private choices(filter: (a: AccountView) => boolean): Choice[] {
    const selected = this.selected();
    const list = this.lookups
      .ordered(this.lookups.accounts())
      .filter((a) => filter(a) && (a.isActive || selected.has(a.id)));
    return list.map((a) => ({ id: a.id, label: this.label(a) }));
  }

  protected readonly holdings = computed(() => this.choices(isHolding));
  protected readonly expenses = computed(() =>
    this.choices((a) => !a.role && a.type === 'Expense'),
  );
  protected readonly incomes = computed(() => this.choices((a) => !a.role && a.type === 'Income'));
  protected readonly everything = computed(() => {
    const rank = (a: AccountView) =>
      a.role ? 3 : a.type === 'Expense' ? 2 : a.type === 'Income' ? 1 : 0;
    const all = this.lookups.accounts();
    const ordered = [0, 1, 2, 3].flatMap((r) =>
      this.lookups.ordered(all.filter((a) => rank(a) === r)),
    );
    const selected = this.selected();
    return ordered
      .filter((a) => a.isActive || selected.has(a.id))
      .map((a) => ({ id: a.id, label: this.label(a) }));
  });

  private label(a: AccountView): string {
    const shown = (this.balances.byAccount().get(a.id) ?? [])
      .map((b) => this.money(b.amount, b.asset))
      .join(' · ');
    const path = this.lookups.pathOfAccount(a);
    return shown && isHolding(a) ? `${path} · ${shown}` : path;
  }

  private account(id: string): AccountView | undefined {
    return this.lookups.index().get(id as AccountId);
  }

  /** The asset choices for postings on these accounts, plus the one already chosen (an asset since disabled stays shown). */
  private assetChoices(accounts: readonly string[], current: string): AssetOption[] {
    const options = allowedAssets(
      accounts.map((id) => this.account(id)),
      this.enabled(),
    );
    if (!current || options.some((o) => o.id === current) || !this.original.has(current))
      return options;
    const known = this.walletAssets.of(current as AssetId);
    return [
      ...options,
      {
        id: current as AssetId,
        ticker: known?.asset.ticker ?? current,
        name: known?.displayName ?? known?.asset.name ?? '',
      },
    ];
  }

  protected readonly simpleAssets = computed(() => {
    const m = this.model();
    return this.tab() === 'Transfer'
      ? this.assetChoices([m.from, m.to], m.asset)
      : this.assetChoices([m.account, m.category], m.asset);
  });
  protected readonly fromAssets = computed(() => {
    const m = this.model();
    return this.assetChoices([m.fromAccount], m.fromAsset);
  });
  protected readonly toAssets = computed(() => {
    const m = this.model();
    return this.assetChoices([m.toAccount], m.toAsset);
  });
  protected readonly lineAssets = computed(() => {
    const m = this.model();
    return m.lines.map((l) => this.assetChoices([l.account], l.asset));
  });

  protected readonly feeTicker = computed(() => {
    const m = this.model();
    const asset = this.tab() === 'Exchange' ? m.fromAsset : m.asset;
    return this.walletAssets.of(asset as AssetId)?.asset.ticker ?? '';
  });

  protected readonly feeFrom = computed(() => {
    const m = this.model();
    return this.lookups.nameOf((this.tab() === 'Exchange' ? m.fromAccount : m.from) as AccountId);
  });

  protected readonly feeHint = computed(() => {
    const account = this.feeFrom();
    const ticker = this.feeTicker();
    return $localize`:@@entry.feeHint:Charged from ${account}:account: on top of the amount, in ${ticker}:ticker:.`;
  });

  // ---- Exchange preview and advanced sums ----

  protected readonly preview = computed(() => {
    const values = valuesOf(this.model(), 'Exchange');
    const conversion = this.lookups.accounts().find((a) => a.role === 'Conversion')?.id;
    if (this.tab() !== 'Exchange' || !values || !conversion) return [];
    return postingsOf(values, conversion).map((p) => ({
      name: this.lookups.nameOf(p.account),
      amount: this.money(p.amount, p.asset, true),
    }));
  });

  protected readonly sums = computed<Sum[]>(() =>
    sums(
      this.model().lines.map((l) => ({
        asset: l.asset as AssetId,
        amount: amountOf(l.amount, true),
      })),
    ),
  );

  /** Whether the advanced postings can be saved: two or more, each filled in, and every asset's sum zero. */
  protected readonly balanced = computed(() => {
    const lines = this.model().lines;
    return (
      lines.length >= 2 &&
      lines.every((l) => l.account && l.asset && amountOf(l.amount, true) !== null) &&
      isBalanced(this.sums())
    );
  });

  protected readonly canSave = computed(
    () => this.initialised() && (this.tab() !== 'Advanced' || this.balanced()),
  );

  constructor() {
    void this.tags.load(['Entry', 'Posting']);
    const wallet = this.session.session()?.walletId ?? null;
    this.lookups.enter(wallet);
    this.balances.enter(wallet);
    this.walletAssets.enter(wallet);
    this.subjects.enter(wallet);
    if (this.subjects.status() === 'ready') void this.subjects.reload();
    if (this.lookups.status() !== 'loading') this.begin();
    effect(() => {
      const known = this.lookups.status() !== 'loading';
      if (known && !untracked(() => this.initialised())) untracked(() => this.begin());
    });
    // An asset that the chosen account does not offer is replaced by its first one.
    effect(() => {
      const m = this.model();
      untracked(() => this.correctAssets(m));
    });
  }

  /** Chooses the first tab and fills the form, once the accounts are known. */
  private begin(): void {
    this.completing.set(this.completion() !== null);
    this.tab.set(this.firstTab());
    this.advancedAtStart = this.tab() === 'Advanced';
    this.model.set(this.firstModel());
    this.lastDerived = JSON.stringify(this.model().lines);
    this.initialised.set(true);
  }

  /** A new entry from an account's page: a category fills the category of its tab, a system account goes to the advanced form. */
  private preselected(): AccountView | undefined {
    return this.data.mode === 'create' && this.data.account
      ? this.lookups.index().get(this.data.account)
      : undefined;
  }

  /** An entry on `Unsorted` that no simple form fits yet, but whose known side can fill one. */
  private completion() {
    if (this.data.mode !== 'edit') return null;
    const index = this.lookups.index();
    return formOf(this.data.entry, index) ? null : completionOf(this.data.entry, index);
  }

  private firstTab(): EntryTab {
    if (this.data.mode === 'create') {
      const a = this.preselected();
      return a?.role ? 'Advanced' : a?.type === 'Income' ? 'Income' : 'Spending';
    }
    const values = formOf(this.data.entry, this.lookups.index());
    const completion = this.completion();
    if (completion) return completion.direction === 'out' ? 'Spending' : 'Income';
    return values ? values.kind : 'Advanced';
  }

  private firstModel(): EntryModel {
    const now = new Date().toISOString();
    if (this.data.mode === 'create') {
      const blank = blankModel(this.zone, now, this.data.account);
      const a = this.preselected();
      return a && !a.role && (a.type === 'Income' || a.type === 'Expense')
        ? { ...blank, account: '', category: a.id, from: '', fromAccount: '' }
        : blank;
    }
    const completion = this.completion();
    if (completion) return completionModel(this.data.entry, completion, now, this.zone);
    return modelOf(this.data.entry, formOf(this.data.entry, this.lookups.index()), now, this.zone);
  }

  private correctAssets(m: EntryModel): void {
    const first = (options: readonly AssetOption[], not = ''): string =>
      (options.find((o) => o.id !== not) ?? options[0])?.id ?? '';
    const patch: Partial<EntryModel> = {};
    const fix = (
      options: readonly AssetOption[],
      current: string,
      not = '',
    ): string | undefined => {
      if (options.some((o) => o.id === current)) return undefined;
      const next = first(options, not);
      return next === current ? undefined : next;
    };
    const asset = fix(this.simpleAssets(), m.asset);
    if (asset !== undefined) patch.asset = asset;
    const fromAsset = fix(this.fromAssets(), m.fromAsset);
    if (fromAsset !== undefined) patch.fromAsset = fromAsset;
    const toAsset = fix(this.toAssets(), m.toAsset, fromAsset ?? m.fromAsset);
    if (toAsset !== undefined) patch.toAsset = toAsset;
    const lines = this.lineAssets();
    const fixed = m.lines.map((l, i) => {
      const next = fix(lines[i] ?? [], l.asset);
      return next === undefined ? l : { ...l, asset: next };
    });
    const changed = fixed.some((l, i) => l !== m.lines[i]);
    if (Object.keys(patch).length > 0 || changed)
      this.model.update((cur) => ({ ...cur, ...patch, lines: changed ? fixed : cur.lines }));
  }

  // ---- Actions ----

  protected setTab(next: EntryTab): void {
    const from = this.tab();
    if (next === from) return;
    this.model.update((m) => {
      const patch: Partial<EntryModel> = {};
      if ((from === 'Spending' && next === 'Income') || (from === 'Income' && next === 'Spending'))
        patch.category = '';
      if (next === 'Advanced' && simpleTabs.includes(from) && this.untouchedLines(m)) {
        const values = valuesOf(m, from);
        const conversion = this.lookups.accounts().find((a) => a.role === 'Conversion')?.id;
        if (values && conversion) {
          patch.lines = postingsOf(values, conversion).map((p) => ({
            account: p.account,
            asset: p.asset,
            amount: p.amount.replace('.', ','),
            subject: p.subject ?? '',
            tags: [],
          }));
          this.lastDerived = JSON.stringify(patch.lines);
        }
      }
      return { ...m, ...patch };
    });
    this.tab.set(next);
  }

  private untouchedLines(m: EntryModel): boolean {
    return m.lines.every((l) => l.amount === '') || JSON.stringify(m.lines) === this.lastDerived;
  }

  protected addLine(): void {
    this.model.update((m) =>
      m.lines.length >= MaxLines ? m : { ...m, lines: [...m.lines, blankLine()] },
    );
  }

  protected removeLine(index: number): void {
    this.model.update((m) =>
      m.lines.length <= 2 ? m : { ...m, lines: m.lines.filter((_, i) => i !== index) },
    );
  }

  protected lineLabel(
    what: 'account' | 'asset' | 'amount' | 'subject' | 'tags' | 'remove',
    n: number,
  ): string {
    switch (what) {
      case 'account':
        return $localize`:@@entry.lineAccount:Account, line ${n}:n:`;
      case 'asset':
        return $localize`:@@entry.lineAsset:Asset, line ${n}:n:`;
      case 'amount':
        return $localize`:@@entry.lineAmount:Amount, line ${n}:n:`;
      case 'subject':
        return $localize`:@@entry.lineSubject:Subject, line ${n}:n:`;
      case 'tags':
        return $localize`:@@entry.lineTags:Posting tags, line ${n}:n:`;
      case 'remove':
        return $localize`:@@entry.lineRemove:Remove line ${n}:n:`;
    }
  }

  protected money(amount: string, asset: string, plus = false): string {
    const known = this.walletAssets.of(asset as AssetId)?.asset;
    const shown = formatAmount(amount, known ?? { ticker: asset }).shown;
    return plus && signOf(amount) > 0 ? `+${shown}` : shown;
  }

  protected sumText(s: Sum): string {
    const ticker = this.walletAssets.of(s.asset)?.asset.ticker ?? s.asset;
    if (signOf(s.sum) === 0) return `${ticker} 0`;
    const shown = formatAmount(s.sum, { ticker: '', symbol: '' }).shown.trim();
    return $localize`:@@entry.sumUnbalanced:${ticker}:ticker: ${shown}:sum: — not balanced`;
  }

  protected isBalancedSum(s: Sum): boolean {
    return signOf(s.sum) === 0;
  }

  protected formError(): string | null {
    return this.form().errors()[0]?.message ?? null;
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    this.conflict.set(null);
    await submit(this.form, async () => {
      const m = this.model();
      const tab = this.tab();
      const edited = this.editing();
      const header = headerOf(m, this.zone, edited ? { instant: edited.datetime } : undefined);
      const id = edited?.id;
      const version = edited?.version ?? 0;
      const r = await this.send(tab, m, header, id, version);
      if (r === null) return undefined;
      if (!r.ok) return this.failed(r.failure, tab);
      this.ref.close(r.value);
      const title =
        this.data.mode === 'create'
          ? $localize`:@@entry.created:Entry recorded`
          : $localize`:@@entry.saved:Changes saved`;
      this.toasts.show('ok', title, r.value.description ?? kindName(r.value.kind));
      return undefined;
    });
  }

  private async send(
    tab: EntryTab,
    m: EntryModel,
    header: ReturnType<typeof headerOf>,
    id: EntryId | undefined,
    version: number,
  ): Promise<ApiResult<EntryView, ApiError> | null> {
    if (tab === 'Advanced') {
      const postings: PostingBody[] = m.lines.map((l) => ({
        account: l.account as AccountId,
        asset: l.asset as AssetId,
        amount: amountOf(l.amount, true) ?? '0',
        subject: (l.subject || null) as SubjectId | null,
        tags: l.tags.map((t) => ({ key: t.name, value: t.value })),
      }));
      const kind = this.advancedAtStart ? (this.editing()?.kind ?? null) : null;
      const body = { ...header, kind, postings };
      return id ? this.entries.update(id, { ...body, version }) : this.entries.create(body);
    }
    const values = valuesOf(m, tab);
    if (!values) return null;
    const body = { ...header, form: formBody(values) };
    return id
      ? this.entries.updateSimple(id, { ...body, version })
      : this.entries.createSimple(body);
  }

  /** Field errors by their server names, for the fields the shown tab has. */
  private fieldsOf(tab: EntryTab): Record<string, FieldTree<unknown>> {
    const f = this.form;
    const common = { datetime: f.datetime, description: f.description };
    switch (tab) {
      case 'Spending':
      case 'Income':
        return {
          ...common,
          account: f.account,
          category: f.category,
          asset: f.asset,
          amount: f.amount,
          subject: f.subject,
        };
      case 'Transfer':
        return {
          ...common,
          from: f.from,
          to: f.to,
          asset: f.asset,
          amount: f.amount,
          subject: f.subject,
          'fee.category': f.feeCategory,
          'fee.amount': f.feeAmount,
        };
      case 'Exchange':
        return {
          ...common,
          'from.account': f.fromAccount,
          'from.asset': f.fromAsset,
          'from.amount': f.fromAmount,
          'to.account': f.toAccount,
          'to.asset': f.toAsset,
          'to.amount': f.toAmount,
          subject: f.subject,
          'fee.category': f.feeCategory,
          'fee.amount': f.feeAmount,
        };
      case 'Advanced': {
        const lines = this.model().lines.flatMap((_, i) => {
          const line = f.lines[i];
          return line
            ? [
                [`postings[${i}].account`, line.account],
                [`postings[${i}].asset`, line.asset],
                [`postings[${i}].amount`, line.amount],
                [`postings[${i}].subject`, line.subject],
              ]
            : [];
        });
        return { ...common, ...Object.fromEntries(lines) };
      }
    }
  }

  /** The field that holds this account (and asset) on the shown tab. */
  private holder(
    tab: EntryTab,
    account: string | null,
    asset: string | null,
  ): FieldTree<unknown> | undefined {
    const m = this.model();
    const f = this.form;
    if (tab === 'Advanced') {
      const i = m.lines.findIndex(
        (l) => (account === null || l.account === account) && (asset === null || l.asset === asset),
      );
      const line = f.lines[i];
      return line ? (asset !== null && account === null ? line.asset : line.account) : undefined;
    }
    if (account !== null) {
      const pairs: [string, FieldTree<unknown>][] =
        tab === 'Exchange'
          ? [
              [m.fromAccount, f.fromAccount],
              [m.toAccount, f.toAccount],
              [m.feeCategory, f.feeCategory],
            ]
          : tab === 'Transfer'
            ? [
                [m.from, f.from],
                [m.to, f.to],
                [m.feeCategory, f.feeCategory],
              ]
            : [
                [m.account, f.account],
                [m.category, f.category],
              ];
      return pairs.find(([id]) => id === account)?.[1];
    }
    if (tab === 'Exchange') return m.fromAsset === asset ? f.fromAsset : f.toAsset;
    return f.asset;
  }

  /** The field that holds this subject on the shown tab. */
  private subjectHolder(tab: EntryTab, subject: string): FieldTree<unknown> | undefined {
    if (tab !== 'Advanced') return this.form.subject;
    const i = this.model().lines.findIndex((l) => l.subject === subject);
    return this.form.lines[i]?.subject;
  }

  private failed(failure: ApiFailure<ApiError>, tab: EntryTab) {
    const body = failure.kind === 'api' ? failure.body : null;
    const code = body?.error ?? '';
    const edited = this.editing();
    if (body?.error === 'EntryVersionConflict' && edited) {
      void this.reloadAfterConflict(edited.id);
      return undefined;
    }
    if (body?.error === 'EntryNotFound') {
      this.ref.close();
      entryFailureToast(this.toasts, $localize`:@@entry.saveFailed:Could not save`, failure);
      return undefined;
    }
    const where = (account: string | null, asset: string | null) =>
      this.holder(tab, account, asset);
    const codes: Record<string, FieldTree<unknown> | undefined> = {};
    if (body?.error === 'EntryAccountNotFound' || body?.error === 'EntryAccountRetired')
      codes[code] = where(body.details.account, null);
    if (body?.error === 'EntryAssetNotSupported')
      codes[code] = where(body.details.account, body.details.asset);
    if (body?.error === 'EntryAssetNotEnabled') codes[code] = where(null, body.details.asset);
    if (body?.error === 'EntrySubjectNotFound' || body?.error === 'EntrySubjectRetired')
      codes[code] = this.subjectHolder(tab, body.details.subject);
    if (body?.error === 'EntryFormAccountMismatch')
      codes[code] = this.fieldsOf(tab)[body.details.field];
    const targets: ErrorTargets<ApiError> = {
      codes: Object.fromEntries(
        Object.entries(codes).filter((e): e is [string, FieldTree<unknown>] => !!e[1]),
      ) as ErrorTargets<ApiError>['codes'],
      fields: this.fieldsOf(tab),
    };
    return serverErrors(failure, targets);
  }

  /** Someone saved the entry first: shows what the server holds and says so. */
  private async reloadAfterConflict(id: EntryId): Promise<void> {
    const r = await this.entries.get(id);
    if (!r.ok) {
      this.ref.close();
      entryFailureToast(this.toasts, $localize`:@@entry.saveFailed:Could not save`, r.failure);
      return;
    }
    const values = formOf(r.value, this.lookups.index());
    this.editing.set(r.value);
    this.model.set(modelOf(r.value, values, new Date().toISOString(), this.zone));
    this.tab.set(values ? values.kind : 'Advanced');
    this.lastDerived = JSON.stringify(this.model().lines);
    this.conflict.set(r.value.version);
  }

  protected conflictText(version: number): string {
    return $localize`:@@entry.conflict:Someone changed the entry while you were editing it (now version ${version}:version:). The current data is shown: check it and save again.`;
  }
}
