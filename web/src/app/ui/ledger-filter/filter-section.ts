import {
  Component,
  ElementRef,
  booleanAttribute,
  effect,
  input,
  signal,
  viewChild,
} from '@angular/core';

import { Icon } from '../icon/icon';

let nextId = 0;

/**
 * A section of the filter panel: a head button with the title, the number of active values and a caret, and the body
 * under it. It opens when `startOpen` is set (a value is active, or the section is always open) until the person folds
 * or unfolds it, and then follows the person.
 */
@Component({
  selector: 'ws-filter-section',
  imports: [Icon],
  template: `
    <button
      #head
      type="button"
      class="filter-section-head"
      [attr.aria-expanded]="open()"
      [attr.aria-controls]="open() ? bodyId : null"
      (click)="toggle()"
    >
      <span>{{ heading() }}</span>
      @if (count() > 0) {
        <span class="filter-count">{{ count() }}</span>
      }
      <ws-icon name="caret" [size]="14" />
    </button>
    @if (open()) {
      <div class="filter-section-body" [id]="bodyId"><ng-content /></div>
    }
  `,
  host: { class: 'filter-section' },
})
export class FilterSection {
  readonly heading = input.required<string>();
  readonly count = input(0);
  readonly startOpen = input(false, { transform: booleanAttribute });
  /** Each new number above zero opens the section and puts the focus on its head. */
  readonly reveal = input(0);
  private readonly head = viewChild.required<ElementRef<HTMLElement>>('head');

  protected readonly bodyId = `filter-section-${nextId++}`;
  protected readonly open = signal(false);

  /** The person folded or unfolded it: from then on `startOpen` no longer opens it. */
  private touched = false;

  constructor() {
    effect(() => {
      if (this.startOpen() && !this.touched) this.open.set(true);
    });
    effect(() => {
      if (this.reveal() === 0) return;
      this.open.set(true);
      this.head().nativeElement.focus();
    });
  }

  protected toggle(): void {
    this.touched = true;
    this.open.update((open) => !open);
  }
}
