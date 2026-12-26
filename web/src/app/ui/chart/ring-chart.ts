import { Component, computed, input, model, output } from '@angular/core';

/** A slice: its amount as the API returns it, and its colour by rank (1 to 8), or none for the neutral one. */
export interface RingSlice {
  readonly id: string;
  readonly amount: string;
  readonly part: number | null;
  /** Choosing the slice opens something. */
  readonly opens: boolean;
}

const Centre = 100;
const Outer = 98;
const Inner = 68;
/** A smaller slice is drawn as three degrees: the gaps beside it cover about half of that. */
const Least = 3 / 360;

function point(radius: number, turn: number): string {
  const angle = 2 * Math.PI * turn;
  return `${(Centre + radius * Math.sin(angle)).toFixed(2)} ${(Centre - radius * Math.cos(angle)).toFixed(2)}`;
}

const circle = (radius: number, sweep: 0 | 1): string =>
  `M${point(radius, 0)}A${radius} ${radius} 0 1 ${sweep} ${point(radius, 0.5)}` +
  `A${radius} ${radius} 0 1 ${sweep} ${point(radius, 0)}Z`;

/** The outline between two turns of the ring of these radii; a whole turn is the full circle. */
export function ringSector(outer: number, inner: number, from: number, to: number): string {
  if (to - from > 1 - 1e-6) return circle(outer, 1) + circle(inner, 0);
  const large = to - from > 0.5 ? 1 : 0;
  return (
    `M${point(outer, from)}A${outer} ${outer} 0 ${large} 1 ${point(outer, to)}` +
    `L${point(inner, to)}A${inner} ${inner} 0 ${large} 0 ${point(inner, from)}Z`
  );
}

/** The parts of positive amounts as turns, none thinner than can be seen; together one turn. */
export function ringTurns(amounts: readonly string[]): readonly number[] {
  const sum = (of: readonly number[]) => of.reduce((a, b) => a + b, 0);
  const numbers = amounts.map(Number);
  const whole = sum(numbers);
  const drawn = numbers.map((n) => Math.max(n / whole, Least));
  const turn = sum(drawn);
  return drawn.map((part) => part / turn);
}

/** The outlines of positive amounts as parts of one ring, clockwise from the top. */
export function ringPaths(amounts: readonly string[]): readonly string[] {
  if (amounts.length === 1) return [ringSector(Outer, Inner, 0, 1)];
  let at = 0;
  return ringTurns(amounts).map((part) => {
    const from = at;
    at += part;
    return ringSector(Outer, Inner, from, at);
  });
}

/**
 * A ring of shares with the page's words in the middle. It is hidden from screen readers and has no tab stop: the page
 * lists the same slices beside it as text and marks them by the keyboard.
 */
@Component({
  selector: 'ws-ring-chart',
  template: `
    <svg viewBox="0 0 200 200">
      @for (slice of drawn(); track slice.id) {
        <path
          class="ring-slice"
          [class]="slice.css"
          [class.is-link]="slice.opens"
          [class.is-marked]="slice.id === marked()"
          [attr.d]="slice.path"
          (pointerenter)="marked.set(slice.id)"
          (pointerleave)="marked.set(null)"
          (click)="open(slice)"
        />
      }
    </svg>
    <p class="ring-middle"><ng-content /></p>
  `,
  host: { class: 'ring', 'aria-hidden': 'true', '[class.is-marked]': 'anyMarked()' },
})
export class RingChart {
  readonly slices = input.required<readonly RingSlice[]>();
  readonly marked = model<string | null>(null);
  readonly opened = output<string>();

  protected readonly drawn = computed(() => {
    const paths = ringPaths(this.slices().map((s) => s.amount));
    return this.slices().map((s, i) => ({
      ...s,
      path: paths[i],
      css: `is-part-${s.part ?? 'rest'}`,
    }));
  });
  protected readonly anyMarked = computed(() => this.slices().some((s) => s.id === this.marked()));

  protected open(slice: RingSlice): void {
    if (slice.opens) this.opened.emit(slice.id);
  }
}
