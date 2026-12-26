import { Component, computed, input, model, output } from '@angular/core';

import { ringSector, ringTurns } from './ring-chart';

export interface RingSector {
  readonly id: string;
  readonly amount: string;
  readonly opens: boolean;
}

/** A sector of the inner ring with the sectors of the outer one that lie over it. */
export interface RingGroup {
  readonly id: string;
  /** The colour by rank (1 to 8), or none for the neutral one. */
  readonly part: number | null;
  readonly opens: boolean;
  readonly parts: readonly RingSector[];
}

/** A group, or one of its parts. */
export interface RingMark {
  readonly group: string;
  readonly part: string | null;
}

const Radii = { inner: [79, 62], outer: [98, 82] } as const;

/**
 * The outlines of both rings: the outer sectors decide the angles, so that each inner sector spans exactly its outer
 * ones, however small they are.
 */
export function doubleRing(groups: readonly (readonly string[])[]): readonly {
  readonly path: string;
  readonly parts: readonly string[];
}[] {
  const turns = ringTurns(groups.flat());
  let at = 0;
  let next = 0;
  return groups.map((parts) => {
    const from = at;
    const paths = parts.map(() => {
      const start = at;
      at += turns[next++] ?? 0;
      return ringSector(...Radii.outer, start, at);
    });
    return { path: ringSector(...Radii.inner, from, at), parts: paths };
  });
}

/** Two rings with the page's words in the middle; hidden from screen readers and without a tab stop, as `ws-ring-chart`. */
@Component({
  selector: 'ws-double-ring',
  template: `
    <svg viewBox="0 0 200 200">
      @for (group of drawn(); track group.id) {
        <path
          class="ring-slice"
          [class]="group.css"
          [class.is-link]="group.opens"
          [class.is-marked]="marked()?.group === group.id"
          [attr.d]="group.path"
          (pointerenter)="marked.set({ group: group.id, part: null })"
          (pointerleave)="marked.set(null)"
          (click)="open(group.opens, group.id, null)"
        />
        @for (sector of group.parts; track sector.id) {
          <path
            class="ring-slice"
            [class]="sector.css"
            [class.is-link]="sector.opens"
            [class.is-marked]="
              marked()?.group === group.id &&
              (marked()?.part === null || marked()?.part === sector.id)
            "
            [attr.d]="sector.path"
            (pointerenter)="
              marked.set({ group: group.id, part: group.parts.length > 1 ? sector.id : null })
            "
            (pointerleave)="marked.set(null)"
            (click)="open(sector.opens, group.id, sector.id)"
          />
        }
      }
    </svg>
    <p class="ring-middle"><ng-content /></p>
  `,
  host: { class: 'ring is-double', 'aria-hidden': 'true', '[class.is-marked]': 'anyMarked()' },
})
export class DoubleRing {
  readonly groups = input.required<readonly RingGroup[]>();
  readonly marked = model<RingMark | null>(null);
  readonly opened = output<RingMark>();

  protected readonly drawn = computed(() => {
    const groups = this.groups();
    const paths = doubleRing(groups.map((g) => g.parts.map((p) => p.amount)));
    return groups.map((g, i) => ({
      id: g.id,
      opens: g.opens,
      css: `is-part-${g.part ?? 'rest'}`,
      path: paths[i]?.path,
      parts: g.parts.map((p, j) => ({
        ...p,
        css: `is-part-${g.part ?? 'rest'} is-shade-${j + 1}`,
        path: paths[i]?.parts[j],
      })),
    }));
  });
  protected readonly anyMarked = computed(() =>
    this.groups().some((g) => g.id === this.marked()?.group),
  );

  protected open(opens: boolean, group: string, part: string | null): void {
    if (opens) this.opened.emit({ group, part });
  }
}
