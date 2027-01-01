import { Component, computed, input, output } from '@angular/core';

import type { FlowDrawing } from './flow-layout';

export interface FlowLook {
  /** The kind of the colour: `income`, `expenses`, `invested`, `deposits` or `rest`. */
  readonly colour: string;
  readonly opens: boolean;
}

/** One money flow drawing; hidden from screen readers, the lists of the page say everything it does. */
@Component({
  selector: 'ws-flow-diagram',
  template: `
    <div
      [class]="'flow-drawing ' + variant()"
      aria-hidden="true"
      [style.--flow-h]="drawing().height + 'px'"
    >
      <svg [attr.viewBox]="'0 0 100 ' + drawing().height" preserveAspectRatio="none">
        @for (shape of shapes(); track shape.id) {
          <path
            [attr.class]="'flow-band ' + shape.css"
            [attr.d]="shape.path"
            [class.is-marked]="marked() === shape.id"
            (pointerenter)="pointed.emit(shape.id)"
            (pointerleave)="pointed.emit(null)"
            (click)="chosen.emit(shape.id)"
          />
        }
      </svg>
      @for (shape of shapes(); track shape.id) {
        <span
          [class]="'flow-node ' + shape.side + ' ' + shape.css"
          [class.is-marked]="marked() === shape.id"
          [style.top.px]="shape.y"
          [style.height.px]="shape.height"
          (pointerenter)="pointed.emit(shape.id)"
          (pointerleave)="pointed.emit(null)"
          (click)="chosen.emit(shape.id)"
        ></span>
      }
      <span
        class="flow-node is-all"
        [style.top.px]="drawing().middle.top"
        [style.height.px]="drawing().middle.height"
      ></span>
      @if (share(); as share) {
        <p class="flow-share">{{ share }}</p>
      }
    </div>
  `,
  host: { style: 'display: contents' },
})
export class FlowDiagram {
  readonly drawing = input.required<FlowDrawing>();
  readonly variant = input.required<'is-above' | 'is-beside'>();
  readonly look = input.required<ReadonlyMap<string, FlowLook>>();
  readonly marked = input<string | null>(null);
  /** The share of the marked row, shown over the middle. */
  readonly share = input<string | null>(null);
  readonly pointed = output<string | null>();
  /** A band or a node was clicked or tapped. */
  readonly chosen = output<string>();

  protected readonly shapes = computed(() =>
    this.drawing().sides.flatMap((side, i) =>
      side.map((shape) => {
        const look = this.look().get(shape.id);
        return {
          ...shape,
          side: i === 0 ? 'is-in' : 'is-out',
          css: `is-flow-${look?.colour ?? 'rest'}${look?.opens ? ' is-link' : ''}`,
        };
      }),
    ),
  );
}
