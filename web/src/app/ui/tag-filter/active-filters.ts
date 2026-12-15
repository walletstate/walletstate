import {
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  output,
} from '@angular/core';

import { type TagFilterValue, tagFilterText } from '../../core/tags/tag-filter';
import { Icon } from '../icon/icon';
import { Button } from '../button/button';

/** A filter that is on: `name` is what it filters by («Tag»), `text` its value («owner=A»). */
export interface ActiveFilter {
  readonly id: string;
  readonly name: string;
  readonly text: string;
}

/** The chips of a page whose only filter is the tag filter (the `?tag=` of its address). */
export function tagActiveFilters(filter: TagFilterValue | null): readonly ActiveFilter[] {
  return filter
    ? [{ id: 'tag', name: $localize`:@@tagFilter.chip:Tag`, text: tagFilterText(filter) }]
    : [];
}

/**
 * The row under a list page's toolbar while a filter is on: a chip per filter with a button that removes it, and from
 * two chips «Reset all». The screen owns the filters (the query of its address); this only reports `remove` and `resetAll`.
 */
@Component({
  selector: 'ws-active-filters',
  imports: [Button, Icon],
  template: `
    @if (filters().length) {
      <div
        class="active-filters"
        role="group"
        i18n-aria-label="@@activeFilters.label"
        aria-label="Active filters"
      >
        @for (f of filters(); track f.id; let i = $index) {
          <span class="filter-chip">
            <span i18n="@@activeFilters.chip"
              >{{ f.name }}: <span class="tag-value">{{ f.text }}</span></span
            >
            <button type="button" [attr.aria-label]="removeLabel(f)" (click)="removed(f.id, i)">
              <ws-icon name="x" [size]="14" [stroke]="2" />
            </button>
          </span>
        }
        @if (several()) {
          <button
            type="button"
            wsButton="ghost"
            size="sm"
            i18n="@@activeFilters.reset"
            (click)="reset()"
          >
            Reset all
          </button>
        }
      </div>
    }
  `,
  host: { style: 'display: contents' },
})
export class ActiveFilters {
  readonly filters = input.required<readonly ActiveFilter[]>();
  readonly remove = output<string>();
  readonly resetAll = output();

  protected readonly several = computed(() => this.filters().length >= 2);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** A removal was asked for: the chip it was on and how many chips there were; focus moves when the screen has applied it. */
  private pending: { index: number; count: number } | null = null;

  constructor() {
    afterRenderEffect(() => {
      const count = this.filters().length;
      const pending = this.pending;
      if (!pending || count >= pending.count) return;
      this.pending = null;
      if (count > 0) this.chipButton(Math.min(pending.index, count - 1))?.focus();
      else this.tagButton()?.focus();
    });
  }

  protected removeLabel(filter: ActiveFilter): string {
    const { name, text } = filter;
    return $localize`:@@activeFilters.remove:Remove the filter ${name}:name:: ${text}:text:`;
  }

  protected removed(id: string, index: number): void {
    this.pending = { index, count: this.filters().length };
    this.remove.emit(id);
  }

  protected reset(): void {
    this.pending = { index: 0, count: this.filters().length };
    this.resetAll.emit();
  }

  private chipButton(index: number): HTMLElement | null {
    return (
      this.host.nativeElement.querySelectorAll<HTMLElement>('.filter-chip button')[index] ?? null
    );
  }

  /** The «Tag» button of the toolbar of the page this row sits in. */
  private tagButton(): HTMLElement | null {
    const page = this.host.nativeElement.closest('.page') ?? document;
    return page.querySelector<HTMLElement>('ws-tag-filter button');
  }
}
