import { DestroyRef, type ElementRef, type Signal, effect, inject, signal } from '@angular/core';

/** The width of the phone layout: the bottom bar instead of the sidebar. */
export const PhoneWidth = '(max-width: 767px)';

/** Whether the viewport is phone-sized, following resizes; call it in an injection context. */
export function watchPhone(): Signal<boolean> {
  const phone = signal(false);
  if (typeof matchMedia !== 'function') return phone;
  const query = matchMedia(PhoneWidth);
  phone.set(query.matches);
  const listener = (e: MediaQueryListEvent) => phone.set(e.matches);
  query.addEventListener('change', listener);
  inject(DestroyRef).onDestroy(() => query.removeEventListener('change', listener));
  return phone;
}

/**
 * Whether the element is at least `min` px wide (its content box), following its size. A page that shows a column only
 * from a width decides it here and renders the column or not; before the element is measured, and where there is no
 * `ResizeObserver`, it is `false`.
 */
export function watchWidth(
  target: () => ElementRef<HTMLElement> | undefined,
  min: number,
): Signal<boolean> {
  const wide = signal(false);
  effect((onCleanup) => {
    const element = target()?.nativeElement;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[entries.length - 1]?.contentRect.width ?? 0;
      wide.set(width >= min);
    });
    observer.observe(element);
    onCleanup(() => observer.disconnect());
  });
  return wide;
}
