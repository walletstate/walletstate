import {
  type ConnectedPosition,
  CdkConnectedOverlay,
  CdkOverlayOrigin,
} from '@angular/cdk/overlay';
import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  afterRenderEffect,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { Tag } from './tag';
import { TagOverflowScope } from './tag-overflow-scope';

export interface OverflowTag {
  readonly key: string;
  readonly value: string;
}

/** Room taken by the «+N» chip before it is drawn, in px. */
const ChipGuess = 36;
const Gap = 4;
/** How long the popover stays after the pointer leaves «+N», so it can be reached (WCAG 1.4.13). */
const CloseDelay = 150;
let nextId = 0;

/**
 * A row's tags in a tabular list: as many whole tags as fit on one line, then a «+N» button for the rest. Hovering or
 * focusing «+N» opens a popover with every tag; it stays while the pointer is over it, Escape closes it, and clicking
 * «+N» never reaches the row. In a list
 * that is not tabular (or without a `TagOverflowScope`) every tag shows and wraps. A tag that does not fit is not
 * painted, never cut.
 */
@Component({
  selector: 'ws-tag-overflow',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, Tag],
  template: `
    <span class="tag-overflow" [class.is-tabular]="tabular()" #box>
      @for (t of tags(); track t.key + '=' + t.value; let i = $index) {
        <span
          class="tag-slot"
          [class.is-hidden]="i >= shown()"
          [attr.inert]="i >= shown() ? '' : null"
        >
          <ws-tag
            link
            [name]="t.key"
            [value]="t.value"
            [label]="tagLabel()(t)"
            [disabledHint]="applyHint()"
            (apply)="apply.emit(t)"
          />
        </span>
      }
      @if (hidden() > 0) {
        <button
          type="button"
          class="tag-more"
          cdkOverlayOrigin
          #origin="cdkOverlayOrigin"
          [attr.aria-describedby]="open() ? popId : null"
          [attr.aria-label]="moreLabel()"
          (mouseenter)="enter()"
          (mouseleave)="leave()"
          (focus)="enter()"
          (blur)="close()"
          (click)="show($event)"
        >
          +{{ hidden() }}
        </button>
        <ng-template
          cdkConnectedOverlay
          [cdkConnectedOverlayOrigin]="origin"
          [cdkConnectedOverlayOpen]="open()"
          [cdkConnectedOverlayPositions]="positions"
          (detach)="open.set(false)"
        >
          <div
            class="tag-pop"
            role="tooltip"
            [id]="popId"
            (mouseenter)="enter()"
            (mouseleave)="leave()"
          >
            <span class="stat-label" i18n="@@tagOverflow.all">All tags</span>
            @for (t of tags(); track t.key + '=' + t.value) {
              <span class="tag"
                ><b>{{ t.key }}</b
                >{{ t.value }}</span
              >
            }
          </div>
        </ng-template>
      }
    </span>
  `,
})
export class TagOverflow {
  readonly tags = input.required<readonly OverflowTag[]>();
  /** The accessible name of a tag button, e.g. «Entries with the tag trip=lviv». */
  readonly tagLabel = input<(tag: OverflowTag) => string>(() => '');
  /** Why the tags cannot be applied now (they are disabled with this text), or `null`. */
  readonly applyHint = input<string | null>(null);
  /** A tag was clicked: the screen applies it as the filter. */
  readonly apply = output<OverflowTag>();

  private readonly scope = inject(TagOverflowScope, { optional: true });
  private readonly destroyRef = inject(DestroyRef);
  private closing: ReturnType<typeof setTimeout> | undefined;
  protected readonly popId = `tag-pop-${nextId++}`;
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');

  protected readonly open = signal(false);
  private readonly fit = signal<number | null>(null);

  protected readonly tabular = computed(() => this.scope?.tabular() ?? false);
  protected readonly shown = computed(() =>
    this.tabular()
      ? Math.min(this.fit() ?? this.tags().length, this.tags().length)
      : this.tags().length,
  );
  protected readonly hidden = computed(() => this.tags().length - this.shown());
  private readonly hiddenNames = computed(() =>
    this.tags()
      .slice(this.shown())
      .map((t) => `${t.key}=${t.value}`)
      .join(', '),
  );
  protected readonly moreLabel = computed(
    () => $localize`:@@tagOverflow.more:${this.hidden()}:count: more: ${this.hiddenNames()}:names:`,
  );

  protected readonly positions: ConnectedPosition[] = [
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 6 },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -6 },
  ];

  constructor() {
    afterNextRender(() => {
      const stop = this.scope?.watch(this.box().nativeElement);
      if (stop) this.destroyRef.onDestroy(stop);
    });
    this.destroyRef.onDestroy(() => clearTimeout(this.closing));
    effect((onCleanup) => {
      if (!this.open()) return;
      const onKey = (event: KeyboardEvent): void => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        this.close();
      };
      document.addEventListener('keydown', onKey);
      onCleanup(() => document.removeEventListener('keydown', onKey));
    });
    afterRenderEffect(() => {
      this.scope?.tick();
      this.tags();
      if (!this.tabular()) {
        this.fit.set(null);
        return;
      }
      this.fit.set(this.measure());
    });
  }

  /** How many whole tags fit on the line beside the «+N» chip (all of them when they fit without it). */
  private measure(): number {
    const box = this.box().nativeElement;
    const room = box.clientWidth;
    const widths = Array.from(box.querySelectorAll<HTMLElement>('.tag-slot')).map(
      (slot) => slot.offsetWidth,
    );
    if (room <= 0 || widths.length === 0) return widths.length;
    const used = (n: number): number =>
      widths.slice(0, n).reduce((sum, w) => sum + w, 0) + Math.max(n - 1, 0) * Gap;
    if (used(widths.length) <= room) return widths.length;
    const chip = box.querySelector<HTMLElement>('.tag-more')?.offsetWidth || ChipGuess;
    let n = widths.length - 1;
    while (n > 0 && used(n) + Gap + chip > room) n--;
    return n;
  }

  /** A click or tap on «+N» shows the tags; it never opens the row. */
  protected show(event: Event): void {
    event.stopPropagation();
    this.enter();
  }

  /** The pointer or focus is on «+N» or on the popover: it opens and stays. */
  protected enter(): void {
    clearTimeout(this.closing);
    this.open.set(true);
  }

  /** The pointer left «+N» or the popover: it closes after a short delay unless the other one is entered. */
  protected leave(): void {
    clearTimeout(this.closing);
    this.closing = setTimeout(() => this.open.set(false), CloseDelay);
  }

  protected close(): void {
    clearTimeout(this.closing);
    this.open.set(false);
  }
}
