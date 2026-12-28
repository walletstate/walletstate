import { CdkTrapFocus } from '@angular/cdk/a11y';
import {
  type ConnectedPosition,
  CdkConnectedOverlay,
  CdkOverlayOrigin,
} from '@angular/cdk/overlay';
import {
  Component,
  DestroyRef,
  type Signal,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';

import type { Card } from '../../api/generated';
import { currencyOptions, stepNames } from '../../core/analytics/currency-options';
import { periodDays } from '../../core/analytics/period-span';
import { stepsFor } from '../../core/analytics/series-points';
import { dayKey } from '../../core/entries/entry-time';
import { periodText } from '../../core/ledger-filter/ledger-chips';
import { emptyLedgerFilter } from '../../core/ledger-filter/ledger-filter';
import { watchPhone } from '../../core/page/breakpoints';
import { Button } from '../../ui/button/button';
import { DIALOG_DATA, DialogRef, Dialogs } from '../../ui/dialog/dialog';
import { Icon } from '../../ui/icon/icon';
import { CardData } from './card-data';
import { followers, isChosen } from './dashboard-view';
import { ViewChoicePanel, type ViewControls, type ViewState } from './view-choice-panel';
import { ViewChoiceRoute } from './view-choice-route';

interface ViewSheetData {
  readonly state: Signal<ViewState>;
  readonly controls: ViewControls;
}

/** The common choice on a phone: a bottom sheet with «Done», like the filters. */
@Component({
  selector: 'ws-view-sheet',
  imports: [Button, ViewChoicePanel],
  template: `
    <span class="sheet-grab" aria-hidden="true"></span>
    <div class="filter-panel-head">
      <h2 i18n="@@dash.view.title">Period, step and currency</h2>
    </div>
    <div class="filter-sheet-scroll">
      <ws-view-choice [state]="data.state()" [controls]="data.controls" />
    </div>
    <div class="filter-sheet-foot">
      <button
        type="button"
        wsButton="primary"
        size="lg"
        (click)="ref.close()"
        i18n="@@ledgerFilter.done"
      >
        Done
      </button>
    </div>
  `,
  host: { class: 'filter-sheet filter-sheet-bottom' },
})
export class ViewSheet {
  protected readonly ref = inject<DialogRef<unknown>>(DialogRef);
  protected readonly data = inject<ViewSheetData>(DIALOG_DATA);
}

/**
 * The one button of a dashboard for the period, the step and the currency of all its cards: it names what is chosen and
 * opens the choice (a popover, a sheet on the phone). Without anything to choose there is no button.
 */
@Component({
  selector: 'ws-view-button',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, CdkTrapFocus, Icon, ViewChoicePanel],
  template: `
    @if (offered()) {
      <div class="popover-anchor">
        <button
          type="button"
          class="btn btn-ghost dash-view-btn"
          [class.is-chosen]="chosen()"
          cdkOverlayOrigin
          #origin="cdkOverlayOrigin"
          aria-haspopup="dialog"
          [attr.aria-expanded]="open()"
          [attr.aria-label]="ariaLabel()"
          (click)="toggle()"
        >
          <ws-icon name="calendar" [size]="16" />
          <span>{{ label() }}</span>
          <ws-icon name="caret" [size]="14" />
        </button>
        <ng-template
          cdkConnectedOverlay
          [cdkConnectedOverlayOrigin]="origin"
          [cdkConnectedOverlayOpen]="popover()"
          [cdkConnectedOverlayPositions]="positions"
          (overlayOutsideClick)="outside($event, origin.elementRef.nativeElement)"
          (overlayKeydown)="escape($event)"
          (detach)="open.set(false)"
        >
          <div
            class="menu dash-view-pop"
            role="dialog"
            cdkTrapFocus
            cdkTrapFocusAutoCapture
            [attr.aria-label]="title"
          >
            <ws-view-choice [state]="state()" [controls]="route" />
          </div>
        </ng-template>
      </div>
    }
  `,
  host: { style: 'display: contents' },
})
export class ViewButton {
  /** The stored cards of the open dashboard. */
  readonly cards = input.required<readonly Card[]>();

  private readonly data = inject(CardData);
  private readonly dialogs = inject(Dialogs);
  protected readonly route = inject(ViewChoiceRoute);
  private readonly phone = watchPhone();
  protected readonly open = signal(false);
  protected readonly popover = computed(() => this.open() && !this.phone());
  protected readonly title = $localize`:@@dash.view.title:Period, step and currency`;
  protected readonly positions: ConnectedPosition[] = [
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 6 },
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 6 },
  ];
  private sheet: { close(): void } | null = null;

  protected readonly state = computed<ViewState>(() => {
    const choice = this.route.choice();
    const counts = followers(this.cards());
    const currencies =
      this.data.walletAssets.status() === 'ready'
        ? currencyOptions(this.data.walletAssets.active(), this.data.reporting())
        : [];
    const days = choice.period && periodDays(choice.period, dayKey(Date.now(), this.data.zone()));
    return {
      choice,
      counts,
      offered: {
        period: counts.period > 0 || choice.period !== null,
        step: counts.step > 0 || choice.step !== null,
        currency: counts.currency > 0 && currencies.length > 1,
      },
      steps: stepsFor(days),
      currencies,
    };
  });

  protected readonly offered = computed(() => {
    const { period, step, currency } = this.state().offered;
    return period || step || currency;
  });
  protected readonly chosen = computed(() => isChosen(this.route.choice()));

  /** «As in the cards», or what is chosen: the period, the step and the currency, the last two named without a period. */
  protected readonly label = computed(() => {
    const { period, step, currency } = this.route.choice();
    if (!period && !step && !currency) return $localize`:@@dash.view.asCards:As in the cards`;
    // Until the wallet's assets are here the currency has no name, only an id.
    const ticker = currency && (this.data.walletAssets.of(currency)?.asset.ticker ?? '…');
    if (period)
      return [
        periodText({ ...emptyLedgerFilter, ...period }),
        step ? stepNames[step] : null,
        ticker,
      ]
        .filter((part) => part)
        .join(' · ');
    if (step) {
      const name = stepNames[step].toLocaleLowerCase();
      const text = $localize`:@@dash.view.stepOnly:Step: ${name}:step:`;
      return ticker ? `${text} · ${ticker}` : text;
    }
    return $localize`:@@dash.view.currencyOnly:Currency: ${ticker}:currency:`;
  });
  protected readonly ariaLabel = computed(() => {
    const label = this.label();
    return $localize`:@@dash.view.button:Period, step and currency: ${label}:choice:`;
  });

  constructor() {
    effect(() => {
      this.phone();
      // The popover and the sheet do not turn into each other: a new layout closes the choice.
      untracked(() => {
        this.open.set(false);
        this.sheet?.close();
      });
    });
    inject(DestroyRef).onDestroy(() => this.sheet?.close());
  }

  protected toggle(): void {
    if (this.open()) {
      this.open.set(false);
      this.sheet?.close();
      return;
    }
    this.open.set(true);
    if (!this.phone()) return;
    const ref = this.dialogs.open<unknown, ViewSheetData>(
      ViewSheet,
      { state: this.state, controls: this.route },
      { sheet: true, label: this.title, autoFocus: 'dialog' },
    );
    this.sheet = ref;
    ref.closed.subscribe(() => {
      this.sheet = null;
      this.open.set(false);
    });
  }

  protected outside(event: MouseEvent, origin: HTMLElement): void {
    if (!origin.contains(event.target as Node)) this.open.set(false);
  }

  protected escape(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    this.open.set(false);
  }
}
