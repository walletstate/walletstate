import { Component, computed, input, linkedSignal, output, viewChild } from '@angular/core';

import type { EntryKind } from '../../api/generated';
import { type CheckGroup, folderIds, itemIds } from '../../core/ledger-filter/check-nodes';
import { kindName } from '../../core/entries/entry-labels';
import {
  EntryKinds,
  type IdDimension,
  type LedgerDimension,
  type LedgerFilter,
  MaxIds,
  MaxSearch,
  MaxTags,
  emptyLedgerFilter,
  hasPeriod,
  ledgerFilterCount,
} from '../../core/ledger-filter/ledger-filter';
import type { TagFilterValue, TagKind } from '../../core/tags/tag-filter';
import { Button } from '../button/button';
import { Icon } from '../icon/icon';
import { OwnScroll } from '../own-scroll/own-scroll';
import { Input } from '../field/field';
import { AmountRange, type AmountBounds } from './amount-range';
import { type CheckSelection, CheckTree } from './check-tree';
import { debounced } from './debounce';
import { FilterSection } from './filter-section';
import { PeriodChoice, type PeriodValue } from './period-choice';
import { TagChoice } from './tag-choice';

export const AllDimensions: readonly LedgerDimension[] = [
  'search',
  'period',
  'kind',
  'accounts',
  'categories',
  'assets',
  'subjects',
  'tags',
  'amount',
];

/** The wallet's trees for the sections that hold ids: the groups of nodes each section shows. */
export type LedgerTrees = Readonly<Partial<Record<IdDimension, readonly CheckGroup[]>>>;

const idDimensions: readonly IdDimension[] = ['accounts', 'categories', 'assets', 'subjects'];

/**
 * The filter panel of the ledger filter: search, period, kind, the wallet's trees, tags and amount. A screen places it
 * as a column or in a sheet and says which sections it offers; every change is reported at once as a whole new filter
 * (`filterChange`), and the screen writes it to its address. Sections with an active value start open.
 */
@Component({
  selector: 'ws-ledger-filter',
  imports: [
    AmountRange,
    Button,
    CheckTree,
    FilterSection,
    Icon,
    Input,
    OwnScroll,
    PeriodChoice,
    TagChoice,
  ],
  template: `
    <aside wsOwnScroll class="filter-panel" [attr.aria-label]="label() ?? title">
      @if (head()) {
        <div class="filter-panel-head">
          <h2 i18n="@@ledgerFilter.title">Filters</h2>
          @if (total() > 0) {
            <button
              type="button"
              wsButton="ghost"
              size="sm"
              i18n="@@ledgerFilter.reset"
              (click)="reset()"
            >
              Reset
            </button>
          }
        </div>
      }
      @if (offers('search')) {
        <div class="filter-panel-search">
          <div class="search-box">
            <ws-icon name="search" [size]="16" />
            <input
              wsInput
              type="search"
              autocomplete="off"
              [attr.maxlength]="maxSearch"
              i18n-aria-label="@@ledgerFilter.search"
              aria-label="Search in the description"
              i18n-placeholder="@@ledgerFilter.search"
              placeholder="Search in the description"
              [value]="searchText()"
              (input)="typeSearch($any($event.target).value)"
              (change)="search.flush()"
            />
          </div>
        </div>
      }
      @if (offers('period')) {
        <ws-filter-section
          i18n-heading="@@ledgerFilter.section.period"
          heading="Period"
          startOpen
          [count]="periodCount()"
        >
          <ws-period-choice
            [period]="filter().period"
            [from]="filter().from"
            [to]="filter().to"
            (changed)="setPeriod($event)"
          />
        </ws-filter-section>
      }
      @if (offers('kind')) {
        <ws-filter-section
          i18n-heading="@@ledgerFilter.section.kind"
          heading="Type"
          [startOpen]="filter().kinds.length > 0"
          [count]="filter().kinds.length"
        >
          <ws-check-tree
            i18n-label="@@ledgerFilter.section.kind"
            label="Type"
            [groups]="kindGroups"
            [checkedItems]="filter().kinds"
            (changed)="setKinds($event)"
          />
        </ws-filter-section>
      }
      @for (section of treeSections(); track section.dimension) {
        <ws-filter-section
          [heading]="section.heading"
          [startOpen]="counts()[section.dimension] > 0"
          [reveal]="reveal()?.dimension === section.dimension ? reveal()!.turn : 0"
          [count]="counts()[section.dimension]"
        >
          <ws-check-tree
            [label]="section.heading"
            [searchLabel]="section.search"
            [groups]="section.groups"
            [checkedItems]="filter()[section.dimension]"
            [checkedFolders]="filter().folders"
            [itemsFull]="filter()[section.dimension].length >= maxIds"
            [foldersFull]="filter().folders.length >= maxIds"
            (changed)="setTree(section.dimension, $event)"
          />
        </ws-filter-section>
      }
      @if (offers('tags')) {
        <ws-filter-section
          i18n-heading="@@ledgerFilter.section.tags"
          heading="Tags"
          [startOpen]="filter().tags.length > 0"
          [count]="filter().tags.length"
        >
          <ws-tag-choice
            [tags]="filter().tags"
            [kinds]="tagKinds()"
            [full]="filter().tags.length >= maxTags"
            (changed)="setTags($event)"
          />
        </ws-filter-section>
      }
      @if (offers('amount')) {
        <ws-filter-section
          i18n-heading="@@ledgerFilter.section.amount"
          heading="Amount"
          [startOpen]="hasAmount()"
          [count]="hasAmount() ? 1 : 0"
        >
          <ws-amount-range
            [min]="filter().amountMin"
            [max]="filter().amountMax"
            (changed)="setAmount($event)"
          />
        </ws-filter-section>
      }
    </aside>
  `,
  host: { style: 'display: contents' },
})
export class LedgerFilterPanel {
  readonly filter = input.required<LedgerFilter>();
  /** The sections this screen offers. */
  readonly dimensions = input<readonly LedgerDimension[]>(AllDimensions);
  readonly trees = input<LedgerTrees>({});
  /** What the screen's entries are tagged with: the tag picker lists the keys of these kinds. */
  readonly tagKinds = input<readonly TagKind[]>(['Entry', 'Posting']);
  /** The panel's own heading with «Скинути»; a sheet has its own. */
  readonly head = input(true);
  /** What a screen with two panels calls this one for a reader that does not see it. */
  readonly label = input<string | null>(null);
  /** A section of ids to open, and a number that grows with each time it is asked for. */
  readonly reveal = input<{ readonly dimension: IdDimension; readonly turn: number } | null>(null);
  protected readonly title = $localize`:@@ledgerFilter.title:Filters`;
  /** The period shown is the screen's default, not one of its filters: it is not counted and does not offer «Скинути». */
  readonly quietPeriod = input(false);
  readonly filterChange = output<LedgerFilter>();

  private readonly periodChoice = viewChild(PeriodChoice);
  private readonly amountRange = viewChild(AmountRange);
  /** A date range or an amount range typed into the panel is not valid; the filter holds the last valid one meanwhile. */
  readonly invalid = computed(
    () => !!this.periodChoice()?.invalid() || !!this.amountRange()?.invalid(),
  );

  protected readonly maxSearch = MaxSearch;
  protected readonly maxIds = MaxIds;
  protected readonly maxTags = MaxTags;
  protected readonly kindGroups: readonly CheckGroup[] = [
    {
      label: null,
      nodes: EntryKinds.map((kind: EntryKind) => ({ id: kind, label: kindName(kind) })),
    },
  ];

  /** What is typed while it still reads as the filter's search, else the filter's search. */
  protected readonly searchText = linkedSignal<string | null, string>({
    source: () => this.filter().q,
    computation: (q, previous) =>
      previous && previous.value.trim() === (q ?? '') ? previous.value : (q ?? ''),
  });
  protected readonly search = debounced(() => this.applySearch());

  protected readonly periodCount = computed(() =>
    !this.quietPeriod() && hasPeriod(this.filter()) ? 1 : 0,
  );
  protected readonly total = computed(
    () => ledgerFilterCount(this.filter()) - (this.quietPeriod() ? 1 : 0),
  );
  protected readonly hasAmount = computed(
    () => this.filter().amountMin !== null || this.filter().amountMax !== null,
  );

  private readonly known = computed(() => {
    const known = {} as Record<IdDimension, { items: Set<string>; folders: Set<string> }>;
    for (const dimension of idDimensions) {
      const nodes = (this.trees()[dimension] ?? []).flatMap((g) => g.nodes);
      known[dimension] = { items: new Set(itemIds(nodes)), folders: new Set(folderIds(nodes)) };
    }
    return known;
  });

  /** The values of an id section: its ids and the folders of its trees. */
  protected readonly counts = computed<Record<IdDimension, number>>(() => {
    const filter = this.filter();
    const known = this.known();
    return Object.fromEntries(
      idDimensions.map((d) => [
        d,
        filter[d].length + filter.folders.filter((id) => known[d].folders.has(id)).length,
      ]),
    ) as Record<IdDimension, number>;
  });

  protected readonly treeSections = computed(() =>
    idDimensions
      .filter((dimension) => this.offers(dimension))
      .map((dimension) => ({
        dimension,
        groups: this.trees()[dimension] ?? [],
        ...sectionTexts(dimension),
      })),
  );

  protected offers(dimension: LedgerDimension): boolean {
    return this.dimensions().includes(dimension);
  }

  protected reset(): void {
    this.filterChange.emit(emptyLedgerFilter);
  }

  protected typeSearch(text: string): void {
    this.searchText.set(text);
    this.search.call();
  }

  protected setPeriod(value: PeriodValue): void {
    this.filterChange.emit({ ...this.filter(), ...value });
  }

  protected setKinds(selection: CheckSelection): void {
    this.filterChange.emit({
      ...this.filter(),
      kinds: selection.items as readonly EntryKind[],
    });
  }

  /** The tree reports what it knows; ids of the filter it does not know (retired, other wallet) stay. */
  protected setTree(dimension: IdDimension, selection: CheckSelection): void {
    const filter = this.filter();
    const known = this.known()[dimension];
    this.filterChange.emit({
      ...filter,
      [dimension]: [...filter[dimension].filter((id) => !known.items.has(id)), ...selection.items],
      folders: [...filter.folders.filter((id) => !known.folders.has(id)), ...selection.folders],
    });
  }

  protected setTags(tags: readonly TagFilterValue[]): void {
    this.filterChange.emit({ ...this.filter(), tags });
  }

  protected setAmount(bounds: AmountBounds): void {
    this.filterChange.emit({ ...this.filter(), amountMin: bounds.min, amountMax: bounds.max });
  }

  private applySearch(): void {
    const text = this.searchText().trim();
    const q = text === '' ? null : text.slice(0, MaxSearch);
    if (q !== this.filter().q) this.filterChange.emit({ ...this.filter(), q });
  }
}

function sectionTexts(dimension: IdDimension): { heading: string; search: string } {
  switch (dimension) {
    case 'accounts':
      return {
        heading: $localize`:@@ledgerFilter.section.accounts:Accounts`,
        search: $localize`:@@ledgerFilter.search.account:Search for an account`,
      };
    case 'categories':
      return {
        heading: $localize`:@@ledgerFilter.section.categories:Categories`,
        search: $localize`:@@ledgerFilter.search.category:Search for a category`,
      };
    case 'assets':
      return {
        heading: $localize`:@@ledgerFilter.section.assets:Assets`,
        search: $localize`:@@ledgerFilter.search.asset:Search for an asset`,
      };
    case 'subjects':
      return {
        heading: $localize`:@@ledgerFilter.section.subjects:Subjects`,
        search: $localize`:@@ledgerFilter.search.subject:Search for a subject`,
      };
  }
}
