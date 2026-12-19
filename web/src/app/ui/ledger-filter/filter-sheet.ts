import { Component, Injectable, type Signal, computed, inject } from '@angular/core';

import type { LedgerFilter } from '../../core/ledger-filter/ledger-filter';
import { emptyLedgerFilter, ledgerFilterCount } from '../../core/ledger-filter/ledger-filter';
import type { TagKind } from '../../core/tags/tag-filter';
import { PhoneWidth } from '../../core/page/breakpoints';
import { Button, IconButton } from '../button/button';
import { DIALOG_DATA, DialogRef, Dialogs } from '../dialog/dialog';
import { Icon } from '../icon/icon';
import type { LedgerDimension } from '../../core/ledger-filter/ledger-filter';
import { LedgerFilterPanel, type LedgerTrees } from './ledger-filter';

/** The width of a side sheet. */
export const SideSheetWidth = 360;

export interface FilterSheetData {
  readonly filter: Signal<LedgerFilter>;
  readonly dimensions: readonly LedgerDimension[];
  readonly trees: Signal<LedgerTrees>;
  readonly tagKinds: readonly TagKind[];
  /** Whether it is a bottom sheet (the phone) or a side sheet. */
  readonly bottom: boolean;
  /** The period shown is the screen's default and is not counted as a filter (see `LedgerFilterPanel.quietPeriod`). */
  readonly quietPeriod?: Signal<boolean>;
  /** Every change applies at once: the screen writes it into its address. */
  readonly change: (filter: LedgerFilter) => void;
}

/**
 * The filter panel in a sheet, opened as a dialog: a side sheet from the start edge (from a 768 px window) or a bottom
 * sheet on the phone, over a scrim, with «Готово» fixed at the bottom. Focus stays inside, Esc and the scrim close it,
 * and focus returns to the button that opened it.
 */
@Component({
  selector: 'ws-filter-sheet',
  imports: [Button, Icon, IconButton, LedgerFilterPanel],
  template: `
    @if (data.bottom) {
      <span class="sheet-grab" aria-hidden="true"></span>
    }
    <div class="filter-panel-head">
      <h2 i18n="@@ledgerFilter.title">Filters</h2>
      <span class="topbar-spacer"></span>
      @if (count() > 0) {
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
      @if (!data.bottom) {
        <button
          type="button"
          wsIconButton
          i18n-label="@@ledgerFilter.close"
          label="Close"
          (click)="ref.close()"
        >
          <ws-icon name="x" />
        </button>
      }
    </div>
    <div class="filter-sheet-scroll">
      <ws-ledger-filter
        [head]="false"
        [filter]="data.filter()"
        [quietPeriod]="data.quietPeriod?.() ?? false"
        [dimensions]="data.dimensions"
        [trees]="data.trees()"
        [tagKinds]="data.tagKinds"
        (filterChange)="data.change($event)"
      />
    </div>
    <div class="filter-sheet-foot">
      <button
        type="button"
        wsButton="primary"
        [size]="data.bottom ? 'lg' : 'md'"
        i18n="@@ledgerFilter.done"
        (click)="ref.close()"
      >
        Done
      </button>
    </div>
  `,
  host: {
    class: 'filter-sheet',
    '[class.filter-sheet-bottom]': 'data.bottom',
    '[class.filter-sheet-side]': '!data.bottom',
  },
})
export class FilterSheet {
  protected readonly ref = inject<DialogRef<unknown>>(DialogRef);
  protected readonly data = inject<FilterSheetData>(DIALOG_DATA);
  protected readonly count = computed(
    () => ledgerFilterCount(this.data.filter()) - (this.data.quietPeriod?.() ? 1 : 0),
  );

  protected reset(): void {
    this.data.change(emptyLedgerFilter);
  }
}

/** Opens the filter sheet of a screen: bottom on the phone, side otherwise. */
@Injectable({ providedIn: 'root' })
export class FilterSheets {
  private readonly dialogs = inject(Dialogs);

  open(data: Omit<FilterSheetData, 'bottom'>): DialogRef<unknown> {
    const bottom = typeof matchMedia === 'function' && matchMedia(PhoneWidth).matches;
    const label = $localize`:@@ledgerFilter.title:Filters`;
    return this.dialogs.open<unknown, FilterSheetData>(
      FilterSheet,
      { ...data, bottom },
      bottom
        ? { sheet: true, label, autoFocus: 'dialog' }
        : { side: SideSheetWidth, label, autoFocus: 'dialog' },
    );
  }
}
