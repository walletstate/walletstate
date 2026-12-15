import { Component, input, output } from '@angular/core';

import { Icon } from '../icon/icon';

/** «Фільтри» in the toolbar of a page whose panel is not a column: opens the sheet; the badge counts the active values. */
@Component({
  selector: 'ws-filters-button',
  imports: [Icon],
  template: `
    <button
      type="button"
      class="btn btn-soft filters-btn"
      aria-haspopup="dialog"
      (click)="pressed.emit()"
    >
      <ws-icon name="filters" [size]="16" [stroke]="2" /><span i18n="@@ledgerFilter.button"
        >Filters</span
      >
      @if (count() > 0) {
        <span class="filters-badge">{{ count() }}</span>
      }
    </button>
  `,
  host: { style: 'display: contents' },
})
export class FiltersButton {
  readonly count = input(0);
  readonly pressed = output();
}
