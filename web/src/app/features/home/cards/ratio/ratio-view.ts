import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Amount } from '../../../../ui/amount/amount';
import { ChartUnpriced } from '../../../../ui/chart/chart-unpriced';
import { Meter } from '../../../../ui/chart/meter';
import { Icon } from '../../../../ui/icon/icon';
import type { CardResult } from '../card-result';

export type RatioResult = Extract<CardResult, { kind: 'ratio' }>;

/** «Співвідношення»: the meter, the two sums, and what the percentage leaves out or lacks. */
@Component({
  selector: 'ws-dash-ratio',
  imports: [Amount, ChartUnpriced, Icon, Meter, RouterLink],
  templateUrl: './ratio-view.html',
  host: { style: 'display: contents' },
})
export class DashRatio {
  readonly ratio = input.required<RatioResult>();
  /** A preview has no links. */
  readonly links = input(true);

  protected readonly goalText = computed(() => {
    const goal = this.ratio().goal;
    if (!goal) return null;
    return goal.kind === 'AtMost'
      ? $localize`:@@dash.ratio.goalAtMost:Goal: at most ${goal.percent}:percent: %`
      : $localize`:@@dash.ratio.goalAtLeast:Goal: at least ${goal.percent}:percent: %`;
  });

  protected readonly stateText = computed(() => {
    const { goal, state } = this.ratio();
    if (!goal || !state) return null;
    if (goal.kind === 'AtMost')
      return state === 'met'
        ? $localize`:@@dash.ratio.within:within the goal`
        : $localize`:@@dash.ratio.above:above the goal`;
    return state === 'met'
      ? $localize`:@@dash.ratio.reached:goal reached`
      : $localize`:@@dash.ratio.notReached:not reached yet`;
  });
}
