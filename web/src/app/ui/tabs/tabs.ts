import {
  Component,
  type ElementRef,
  afterRenderEffect,
  input,
  model,
  viewChild,
  viewChildren,
} from '@angular/core';

export interface TabOption<T extends string> {
  readonly value: T;
  readonly label: string;
  /** A count shown after the label; hidden when zero or missing. */
  readonly badge?: number;
}

@Component({
  selector: 'ws-tabs',
  template: `
    <div #strip class="tabs" role="tablist" [attr.aria-label]="label()">
      @for (tab of tabs(); track tab.value) {
        <button
          #button
          type="button"
          role="tab"
          class="tab"
          [class.active]="tab.value === value()"
          [attr.aria-selected]="tab.value === value()"
          [attr.tabindex]="tab.value === value() ? 0 : -1"
          (click)="value.set(tab.value)"
          (keydown.arrowRight)="move(1)"
          (keydown.arrowLeft)="move(-1)"
        >
          {{ tab.label }}
          @if (tab.badge) {
            <span class="pill pill-accent">{{ tab.badge }}</span>
          }
        </button>
      }
    </div>
  `,
})
export class Tabs<T extends string> {
  readonly tabs = input.required<readonly TabOption<T>[]>();
  readonly value = model.required<T>();
  readonly label = input.required<string>();
  private readonly strip = viewChild.required<ElementRef<HTMLElement>>('strip');
  private readonly buttons = viewChildren<ElementRef<HTMLElement>>('button');

  constructor() {
    // Moves only the strip: scrollIntoView would also move the page.
    afterRenderEffect(() => {
      const index = this.tabs().findIndex((t) => t.value === this.value());
      const strip = this.strip().nativeElement;
      const tab = this.buttons()[index]?.nativeElement.getBoundingClientRect();
      if (!tab) return;
      const room = strip.getBoundingClientRect();
      strip.scrollLeft += Math.min(0, tab.left - room.left) + Math.max(0, tab.right - room.right);
    });
  }

  protected move(step: number): void {
    const tabs = this.tabs();
    const index = tabs.findIndex((t) => t.value === this.value());
    const next = tabs[(index + step + tabs.length) % tabs.length];
    if (next) this.value.set(next.value);
  }
}
