import { Directive, ElementRef, afterRenderEffect, inject, signal } from '@angular/core';

/**
 * Marks an element with a largest height as `is-scrolling` while its content does not fit, so the styles keep the wheel
 * in it only then. Its own size is enough to watch: it changes whenever the content starts or stops fitting.
 */
@Directive({
  selector: '[wsOwnScroll]',
  host: { '[class.is-scrolling]': 'scrolls()' },
})
export class OwnScroll {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly scrolls = signal(false);

  constructor() {
    afterRenderEffect((onCleanup) => {
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() =>
        this.scrolls.set(this.element.scrollHeight > this.element.clientHeight + 1),
      );
      observer.observe(this.element);
      onCleanup(() => observer.disconnect());
    });
  }
}
