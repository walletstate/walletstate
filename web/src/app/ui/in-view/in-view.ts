import { DestroyRef, Directive, ElementRef, afterNextRender, inject, output } from '@angular/core';

/** How far ahead of the visible part of a scrolled list an element counts as in view. */
const Ahead = '200px';

let observer: IntersectionObserver | null = null;
const waiting = new Map<Element, () => void>();

function watch(element: Element, seen: () => void): void {
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        waiting.get(entry.target)?.();
        forget(entry.target);
      }
    },
    { rootMargin: Ahead, scrollMargin: Ahead },
  );
  waiting.set(element, seen);
  observer.observe(element);
}

function forget(element: Element): void {
  if (!waiting.delete(element)) return;
  observer?.unobserve(element);
}

/**
 * Emits `wsInView` once, when the element first comes near the visible part of the page: its scrolling containers
 * clip it, and it counts from 200 px ahead. A long list of pictures loads them as it is scrolled instead of all at
 * once, which would keep the browser's few connections busy and hold up the form's own requests. Without an
 * `IntersectionObserver` it emits at once. One observer serves every element.
 */
@Directive({ selector: '[wsInView]' })
export class InView {
  readonly inView = output({ alias: 'wsInView' });

  constructor() {
    const element = inject<ElementRef<Element>>(ElementRef).nativeElement;
    afterNextRender(() => {
      if (typeof IntersectionObserver === 'undefined') this.inView.emit();
      else watch(element, () => this.inView.emit());
    });
    inject(DestroyRef).onDestroy(() => forget(element));
  }
}
