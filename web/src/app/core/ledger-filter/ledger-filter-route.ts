import { Injectable, computed, effect, inject, untracked } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';

import type { TagFilterValue } from '../tags/tag-filter';
import { withoutValue } from './ledger-chips';
import {
  type LedgerFilter,
  emptyLedgerFilter,
  ledgerFilterParams,
  parseLedgerFilter,
  withTag,
} from './ledger-filter';

/**
 * The ledger filter of the screen that is open, kept in its address (`?period=this-month&account=12&tag=trip=lviv`).
 * A screen provides it, reads `filter` and writes with `set`. Parameters that are no valid value are dropped from the
 * address (replacing the entry in the history), never read as a wider filter.
 */
@Injectable()
export class LedgerFilterRoute {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  private readonly parsed = computed(() => parseLedgerFilter(this.query()));

  readonly filter = computed(() => this.parsed().filter);

  constructor() {
    effect(() => {
      if (this.parsed().invalid.length > 0) untracked(() => this.set(this.filter(), true));
    });
  }

  /** Writes the whole filter into the address; what it does not set is removed from it. */
  set(filter: LedgerFilter, replace = false): void {
    void this.router.navigate([], {
      replaceUrl: replace,
      queryParams: ledgerFilterParams(filter),
      queryParamsHandling: 'merge',
    });
  }

  /** Removes the value a chip stands for (`account:12`, `tag:trip=lviv`, `period`). */
  remove(chipId: string): void {
    this.set(withoutValue(this.filter(), chipId));
  }

  reset(): void {
    this.set(emptyLedgerFilter);
  }

  /** Adds a tag to the filter on screen. */
  addTag(tag: TagFilterValue): void {
    this.set(withTag(this.filter(), tag));
  }
}
