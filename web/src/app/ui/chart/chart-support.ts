import {
  type ElementRef,
  type ModelSignal,
  type Signal,
  effect,
  signal,
  untracked,
} from '@angular/core';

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
function movedMark(key: string, marked: number | null, count: number): number | null | undefined {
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

/**
 * The marked point of a chart, moved by a pointer, a tap or the keys among the `points` that can be marked. A tap and a
 * key pin it: it is marked again when the pointer leaves. Created where effects can be.
 */
export class PointMarks {
  private readonly pinned = signal<number | null>(null);

  constructor(
    private readonly marked: ModelSignal<number | null>,
    private readonly points: () => readonly number[],
    private readonly at: (event: MouseEvent) => number,
  ) {
    effect(() => {
      const points = this.points();
      untracked(() => {
        const marked = this.marked();
        if (marked !== null && !points.includes(marked)) this.pin(null);
      });
    });
  }

  unpin(): void {
    this.pinned.set(null);
  }

  press(event: KeyboardEvent): void {
    const points = this.points();
    const marked = this.marked();
    const next = movedMark(
      event.key,
      marked === null ? null : points.indexOf(marked),
      points.length,
    );
    if (next === undefined) return;
    event.preventDefault();
    this.pin(next === null ? null : (points[next] ?? null));
  }

  focus(): void {
    const last = this.points().at(-1);
    if (this.marked() === null && last !== undefined) this.pin(last);
  }

  hover(event: PointerEvent): void {
    if (event.pointerType === 'touch' || this.points().length === 0) return;
    this.marked.set(this.at(event));
  }

  leave(): void {
    this.marked.set(this.pinned());
  }

  tap(event: MouseEvent): void {
    if (this.points().length > 0) this.pin(this.at(event));
  }

  private pin(index: number | null): void {
    this.pinned.set(index);
    this.marked.set(index);
  }
}
