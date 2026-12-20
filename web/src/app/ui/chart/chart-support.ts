import { type ElementRef, type Signal, effect, signal } from '@angular/core';

/** The width a chart draws at before its container is measured (and where nothing can be measured). */
export const DefaultWidth = 640;

/** The height a chart in a card draws at before its plot is measured: on a phone and elsewhere. */
export const DefaultCardHeight = 200;

/** The size of the element's content box, following it; 0 until it is measured. */
export interface Measured {
  readonly width: number;
  readonly height: number;
}

export function measuredBox(target: () => ElementRef<HTMLElement> | undefined): Signal<Measured> {
  const box = signal<Measured>({ width: 0, height: 0 });
  effect((onCleanup) => {
    const element = target()?.nativeElement;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[entries.length - 1]?.contentRect;
      box.set({ width: Math.round(rect?.width ?? 0), height: Math.round(rect?.height ?? 0) });
    });
    observer.observe(element);
    onCleanup(() => observer.disconnect());
  });
  return box;
}

/**
 * The point a key moves the mark to, or `undefined` for a key that does nothing. From nothing marked, the arrows start
 * at the nearest end; `Escape` clears the mark.
 */
export function movedMark(
  key: string,
  marked: number | null,
  count: number,
): number | null | undefined {
  if (count === 0) return undefined;
  switch (key) {
    case 'ArrowRight':
      return marked === null ? 0 : Math.min(count - 1, marked + 1);
    case 'ArrowLeft':
      return marked === null ? count - 1 : Math.max(0, marked - 1);
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    case 'Escape':
      return marked === null ? undefined : null;
    default:
      return undefined;
  }
}

/** The horizontal position of a pointer inside the plot, in the units of the drawing. */
export function plotX(event: MouseEvent, plot: HTMLElement, drawn: number): number {
  const box = plot.getBoundingClientRect();
  return box.width > 0 ? ((event.clientX - box.left) * drawn) / box.width : 0;
}
