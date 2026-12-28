import { CdkDragHandle } from '@angular/cdk/drag-drop';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import {
  Component,
  ElementRef,
  afterRenderEffect,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import type { Card } from '../../api/generated';
import type { AmountAsset } from '../../core/format/amount';
import { Amount } from '../../ui/amount/amount';
import { Button, IconButton } from '../../ui/button/button';
import { BarChart } from '../../ui/chart/bar-chart';
import { ChartUnpriced } from '../../ui/chart/chart-unpriced';
import { OwnPricedNote } from '../../ui/chart/own-priced-note';
import { LineChart } from '../../ui/chart/line-chart';
import { Icon } from '../../ui/icon/icon';
import { CardData } from './card-data';
import { AllocationView } from './cards/allocation/allocation-view';
import { type CardSize, measure, sizeAfterDrag } from './card-resize';
import { cardName, kindOf } from './cards/card-kinds';
import { DashEntries } from './cards/entries/entries-view';
import { DashFilter } from './cards/filter-head';
import { DashFlow } from './cards/income-expenses/flow-view';
import { flowsChartView } from './cards/income-expenses-trend/income-expenses-trend-view';
import { netWorthChartView } from './cards/net-worth-trend/net-worth-trend-view';
import { DashTop } from './cards/top-categories/top-view';
import { DashPayments } from './cards/upcoming-payments/payments-view';
import { MaxHeight, Widths, isPlaceholder } from './cards/card-model';
import type { CardResult } from './cards/card-result';
import { type ViewChoice, followsStep, keepsOwnPeriod, shownContent } from './dashboard-view';

/** What the menu of a card asks for besides moving and setting up. */
export type ResizeStep = 'wider' | 'narrower' | 'taller' | 'shorter';

/**
 * A card of a dashboard: its title and body in the dashboard's grid, with the grip, the menu and the corner to resize
 * in edit mode. The body is decided by the card's kind from the shared wallet data; this draws the result, including
 * loading, failure and «nothing chosen exists».
 */
@Component({
  selector: 'ws-dash-card',
  imports: [
    AllocationView,
    Amount,
    BarChart,
    Button,
    CdkDragHandle,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    DashEntries,
    DashFilter,
    DashFlow,
    DashPayments,
    DashTop,
    ChartUnpriced,
    OwnPricedNote,
    Icon,
    IconButton,
    LineChart,
    RouterLink,
  ],
  templateUrl: './card-frame.html',
  host: {
    role: 'region',
    '[class]': 'classes()',
    '[style.--dash-h]': 'shown().height',
    '[attr.aria-label]': 'name()',
  },
})
export class CardFrame {
  private readonly data = inject(CardData);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** The stored card: its size, title and settings. */
  readonly card = input.required<Card>();
  /** What the dashboard is looked at with; none shows the card as it is stored. */
  readonly view = input<ViewChoice | null>(null);
  readonly editing = input(false, { transform: booleanAttribute });
  readonly first = input(false, { transform: booleanAttribute });
  readonly last = input(false, { transform: booleanAttribute });
  /** Drawn as a preview: nothing in it leads elsewhere. */
  readonly previewing = input(false, { transform: booleanAttribute });
  /** The corner and the menu's size actions work only where the grid can be dragged. */
  readonly resizable = input(false, { transform: booleanAttribute });

  /** The card's settings are to be opened. */
  readonly configure = output();
  readonly remove = output();
  readonly earlier = output();
  readonly later = output();
  readonly step = output<ResizeStep>();
  readonly resized = output<CardSize>();

  private readonly body = viewChild<ElementRef<HTMLElement>>('body');
  private readonly menuButton = viewChild<ElementRef<HTMLElement>>('menuButton');

  protected readonly kind = computed(() => kindOf(this.card()));
  protected readonly placeholder = computed(() => isPlaceholder(this.card()));
  protected readonly live = signal<CardSize | null>(null);
  protected readonly shown = computed(() => this.live() ?? this.card());
  protected readonly classes = computed(() => `card dash-card dash-w-${this.shown().width}`);
  protected readonly overflows = signal(false);
  protected readonly dot = ' · ';
  protected readonly approx = '≈ ';

  protected units(assets: readonly AmountAsset[]): string {
    return assets.map((a) => a.symbol ?? a.ticker).join(', ');
  }

  readonly name = computed(() => cardName(this.card()));

  /** What the card shows: its content with the common choice over it. */
  private readonly content = computed(() => shownContent(this.card().content, this.view()));
  /** Marked while a period or a step is chosen that the card does not take. */
  protected readonly ownMark = computed(() => {
    const view = this.view();
    return !!(view && (view.period || view.step)) && keepsOwnPeriod(this.card().content);
  });
  /** The step shown is the dashboard's, not one of the card's settings. */
  protected readonly dashboardStep = computed(
    () => !!this.view()?.step && followsStep(this.card().content),
  );

  protected readonly result = computed<CardResult>(() => {
    const kind = this.kind();
    if (kind) return kind.present(this.content(), this.data);
    return { kind: this.placeholder() ? 'unsupported' : 'unknown' };
  });

  /** The table and the marked point of a chart belong to the card on the screen; they are not saved. */
  protected readonly table = signal(false);
  protected readonly marked = linkedSignal<unknown, number | null>({
    source: () => this.content(),
    computation: () => null,
  });
  protected readonly netWorthChart = computed(() => {
    const r = this.result();
    return r.kind === 'netWorthChart' ? netWorthChartView(r.series, r.unitOf, r.nameOf) : null;
  });
  protected readonly flowsChart = computed(() => {
    const r = this.result();
    return r.kind === 'flowsChart' ? flowsChartView(r.series, r.show, r.unitOf) : null;
  });
  protected readonly unpricedLabel = $localize`:@@dash.unpriced:Not counted:`;
  protected readonly ownPricedLabel = $localize`:@@dash.ownPriced:By own prices:`;
  protected readonly marketQualifier = $localize`:@@analytics.byMarket:at market prices`;

  protected readonly menuLabel = computed(() => {
    const name = this.name();
    return $localize`:@@dash.cardActions:Actions for card “${name}:name:”`;
  });
  protected readonly canWider = computed(() => this.card().width < Math.max(...Widths));
  protected readonly canNarrower = computed(() => this.card().width > Math.min(...Widths));
  protected readonly canTaller = computed(() => this.card().height < MaxHeight);
  protected readonly canShorter = computed(() => this.card().height > 1);
  protected readonly sizeText = computed(() => {
    const { width, height } = this.shown();
    return `${width} × ${height}`;
  });

  private resizing: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly geometry: NonNullable<ReturnType<typeof measure>>;
  } | null = null;

  constructor() {
    effect((onCleanup) => {
      const kind = this.kind();
      if (!kind) return;
      const needs = kind.needs(this.content());
      const releases = untracked(() => needs.map((n) => this.data.ensure(n)));
      onCleanup(() => releases.forEach((release) => release()));
    });
    afterRenderEffect(() => {
      this.result();
      const body = this.body()?.nativeElement;
      if (body) this.overflows.set(body.scrollHeight > body.clientHeight + 1);
    });
    afterRenderEffect(() => {
      const body = this.body()?.nativeElement;
      if (!body || typeof ResizeObserver === 'undefined') return undefined;
      const observer = new ResizeObserver(() =>
        this.overflows.set(body.scrollHeight > body.clientHeight + 1),
      );
      observer.observe(body);
      return () => observer.disconnect();
    });
  }

  /** Puts the focus back on the card after it moved. */
  focusMenu(): void {
    this.menuButton()?.nativeElement.focus();
  }

  protected retry(): void {
    this.data.retry();
  }

  protected reload(): void {
    location.reload();
  }

  protected startResize(event: PointerEvent): void {
    const grid = this.host.nativeElement.parentElement;
    const geometry = grid ? measure(grid) : undefined;
    if (!geometry) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    const { width, height } = this.host.nativeElement.getBoundingClientRect();
    this.resizing = {
      x: event.clientX,
      y: event.clientY,
      width,
      height,
      geometry,
    };
    this.live.set({ width: this.card().width, height: this.card().height });
  }

  protected dragResize(event: PointerEvent): void {
    const r = this.resizing;
    if (!r) return;
    const { width, height } = this.card();
    this.live.set(
      sizeAfterDrag(
        { width, height, pxWidth: r.width, pxHeight: r.height },
        event.clientX - r.x,
        event.clientY - r.y,
        r.geometry,
      ),
    );
  }

  protected endResize(event: PointerEvent, commit: boolean): void {
    if (!this.resizing) return;
    (event.currentTarget as HTMLElement).releasePointerCapture?.(event.pointerId);
    const size = this.live();
    this.resizing = null;
    this.live.set(null);
    if (commit && size) this.resized.emit(size);
  }
}
