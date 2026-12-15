import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { AdminApi, type ApiError, type PriceJobView } from '../../api/generated';
import type { ApiFailure } from '../../core/http/api-failure';
import { request } from '../../core/http/api-result';
import { Button, IconButton } from '../../ui/button/button';
import { Dialogs } from '../../ui/dialog/dialog';
import { Icon } from '../../ui/icon/icon';
import { Pill } from '../../ui/pill/pill';
import { ErrorState, SkeletonRows } from '../../ui/states/states';
import {
  jobText,
  knownJobs,
  nextText,
  statusLook,
  whenText,
  type StatusLook,
} from './price-job-format';
import { PriceRunDialog, type PriceRunData } from './price-run-dialog';

/** Administration → Price sources: the jobs that load market prices, with the last run and the next one. */
@Component({
  selector: 'ws-price-jobs-page',
  imports: [Button, ErrorState, Icon, IconButton, Pill, RouterLink, SkeletonRows],
  templateUrl: './price-jobs-page.html',
})
export class PriceJobsPage {
  private readonly api = inject(AdminApi);
  private readonly dialogs = inject(Dialogs);
  private readonly router = inject(Router);

  protected readonly jobs = signal<readonly PriceJobView[]>([]);
  private readonly today = signal('');
  protected readonly status = signal<'loading' | 'ready' | 'failed'>('loading');
  protected readonly failure = signal<ApiFailure<ApiError> | null>(null);

  protected readonly text = jobText;
  protected readonly look = statusLook;
  protected readonly when = whenText;
  protected readonly next = nextText;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.status.set('loading');
    const r = await request(this.api.listPriceJobs());
    if (r.ok) {
      this.jobs.set(r.value.jobs.filter((j) => knownJobs.includes(j.key)));
      this.today.set(r.value.today);
      this.status.set('ready');
    } else {
      this.failure.set(r.failure);
      this.status.set('failed');
    }
  }

  protected statusOf(job: PriceJobView): StatusLook | null {
    return job.lastRun ? statusLook(job.lastRun.status) : null;
  }

  protected runLabel(job: PriceJobView): string {
    const name = jobText(job.key).name;
    return $localize`:@@priceJob.runLabel:Run “${name}:name:”`;
  }

  protected run(job: PriceJobView): void {
    this.dialogs
      .open<unknown, PriceRunData>(PriceRunDialog, { job, today: this.today() })
      .closed.subscribe((started) => {
        if (started) void this.router.navigate(['/admin/price-jobs', job.key]);
      });
  }
}
