import {
  Injectable,
  InjectionToken,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';

import type { DialogRef } from '../dialog/dialog';

import { LedgerFilterRoute } from '../../core/ledger-filter/ledger-filter-route';
import { ledgerActiveFilters } from '../../core/ledger-filter/ledger-chips';
import { LedgerLookups } from '../../core/ledger-filter/ledger-lookups';
import {
  type FilterScope,
  type LedgerFilter,
  MaxTags,
  type PeriodPreset,
  emptyLedgerFilter,
  isLedgerFilterEmpty,
  ledgerFilterCount,
  mergeScoped,
  scopedFilter,
} from '../../core/ledger-filter/ledger-filter';
import type { TagKind } from '../../core/tags/tag-filter';
import { AllDimensions } from './ledger-filter';
import { FilterSheets } from './filter-sheet';

const tagKinds: readonly TagKind[] = ['Entry', 'Posting'];

/**
 * The period a screen means when its address holds none (analytics: «Цей місяць»; «Операції» mean all time). The
 * panel then shows it as selected, though the address, the chips and the count do not hold it.
 */
export const LedgerDefaultPeriod = new InjectionToken<PeriodPreset | null>('LedgerDefaultPeriod', {
  factory: () => null,
});

/**
 * The sections of the filter a screen offers (all by default). A screen that offers fewer, like the net worth, shows
 * and counts only those; the rest of the address is left as it is for the screen that has it.
 */
export const LedgerScope = new InjectionToken<FilterScope>('LedgerScope', {
  factory: () => AllDimensions,
});

const hasPeriod = (f: LedgerFilter): boolean =>
  f.period !== null || f.from !== null || f.to !== null;

/**
 * What a screen that filters the ledger holds together: the filter in its address, the chips, the panel's trees and the
 * sheet. A screen provides it (it provides `LedgerFilterRoute` with it), enters `lookups` and puts `chips()` into
 * `ws-active-filters`, `filter()` and `trees()` into the panel.
 */
@Injectable()
export class LedgerScreen {
  readonly route = inject(LedgerFilterRoute);
  readonly lookups = inject(LedgerLookups);
  private readonly sheets = inject(FilterSheets);

  private readonly defaultPeriod = inject(LedgerDefaultPeriod);
  /** The sections the screen offers. */
  readonly dimensions = inject(LedgerScope);
  private readonly whole = this.dimensions === AllDimensions;
  private readonly folderKind = (id: string) => this.lookups.names().folder(id)?.kind;
  private readonly scope = (filter: LedgerFilter): LedgerFilter =>
    this.whole ? filter : scopedFilter(filter, this.dimensions, this.folderKind);
  /** «Свій період» is chosen and no date typed yet: the address has no period and it does not mean the default. */
  private readonly customOpen = signal(false);

  /** The filter as written in the address. */
  readonly filter = this.route.filter;
  /** The filter the screen works with: the address, with the default period where it holds none. */
  readonly shown = computed(() => {
    const filter = this.filter();
    return this.defaultPeriod && !hasPeriod(filter)
      ? { ...filter, period: this.defaultPeriod }
      : filter;
  });
  /** `shown` with only the sections the screen offers. */
  readonly scoped = computed(() => this.scope(this.shown()));
  /** What the panel shows: the same, but with «Свій період» open (no period) while it is picked and has no dates. */
  readonly panel = computed(() => this.scope(this.customOpen() ? this.filter() : this.shown()));
  /** The panel's period is the default one, which the address does not hold: it is not counted. */
  readonly quietPeriod = computed(
    () => this.defaultPeriod !== null && !hasPeriod(this.filter()) && !this.customOpen(),
  );

  readonly trees = this.lookups.trees;
  readonly tagKinds = tagKinds;
  private readonly offered = computed(() => this.scope(this.filter()));
  readonly chips = computed(() => ledgerActiveFilters(this.offered(), this.lookups.names()));
  readonly count = computed(() => ledgerFilterCount(this.offered()));
  /** The filter holds as many tags as it may: row tags cannot be added to it. */
  readonly tagsFull = computed(() => this.filter().tags.length >= MaxTags);
  /** What a row tag that cannot be added says, or `null` while it can. */
  readonly tagHint = computed(() =>
    this.tagsFull() ? $localize`:@@ledgerFilter.tags.rowLimit:Up to ${MaxTags}:max: tags` : null,
  );
  readonly isOn = computed(() => !isLedgerFilterEmpty(this.offered()));

  constructor() {
    effect(() => {
      if (hasPeriod(this.filter())) untracked(() => this.customOpen.set(false));
    });
  }

  /**
   * Writes what the panel reports. With a default period, the default itself is not written into the address, and a
   * panel that holds no period (the shown one is «Свій період» or the filter was reset: the panel hands over
   * `emptyLedgerFilter` itself to reset) keeps the address without one.
   */
  set(filter: LedgerFilter): void {
    if (this.defaultPeriod) {
      const reset = filter === emptyLedgerFilter;
      this.customOpen.set(!reset && !hasPeriod(filter));
      if (
        filter.period === this.defaultPeriod &&
        filter.from === null &&
        filter.to === null &&
        !hasPeriod(this.filter())
      ) {
        this.write({ ...filter, period: null });
        return;
      }
    }
    this.write(filter);
  }

  private write(filter: LedgerFilter): void {
    this.route.set(
      this.whole ? filter : mergeScoped(this.filter(), filter, this.dimensions, this.folderKind),
    );
  }

  /** Removes every filter; a default period applies again. */
  reset(): void {
    this.set(emptyLedgerFilter);
  }

  private sheet: DialogRef<unknown> | null = null;

  /** The panel in a side sheet (a bottom sheet on the phone); every change goes to the address at once. */
  openSheet(): void {
    this.closeSheet();
    const ref = this.sheets.open({
      filter: this.panel,
      quietPeriod: this.quietPeriod,
      dimensions: this.dimensions,
      trees: this.trees,
      tagKinds,
      change: (filter) => this.set(filter),
    });
    this.sheet = ref;
    ref.closed.subscribe(() => {
      this.customOpen.set(false);
      if (this.sheet === ref) this.sheet = null;
    });
  }

  /** Closes the sheet when the panel shows as a column instead. */
  closeSheet(): void {
    this.sheet?.close();
    this.sheet = null;
  }
}
