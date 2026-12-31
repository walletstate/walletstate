import { Component, computed, effect, inject, signal, untracked } from '@angular/core';

import { Button } from '../../ui/button/button';
import { LineChart } from '../../ui/chart/line-chart';
import { errorText } from '../errors/error-text';
import { Wallets } from '../wallet/wallets';
import { type ChartPeriod, priceChartView } from './price-chart-view';
import { PriceSeriesStore } from './price-series-store';
import { sourceLabel } from './price-line';
import { PricesStore } from './prices-store';

/** The price over time of one pair, in the card of prices: the pair, its latest price and change, a period, a line. */
@Component({
  selector: 'ws-price-chart',
  imports: [Button, LineChart],
  templateUrl: './price-chart.html',
})
export class PriceChart {
  protected readonly store = inject(PricesStore);
  protected readonly series = inject(PriceSeriesStore);
  private readonly wallets = inject(Wallets);

  protected readonly marked = signal<number | null>(null);
  protected readonly table = signal(false);

  protected readonly periods: readonly { id: ChartPeriod; label: string }[] = [
    { id: '30d', label: $localize`:@@price.chart.30d:30 days` },
    { id: '6m', label: $localize`:@@price.chart.6m:6 months` },
    { id: '12m', label: $localize`:@@price.chart.12m:12 months` },
    { id: 'all', label: $localize`:@@price.chart.all:All time` },
  ];

  protected readonly view = computed(() => {
    const series = this.series.answer();
    if (!series?.counter) return null;
    return priceChartView(
      series,
      this.store.describe(series.asset),
      this.store.describe(series.counter),
      this.wallets.zone(),
    );
  });

  /** What stands in the chart's place. */
  protected readonly state = computed(() => {
    const status = this.series.status();
    if (status !== 'ready') return status;
    const view = this.view();
    if (!view) return 'few';
    if (view.state === 'none') return this.store.filtered() ? 'noSources' : 'few';
    return view.state;
  });

  protected readonly periodShown = computed(() => this.state() !== 'few' || !!this.view()?.more);

  /** «1 DUBHAI у ₴»; after a failure only when the pair drawn before is still the one asked for. */
  protected readonly pair = computed(() => {
    const view = this.view();
    if (!view || this.store.counter() !== this.series.answered()) return '';
    return $localize`:@@price.chart.pair:1 ${view.unit}:unit: in ${view.counter}:counter:`;
  });

  protected readonly sources = computed(() =>
    this.store.filtered() ? this.store.on().map(sourceLabel).join(', ') : '',
  );

  protected readonly failure = computed(() => {
    const failure = this.series.failure();
    return failure ? errorText(failure) : null;
  });

  constructor() {
    effect(() => {
      this.series.answer();
      untracked(() => this.marked.set(null));
    });
  }
}
