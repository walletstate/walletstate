import { DestroyRef, Injectable, inject, signal } from '@angular/core';

/** A list is tabular (its rows are columns, tags in their own) from this width; the design's container query uses the same. */
export const TabularMinWidth = 880;

/**
 * The one `ResizeObserver` of a list (a tree, later a flat list): it knows whether the list is tabular and ticks when
 * its width changes, so every `ws-tag-overflow` in it measures again, once per frame. Provided by the list component;
 * `ws-tag-overflow` shows every tag when no scope is provided.
 */
@Injectable()
export class TagOverflowScope {
  /** True while the list is wide enough for tabular rows; tags are measured only then. */
  readonly tabular = signal(false);
  /** Changes whenever the list was resized; the tags measure again. */
  readonly tick = signal(0);

  private observer: ResizeObserver | null = null;
  private frame = 0;
  /** False when the list is not on a list page or the browser has no subgrid: rows never turn tabular then. */
  private eligible = true;
  private readonly targets = new Set<HTMLElement>();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  /** Starts watching the list's element (and every box registered with `watch`). */
  observe(element: HTMLElement): void {
    this.stop();
    this.eligible =
      element.closest('.page-list') !== null &&
      typeof CSS !== 'undefined' &&
      CSS.supports('grid-template-columns', 'subgrid');
    if (typeof ResizeObserver === 'undefined') return;
    this.observer = new ResizeObserver((entries) => {
      const own = entries.findLast((e) => e.target === element);
      if (own) this.resized(own.contentRect.width);
      else this.schedule();
    });
    this.observer.observe(element);
    this.targets.forEach((target) => this.observer?.observe(target));
  }

  /**
   * Also measures again when `element` (a row's tag box) changes size although the list does not (balances arriving,
   * a font swap). Returns what stops it.
   */
  watch(element: HTMLElement): () => void {
    this.targets.add(element);
    this.observer?.observe(element);
    return () => {
      this.targets.delete(element);
      this.observer?.unobserve(element);
    };
  }

  /** The list is `width` px wide now: decides `tabular` and schedules one measuring of the tags. */
  resized(width: number): void {
    this.tabular.set(this.eligible && width >= TabularMinWidth);
    this.schedule();
  }

  private schedule(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.tick.update((n) => n + 1);
    });
  }

  private stop(): void {
    this.observer?.disconnect();
    this.observer = null;
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
  }
}
