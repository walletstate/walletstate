import { Injectable, computed, effect, inject, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';

import { type Compare, compareParams, parseCompare } from '../../core/analytics/compare';

/**
 * The comparison of the analytics screen, kept in its address next to the ledger filter (`compare=none`, or
 * `compareFrom` and `compareTo`; nothing means the previous period). An invalid comparison is dropped from the
 * address, replacing the entry in the history.
 */
@Injectable()
export class CompareRoute {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  private readonly parsed = computed(() => parseCompare(this.query()));

  readonly compare = computed(() => this.parsed().compare);

  constructor() {
    effect(() => {
      if (this.parsed().invalid) untracked(() => this.set(this.compare(), true));
    });
  }

  /** Writes the comparison into the address; the other parameters stay. */
  set(compare: Compare, replace = false): void {
    void this.router.navigate([], {
      replaceUrl: replace,
      queryParams: compareParams(compare),
      queryParamsHandling: 'merge',
    });
  }
}
