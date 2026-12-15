import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';

import type { AccountId, ApiError, AssetId, ReportRow, SubjectView } from '../../../api/generated';
import { EntityIcon } from '../../../ui/entity-icon/entity-icon';
import { SubjectsApi } from '../../../api/generated';
import { SessionStore } from '../../../core/auth/session';
import { DepositsStore } from '../../../core/deposits/deposits-store';
import { HoldingsStore } from '../../../core/holdings/holdings-store';
import { EntriesStore } from '../../../core/entries/entries-store';
import { EntryLookups } from '../../../core/entries/entry-lookups';
import { Wallets } from '../../../core/wallet/wallets';
import { FOLDER_KIND, FoldersStore } from '../../../core/folders/folders-store';
import type { ApiFailure } from '../../../core/http/api-failure';
import { request } from '../../../core/http/api-result';
import { PageTitle } from '../../../core/page/page-title';
import { toSubjectId } from '../../../core/subjects/subject-ids';
import { watchPhone } from '../../../core/page/breakpoints';
import { SubjectsStore } from '../../../core/subjects/subjects-store';
import { WalletAssetsStore } from '../../../core/wallet-assets/wallet-assets-store';
import { Amount } from '../../../ui/amount/amount';
import { Button } from '../../../ui/button/button';
import { Chip } from '../../../ui/chip/chip';
import { Dialogs } from '../../../ui/dialog/dialog';
import { Icon } from '../../../ui/icon/icon';
import { Segmented, type SegmentOption } from '../../../ui/segmented/segmented';
import { Select } from '../../../ui/field/field';
import { Empty, ErrorState, SkeletonRows } from '../../../ui/states/states';
import { Tag } from '../../../ui/tag/tag';
import { TagRoute } from '../../../core/tags/tag-route';
import { linkLabel, paysOut } from './subject-labels';
import { SubjectDialog, type SubjectDialogData } from './subject-dialog';
import {
  type CategoryPeriod,
  type CategoryTable,
  type MovementTable,
  byCategory,
  movements,
  summary,
  toneOf,
} from './subject-report';
import { subjectsTree } from './subject-tree';
import { DepositSection } from './deposit/deposit-section';
import { HoldingSection } from './holding/holding-section';
import { PayoutDialog, type PayoutDialogData } from './holding/payout-dialog';
import { TermsDialog, type TermsDialogData } from './deposit/terms-dialog';

type Mode = 'current' | 'year' | 'all';

const YearsBack = 15;

/** The month or year a report period starts on, as a word: «Лютий» or «2026». */
export function periodLabel(period: string, mode: 'Month' | 'Year'): string {
  const [y, m] = period.split('-').map(Number);
  if (mode === 'Year') return String(y);
  const text = new Intl.DateTimeFormat('uk-UA', { timeZone: 'UTC', month: 'long' }).format(
    Date.UTC(y ?? 0, (m ?? 1) - 1, 1),
  );
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** One subject: its link, a period choice, the result per asset, the period × category table and the movements on accounts. */
@Component({
  selector: 'ws-subject-page',
  imports: [
    EntityIcon,
    Amount,
    Button,
    Chip,
    DepositSection,
    Empty,
    HoldingSection,
    ErrorState,
    Icon,
    RouterLink,
    Segmented,
    Select,
    SkeletonRows,
    Tag,
  ],
  providers: [{ provide: FOLDER_KIND, useValue: 'Subjects' }, FoldersStore],
  templateUrl: './subject-page.html',
})
export class SubjectPage {
  readonly subjectId = input.required({ transform: toSubjectId });

  private readonly api = inject(SubjectsApi);
  private readonly subjects = inject(SubjectsStore);
  private readonly folders = inject(FoldersStore);
  protected readonly lookups = inject(EntryLookups);
  private readonly walletAssets = inject(WalletAssetsStore);
  protected readonly deposits = inject(DepositsStore);
  protected readonly holdings = inject(HoldingsStore);
  private readonly entries = inject(EntriesStore);
  private readonly session = inject(SessionStore);
  private readonly pageTitle = inject(PageTitle);
  private readonly dialogs = inject(Dialogs);
  private readonly tagRoute = inject(TagRoute);

  private readonly wallets = inject(Wallets);
  private readonly zone = this.wallets.zone;
  private readonly thisYear = Number(
    new Intl.DateTimeFormat('en', { timeZone: this.zone(), year: 'numeric' }).format(Date.now()),
  );

  protected readonly mode = signal<Mode>('current');
  protected readonly year = signal(this.thisYear - 1);
  protected readonly modes: readonly SegmentOption<Mode>[] = [
    { value: 'current', label: $localize`:@@subject.periodThisYear:This year` },
    { value: 'year', label: $localize`:@@subject.periodYear:Year…` },
    { value: 'all', label: $localize`:@@subject.periodAll:All time` },
  ];
  protected readonly years = Array.from({ length: YearsBack }, (_, i) => this.thisYear - i);

  protected readonly rows = signal<readonly ReportRow[] | null>(null);
  protected readonly reportFailure = signal<ApiFailure<ApiError> | null>(null);
  private asked = 0;
  private shown = '';

  protected readonly phone = watchPhone();

  protected readonly subject = computed<SubjectView | undefined>(() =>
    this.subjects.of(this.subjectId()),
  );
  protected readonly ready = computed(
    () =>
      this.subjects.status() === 'ready' &&
      this.lookups.status() === 'ready' &&
      this.walletAssets.status() === 'ready' &&
      this.folders.status() === 'ready',
  );
  protected readonly lookupFailure = computed(() => {
    const failed = [this.subjects, this.lookups, this.walletAssets, this.folders].find(
      (s) => s.status() === 'failed',
    );
    return failed?.failure() ?? null;
  });

  /** The unit of the rows asked for: months within a year, years for all time. */
  protected readonly unit = computed<'Month' | 'Year'>(() =>
    this.mode() === 'all' ? 'Year' : 'Month',
  );
  protected readonly range = computed(() => {
    const mode = this.mode();
    if (mode === 'all') return null;
    const year = mode === 'current' ? this.thisYear : this.year();
    return { from: `${year}-01-01`, to: `${year}-12-31` };
  });
  protected readonly rangeText = computed(() => {
    const zone = this.zone();
    const year = this.mode() === 'current' ? this.thisYear : this.year();
    return this.mode() === 'all'
      ? $localize`:@@subject.byYears:by years · ${zone}:zone:`
      : $localize`:@@subject.byMonths:${year}:year: · by months · ${zone}:zone:`;
  });
  protected readonly tableHeading = computed(() =>
    this.unit() === 'Month'
      ? $localize`:@@subject.tableMonths:By months`
      : $localize`:@@subject.tableYears:By years`,
  );
  protected readonly periodHeading = computed(() =>
    this.unit() === 'Month'
      ? $localize`:@@subject.periodMonth:Month`
      : $localize`:@@subject.periodYearColumn:Year`,
  );

  private readonly order = computed(
    () => new Map(this.walletAssets.list().map((w, i) => [w.asset.id, i] as const)),
  );
  protected readonly summaries = computed(() =>
    summary(this.rows() ?? [], this.lookups.index(), this.order()),
  );
  protected readonly tables = computed<CategoryTable[]>(() =>
    byCategory(this.rows() ?? [], this.lookups.index(), this.order()),
  );
  protected readonly moves = computed<MovementTable | null>(() =>
    movements(this.rows() ?? [], this.lookups.index(), this.order()),
  );

  protected readonly path = computed(() => {
    const folder = this.subject()?.folder;
    return folder ? this.folders.tree().path(folder) : '';
  });
  protected readonly about = computed(() => {
    const s = this.subject();
    if (!s) return '';
    const link = this.linkText(s);
    return [this.path(), link].filter(Boolean).join(' · ');
  });

  constructor() {
    effect(() => {
      const wallet = this.session.session()?.walletId ?? null;
      untracked(() => {
        this.subjects.enter(wallet);
        this.lookups.enter(wallet);
        this.walletAssets.enter(wallet);
        this.folders.enter(wallet);
        this.deposits.enter(wallet);
        this.holdings.enter(wallet);
      });
    });
    effect(() => {
      const id = this.subjectId();
      const unit = this.unit();
      const range = this.range();
      this.entries.written();
      this.session.session();
      untracked(() => {
        const key = `${id}/${unit}/${range?.from ?? ''}`;
        const quiet = key === this.shown;
        this.shown = key;
        void this.load(quiet);
      });
    });
    effect(() => {
      this.pageTitle.navigations();
      const name = this.subject()?.name;
      if (name) untracked(() => this.pageTitle.set(name));
    });
  }

  protected readonly asset = (id: AssetId) => this.lookups.assetOf(id);

  protected linkText(s: SubjectView): string {
    return linkLabel(
      s.link,
      (id) => this.walletAssets.of(id)?.asset.ticker ?? id,
      (id) => this.lookups.nameOf(id),
    );
  }

  protected label(period: string): string {
    return periodLabel(period, this.unit());
  }

  protected accountName(id: AccountId): string {
    return this.lookups.nameOf(id);
  }

  protected tone = toneOf;

  /** The categories a period has amounts in, income first. */
  protected cellsOf(
    table: CategoryTable,
    period: CategoryPeriod,
  ): { account: AccountId; value: string }[] {
    return [...table.income, ...table.expense].flatMap((account) => {
      const value = period.cells.get(account);
      return value === undefined ? [] : [{ account, value }];
    });
  }

  protected ticker(id: AssetId): string {
    return this.lookups.assetOf(id).ticker;
  }

  /** A column of the movements table: the account, with its asset when the account shows up in several. */
  protected columnName(column: { account: AccountId; asset: AssetId }): string {
    const several =
      (this.moves()?.columns ?? []).filter((c) => c.account === column.account).length > 1;
    const name = this.lookups.nameOf(column.account);
    return several ? `${name} · ${this.ticker(column.asset)}` : name;
  }

  protected setYear(value: string): void {
    this.year.set(Number(value));
  }

  protected tagLabel(tag: { readonly key: string; readonly value: string }): string {
    const text = `${tag.key}=${tag.value}`;
    return $localize`:@@subject.tagFilterLabel:Subjects with the tag ${text}:tag:`;
  }

  protected applyTag(tag: { readonly key: string; readonly value: string }): void {
    this.tagRoute.open(['/subjects'], { key: tag.key, value: tag.value });
  }

  protected edit(subject: SubjectView): void {
    const tree = subjectsTree(
      this.folders.tree(),
      this.subjects.list(),
      true,
      (s) => this.linkText(s),
      {
        depositOf: (s) => this.deposits.of(s.id),
        holdingOf: (s) => this.holdings.of(s.id),
        paysOut: (s) => this.payable(s),
      },
    );
    const data: SubjectDialogData = {
      mode: 'edit',
      store: this.subjects,
      folders: this.folders,
      tree,
      subject,
    };
    this.dialogs.open<SubjectView, SubjectDialogData>(SubjectDialog, data);
  }

  /** Whether the subject is linked to a bond, fund or stock of the wallet: it can have payout settings, and no deposit terms. */
  protected payable(subject: SubjectView): boolean {
    return paysOut(subject, (id) => this.walletAssets.of(id)?.asset.type);
  }

  protected openPayout(subject: SubjectView): void {
    this.dialogs.open<unknown, PayoutDialogData>(PayoutDialog, { subject });
  }

  protected openTerms(subject: SubjectView): void {
    this.dialogs.open<unknown, TermsDialogData>(TermsDialog, { subject });
  }

  protected retry(): void {
    void this.subjects.load();
    void this.lookups.load();
    void this.walletAssets.load();
    void this.folders.load();
    void this.deposits.load();
    void this.holdings.load();
    void this.load(false);
  }

  private async load(quiet: boolean): Promise<void> {
    const turn = ++this.asked;
    const id = this.subjectId();
    const range = this.range();
    if (!quiet) this.rows.set(null);
    this.reportFailure.set(null);
    const r = await request(
      this.api.getSubjectReport(id, {
        period: this.unit(),
        ...(range ?? {}),
      }),
    );
    if (turn !== this.asked) return;
    if (r.ok) this.rows.set(r.value.rows);
    else this.reportFailure.set(r.failure);
  }
}
