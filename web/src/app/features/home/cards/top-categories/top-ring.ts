import { Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';

import { formatAmount } from '../../../../core/format/amount';
import { RingChart, type RingSlice } from '../../../../ui/chart/ring-chart';
import type { TopGroup } from '../card-result';
import { RestId, TopRows } from './top-rows';

/** The rows of one asset as a ring with its legend and what is put inside under it; pointing at a slice or a row, or focusing a row, marks both. */
@Component({
  selector: 'ws-dash-ring',
  imports: [RingChart, TopRows],
  template: `
    <ws-ring-chart
      [slices]="slices()"
      [marked]="marked()"
      (markedChange)="pointed.set($event)"
      (opened)="open($event)"
    >
      @if (middle(); as m) {
        <b>{{ m.share }}</b><span>{{ m.name }}</span>
      } @else {
        <b class="amount" [style.--chars]="total().length">{{ total() }}</b><span>{{
          heading()
        }}</span>
      }
    </ws-ring-chart>
    <div class="dash-legend">
      <ws-dash-top-rows
        [label]="heading() + ' ' + total()"
        [group]="group()"
        [links]="links()"
        [legend]="true"
        [marked]="marked()"
        (pointed)="pointed.set($event)"
        (focused)="focused.set($event)"
      />
      <ng-content />
    </div>
  `,
  host: { class: 'dash-ring' },
})
export class DashRing {
  private readonly router = inject(Router);

  readonly group = input.required<TopGroup>();
  readonly heading = input.required<string>();
  readonly links = input(true);

  protected readonly pointed = signal<string | null>(null);
  protected readonly focused = signal<string | null>(null);
  protected readonly marked = computed(() => {
    const ids = this.slices().map((s) => s.id);
    return [this.pointed(), this.focused()].find((id) => id !== null && ids.includes(id)) ?? null;
  });

  protected readonly total = computed(
    () => formatAmount(this.group().total, this.group().asset).shown,
  );
  protected readonly slices = computed<readonly RingSlice[]>(() => {
    const { rows, rest } = this.group();
    const slices: RingSlice[] = rows.map((r, i) => ({
      id: r.id,
      amount: r.amount,
      part: i + 1,
      opens: this.links() && r.link !== null,
    }));
    return rest
      ? [...slices, { id: RestId, amount: rest.amount, part: null, opens: false }]
      : slices;
  });
  protected readonly middle = computed(() => {
    const id = this.marked();
    const { rows, rest } = this.group();
    if (id === RestId && rest) return { share: rest.share, name: $localize`:@@dash.rest:Rest` };
    return rows.find((r) => r.id === id) ?? null;
  });

  protected open(id: string): void {
    const link = this.group().rows.find((r) => r.id === id)?.link;
    if (link) void this.router.navigate(['/entries'], { queryParams: link });
  }
}
