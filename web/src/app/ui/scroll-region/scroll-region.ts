import { Directive, ElementRef, afterRenderEffect, inject, input, signal } from '@angular/core';

/** Makes an element that may scroll reachable by the keyboard while its content is taller than it is, and names it. */
@Directive({
  selector: '[wsScrollRegion]',
  host: {
    '[attr.tabindex]': 'scrolls() ? 0 : null',
    '[attr.role]': 'scrolls() && regionName() ? "group" : null',
    '[attr.aria-label]': 'scrolls() ? regionName() : null',
  },
})
export class ScrollRegion {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** What the element shows: it is measured again when this changes. */
  readonly content = input.required<unknown>({ alias: 'wsScrollRegion' });
  readonly regionName = input<string | null>(null);

  protected readonly scrolls = signal(false);

  constructor() {
    afterRenderEffect(() => {
      this.content();
      this.measure();
    });
    afterRenderEffect((onCleanup) => {
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => this.measure());
      observer.observe(this.element);
      onCleanup(() => observer.disconnect());
    });
  }

  private measure(): void {
    this.scrolls.set(this.element.scrollHeight > this.element.clientHeight + 1);
  }
}
