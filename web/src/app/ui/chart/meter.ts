import { Component, computed, input } from '@angular/core';

const Centre = 100;
const Radius = 80;

function point(radius: number, value: number, top: number): string {
  const angle = (Math.PI * value) / top;
  return `${(Centre - radius * Math.cos(angle)).toFixed(2)} ${(Centre - radius * Math.sin(angle)).toFixed(2)}`;
}

const arc = (to: number, top: number): string =>
  `M${point(Radius, 0, top)}A${Radius} ${Radius} 0 0 1 ${point(Radius, to, top)}`;

const mark = (from: number, to: number, value: number, top: number): string =>
  `M${point(from, value, top)}L${point(to, value, top)}`;

/** The drawing of a half-circle meter from 0 to the largest of 100 %, the value and the goal. */
export function meterShape(value: number | null, goal: number | null) {
  const top = Math.max(100, value ?? 0, goal ?? 0);
  const angle = (Math.PI * 100) / top;
  return {
    track: arc(top, top),
    value: value ? arc(value, top) : null,
    goal: goal ? mark(67, 94, goal, top) : null,
    // A mark at 100 % only where the meter goes beyond it; its label stands outside the arc, in percent of the drawing.
    hundred:
      top > 100
        ? {
            path: mark(70, 90, 100, top),
            left: `${((100 - 97 * Math.cos(angle)) / 2).toFixed(1)}%`,
            top: `${((100 - 97 * Math.sin(angle)) / 1.12 + 7).toFixed(1)}%`,
            end: top < 200,
          }
        : null,
  };
}

/**
 * A half-circle meter of a percentage with a mark at the goal. The drawing is hidden from screen readers; the percentage
 * under it is text, and the page says the rest.
 */
@Component({
  selector: 'ws-meter',
  template: `
    @let s = shape();
    <div class="meter-drawing" aria-hidden="true">
      <svg viewBox="0 0 200 112">
        <path class="meter-track" [attr.d]="s.track" />
        @if (s.value) {
          <path class="meter-value" [attr.d]="s.value" />
        }
        @if (s.hundred) {
          <path class="meter-hundred" [attr.d]="s.hundred.path" />
        }
        @if (s.goal) {
          <path class="meter-goal" [attr.d]="s.goal" />
        }
      </svg>
      @if (s.hundred; as h) {
        <span class="meter-mark" [class.is-end]="h.end" [style.left]="h.left" [style.top]="h.top"
          >100 %</span
        >
      }
    </div>
    <p class="meter-percent">
      <b [class.is-none]="text() === null">{{ text() ?? '—' }}</b>
    </p>
  `,
  host: {
    class: 'meter',
    '[class.is-met]': "state() === 'met'",
    '[class.is-missed]': "state() === 'missed'",
  },
})
export class Meter {
  /** The percentage as a number, for the arc; null draws an empty meter. */
  readonly value = input.required<number | null>();
  /** The percentage as it reads. */
  readonly text = input.required<string | null>();
  readonly goal = input<number | null>(null);
  readonly state = input<'met' | 'missed' | null>(null);

  protected readonly shape = computed(() => meterShape(this.value(), this.goal()));
}
