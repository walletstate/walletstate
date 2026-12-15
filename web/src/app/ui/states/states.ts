import { Component, computed, input, output } from '@angular/core';

import { errorText } from '../../core/errors/error-text';
import type { ApiFailure, ErrorEnvelope } from '../../core/http/api-failure';
import { Button } from '../button/button';
import { Icon } from '../icon/icon';
import type { IconName } from '../icon/icons';

/** Empty list: what the list is for and the action that creates the first item. */
@Component({
  selector: 'ws-empty',
  imports: [Icon],
  template: `
    <div class="empty-mark"><ws-icon [name]="icon()" [size]="22" /></div>
    <h3>{{ heading() }}</h3>
    <p>{{ text() }}</p>
    <ng-content />
  `,
  host: { class: 'card empty' },
})
export class Empty {
  readonly icon = input<IconName>('inbox');
  readonly heading = input.required<string>();
  readonly text = input.required<string>();
}

/** Skeleton rows while a list loads. */
@Component({
  selector: 'ws-skeleton-rows',
  template: `
    @for (row of rows(); track row) {
      <div class="row">
        <div class="skeleton skeleton-mark"></div>
        <div class="row-main">
          <div class="skeleton skeleton-title"></div>
          <div class="skeleton skeleton-sub"></div>
        </div>
        <div class="skeleton skeleton-amount"></div>
      </div>
    }
  `,
  host: { class: 'card list', 'aria-busy': 'true', '[attr.aria-label]': 'label' },
})
export class SkeletonRows {
  readonly count = input(3);
  protected readonly rows = computed(() => Array.from({ length: this.count() }, (_, i) => i));
  protected readonly label = $localize`:@@state.loading:Loading`;
}

/** Failed load: what failed, the error text, a retry and the request id to quote. */
@Component({
  selector: 'ws-error-state',
  imports: [Button],
  template: `
    <h3>{{ heading() }}</h3>
    <p>{{ text().message }}</p>
    @if (text().requestId; as id) {
      <p class="request-id"><span i18n="@@state.requestId">Request:</span> {{ id }}</p>
    }
    <button type="button" wsButton="ghost" (click)="retry.emit()" i18n="@@state.retry">
      Try again
    </button>
  `,
  host: { class: 'card error-state', role: 'alert' },
})
export class ErrorState {
  readonly heading = input.required<string>();
  readonly failure = input.required<ApiFailure<ErrorEnvelope>>();
  readonly retry = output();

  protected readonly text = computed(() => errorText(this.failure()));
}
