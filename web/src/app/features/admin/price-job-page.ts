import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';

import {
  AdminApi,
  type ApiError,
  type AssetId,
  type AssetView,
  type MappingView,
  type PriceJobKey,
  type PriceJobView,
  type PriceRunId,
  type PriceRunSummary,
  type PriceRunView,
  type User,
} from '../../api/generated';
import { errorText } from '../../core/errors/error-text';
import type { ApiFailure } from '../../core/http/api-failure';
import { request } from '../../core/http/api-result';
import { PageTitle } from '../../core/page/page-title';
import { Button, IconButton } from '../../ui/button/button';
import { Chip } from '../../ui/chip/chip';
import { Dialogs } from '../../ui/dialog/dialog';
import { Icon } from '../../ui/icon/icon';
import { Pill } from '../../ui/pill/pill';
import { Empty, ErrorState, SkeletonRows } from '../../ui/states/states';
import { Toasts } from '../../ui/toast/toast';
import {
  durationText,
  jobName,
  jobText,
  rangeText,
  statusLook,
  toJobKey,
  whenText,
  type JobText,
} from './price-job-format';
import { PriceMappingDialog, type PriceMappingData } from './price-mapping-dialog';
import {
  PriceMappingRemoveDialog,
  type PriceMappingRemoveData,
} from './price-mapping-remove-dialog';
import { PriceRunDialog, type PriceRunData } from './price-run-dialog';

/** How often a running job's runs are read again, in milliseconds. */
export const pollMs = 5000;

type Load = 'loading' | 'ready' | 'failed';

const summaryOf = ({ problems: _problems, ...summary }: PriceRunView): PriceRunSummary => summary;

/** Administration → one price job: what it does, its run history with problems, and its mapped assets. */
@Component({
  selector: 'ws-price-job-page',
  imports: [
    Button,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    Chip,
    Empty,
    ErrorState,
    Icon,
    IconButton,
    Pill,
    SkeletonRows,
  ],
  templateUrl: './price-job-page.html',
})
export class PriceJobPage {
  readonly job = input.required<PriceJobKey, string>({ transform: toJobKey });

  private readonly api = inject(AdminApi);
  private readonly dialogs = inject(Dialogs);
  private readonly pageTitle = inject(PageTitle);
  private readonly toasts = inject(Toasts);

  protected readonly view = signal<PriceJobView | null>(null);
  private readonly today = signal('');
  protected readonly status = signal<Load>('loading');
  protected readonly failure = signal<ApiFailure<ApiError> | null>(null);

  protected readonly runs = signal<readonly PriceRunSummary[]>([]);
  protected readonly runsStatus = signal<Load>('loading');
  protected readonly runsFailure = signal<ApiFailure<ApiError> | null>(null);
  protected readonly next = signal<string | null>(null);
  protected readonly loadingMore = signal(false);

  protected readonly assets = signal<readonly MappingView[]>([]);
  protected readonly assetsStatus = signal<Load>('loading');
  protected readonly assetsFailure = signal<ApiFailure<ApiError> | null>(null);

  /** The runs opened to their problems, and what the server said about each. */
  protected readonly opened = signal<ReadonlySet<PriceRunId>>(new Set());
  protected readonly details = signal<Readonly<Record<string, PriceRunView>>>({});
  private readonly users = signal<readonly User[]>([]);
  private readonly catalogue = signal<readonly AssetView[]>([]);

  protected readonly text = computed<JobText>(() => jobText(this.job()));
  protected readonly running = computed(() => this.runs().some((r) => r.status === 'Running'));
  protected readonly look = statusLook;
  protected readonly when = whenText;
  protected readonly duration = durationText;
  protected readonly dates = rangeText;

  private readonly names = computed(() => {
    const map = new Map<string, string>();
    for (const a of this.catalogue()) map.set(a.id, a.ticker);
    for (const a of this.assets()) map.set(a.asset, a.ticker);
    return map;
  });

  constructor() {
    effect(() => {
      const key = this.job();
      untracked(() => void this.load(key));
    });
    effect((onCleanup) => {
      if (!this.running()) return;
      const timer = setInterval(() => void this.poll(), pollMs);
      onCleanup(() => clearInterval(timer));
    });
  }

  protected async load(key: PriceJobKey = this.job()): Promise<void> {
    this.status.set('loading');
    this.failure.set(null);
    this.opened.set(new Set());
    this.details.set({});
    this.runs.set([]);
    this.assets.set([]);
    this.pageTitle.set(jobName(key));
    const r = await request(this.api.listPriceJobs());
    if (key !== this.job()) return;
    if (!r.ok) {
      this.failure.set(r.failure);
      this.status.set('failed');
      return;
    }
    const found = r.value.jobs.find((j) => j.key === key);
    if (!found) {
      this.failure.set({ kind: 'api', status: 404, requestId: null, body: notFound(key) });
      this.status.set('failed');
      return;
    }
    this.view.set(found);
    this.today.set(r.value.today);
    this.status.set('ready');
    void this.loadRuns(key);
    if (found.hasMapping) void this.loadAssets(key);
    void this.loadUsers();
  }

  protected async loadRuns(key: PriceJobKey = this.job()): Promise<void> {
    this.runsStatus.set('loading');
    const r = await request(this.api.listPriceRuns(key));
    if (key !== this.job()) return;
    if (r.ok) {
      this.runs.set(r.value.items);
      this.next.set(r.value.next ?? null);
      this.runsStatus.set('ready');
    } else {
      this.runsFailure.set(r.failure);
      this.runsStatus.set('failed');
    }
  }

  protected async showMore(): Promise<void> {
    const cursor = this.next();
    if (!cursor) return;
    const key = this.job();
    this.loadingMore.set(true);
    const r = await request(this.api.listPriceRuns(key, { cursor }));
    this.loadingMore.set(false);
    if (key !== this.job()) return;
    if (!r.ok) {
      this.toasts.show('err', errorText(r.failure).message);
      return;
    }
    this.runs.update((list) => [...list, ...r.value.items]);
    this.next.set(r.value.next ?? null);
  }

  protected async loadAssets(key: PriceJobKey = this.job()): Promise<void> {
    this.assetsStatus.set('loading');
    const r = await request(this.api.listPriceJobAssets(key));
    if (key !== this.job()) return;
    if (r.ok) {
      this.assets.set(r.value);
      this.assetsStatus.set('ready');
    } else {
      this.assetsFailure.set(r.failure);
      this.assetsStatus.set('failed');
    }
  }

  /** Who started a manual run is shown by name; without the list of users the run says only «manually». */
  private async loadUsers(): Promise<void> {
    const r = await request(this.api.listUsers());
    if (r.ok) this.users.set(r.value);
  }

  protected who(run: PriceRunSummary): string {
    if (run.trigger === 'Schedule') return $localize`:@@priceRun.schedule:On schedule`;
    const name = this.users().find((u) => u.id === run.requestedBy)?.displayName;
    return name
      ? $localize`:@@priceRun.manualBy:Manual · ${name}:name:`
      : $localize`:@@priceRun.manual:Manual`;
  }

  protected isOpen(run: PriceRunSummary): boolean {
    return this.opened().has(run.id);
  }

  protected async toggle(run: PriceRunSummary): Promise<void> {
    const open = new Set(this.opened());
    if (open.delete(run.id)) {
      this.opened.set(open);
      return;
    }
    open.add(run.id);
    this.opened.set(open);
    await this.fetchDetails(run.id);
  }

  private async fetchDetails(id: PriceRunId): Promise<void> {
    const key = this.job();
    const r = await request(this.api.getPriceRun(id));
    if (key !== this.job()) return;
    if (!r.ok) {
      this.toasts.show('err', errorText(r.failure).message);
      return;
    }
    this.details.update((d) => ({ ...d, [id]: r.value }));
    if (r.value.problems.some((p) => p.asset && !this.names().has(p.asset)))
      await this.loadCatalogue();
  }

  /** The tickers of assets a run's problems name, when the job has no mapping to take them from. */
  private async loadCatalogue(): Promise<void> {
    const found: AssetView[] = [];
    let cursor: string | undefined;
    do {
      const r = await request(
        this.api.listGlobalAssets({ includeRetired: true, ...(cursor ? { cursor } : {}) }),
      );
      if (!r.ok) return;
      found.push(...r.value.items);
      cursor = r.value.next ?? undefined;
    } while (cursor);
    this.catalogue.set(found);
  }

  protected problems(run: PriceRunSummary): PriceRunView['problems'] | null {
    return this.details()[run.id]?.problems ?? null;
  }

  protected ticker(asset: AssetId | null | undefined): string {
    return asset ? (this.names().get(asset) ?? asset) : '';
  }

  protected more(run: PriceRunSummary): number {
    return Math.max(0, run.problemCount - (this.details()[run.id]?.problems.length ?? 0));
  }

  private refreshing = false;

  /** A tick while the previous read is still in flight is skipped, so slow answers do not pile up. */
  private async poll(): Promise<void> {
    if (this.refreshing) return;
    this.refreshing = true;
    try {
      await this.refreshRunning();
    } finally {
      this.refreshing = false;
    }
  }

  /** Reads the running runs again, and the opened ones with them, until none is running. */
  private async refreshRunning(): Promise<void> {
    const key = this.job();
    const running = this.runs().filter((r) => r.status === 'Running');
    for (const run of running) {
      const r = await request(this.api.getPriceRun(run.id));
      if (key !== this.job() || !r.ok) continue;
      const fresh = r.value;
      this.runs.update((list) => list.map((x) => (x.id === fresh.id ? summaryOf(fresh) : x)));
      if (this.opened().has(fresh.id)) this.details.update((d) => ({ ...d, [fresh.id]: fresh }));
    }
  }

  protected start(): void {
    const job = this.view();
    if (!job) return;
    this.dialogs
      .open<PriceRunView, PriceRunData>(PriceRunDialog, { job, today: this.today() })
      .closed.subscribe((started) => {
        if (!started) return;
        this.runs.update((list) => [summaryOf(started), ...list]);
        this.runsStatus.set('ready');
      });
  }

  protected async add(): Promise<void> {
    const job = this.view();
    if (!job) return;
    const choices = await this.choices(job);
    this.dialogs
      .open<MappingView, PriceMappingData>(PriceMappingDialog, { job, choices })
      .closed.subscribe((added) => {
        if (added) this.assets.update((list) => sorted([...list, added]));
      });
  }

  protected edit(mapping: MappingView): void {
    const job = this.view();
    if (!job) return;
    this.dialogs
      .open<MappingView, PriceMappingData>(PriceMappingDialog, { job, mapping, choices: [] })
      .closed.subscribe((changed) => {
        if (changed)
          this.assets.update((list) => list.map((m) => (m.asset === changed.asset ? changed : m)));
      });
  }

  protected remove(mapping: MappingView): void {
    const key = this.job();
    this.dialogs
      .open<boolean, PriceMappingRemoveData>(PriceMappingRemoveDialog, {
        ticker: mapping.ticker,
        job: jobText(key).name,
      })
      .closed.subscribe(async (confirmed) => {
        if (!confirmed) return;
        const r = await request(this.api.removePriceJobAsset(key, mapping.asset));
        const gone =
          !r.ok && r.failure.kind === 'api' && r.failure.body.error === 'PriceJobAssetNotFound';
        if (!r.ok && !gone) {
          this.toasts.show('err', errorText(r.failure).message);
          return;
        }
        this.assets.update((list) => list.filter((m) => m.asset !== mapping.asset));
      });
  }

  /** The global assets the job takes that it does not have yet. */
  private async choices(job: PriceJobView): Promise<readonly AssetView[]> {
    const found: AssetView[] = [];
    let cursor: string | undefined;
    do {
      const r = await request(
        this.api.listGlobalAssets({ type: job.assetTypes, ...(cursor ? { cursor } : {}) }),
      );
      if (!r.ok) {
        this.toasts.show('err', errorText(r.failure).message);
        return [];
      }
      found.push(...r.value.items);
      cursor = r.value.next ?? undefined;
    } while (cursor);
    const taken = new Set(this.assets().map((m) => m.asset));
    return found.filter((a) => a.isActive && !taken.has(a.id));
  }

  protected actionsLabel(mapping: MappingView): string {
    return $localize`:@@priceJob.mapActions:Actions for ${mapping.ticker}:ticker:`;
  }

  protected history(job: PriceJobView): string {
    if (job.historyDays === 0)
      return $localize`:@@priceJob.historyToday:Only today: the source has no history`;
    if (job.historyDays)
      return $localize`:@@priceJob.historyDays:Up to ${job.historyDays}:days: days back`;
    return job.takesRange
      ? $localize`:@@priceJob.historyAny:Any past date or range`
      : $localize`:@@priceJob.historyAnyDate:Any date`;
  }
}

const sorted = (list: readonly MappingView[]): readonly MappingView[] =>
  [...list].sort((a, b) => a.ticker.localeCompare(b.ticker));

function notFound(job: string): ApiError {
  return { error: 'PriceJobNotFound', message: 'PriceJobNotFound', details: { job } } as ApiError;
}
