import { NgTemplateOutlet } from '@angular/common';
import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Amount } from '../../../../ui/amount/amount';
import { Icon } from '../../../../ui/icon/icon';
import type { PaymentRow, PaymentsHead } from '../card-result';

/**
 * The head of «Найближчі виплати» and its payments: to record, then ahead. What is put inside follows as a sibling of the
 * head, so the design's `.dash-sub ~ .dash-message` reaches it.
 */
@Component({
  selector: 'ws-dash-payments',
  imports: [Amount, Icon, NgTemplateOutlet, RouterLink],
  template: `
    @let h = head();
    <div class="dash-sub">
      <p class="dash-period">
        <b i18n="@@dash.nextDays">Next {{ h.days }} days</b>
      </p>
      @if (links()) {
        <p class="dash-links">
          <a routerLink="/subjects/instruments" i18n="@@dash.toInstruments">Instruments</a>
        </p>
      }
    </div>
    @if (h.narrowing) {
      <p class="dash-filter">
        <ws-icon name="filters" [size]="14" />
        <span>{{ h.narrowing }}</span>
      </p>
    }
    @if (due().length > 0) {
      <p class="dash-group">
        <span i18n="@@dash.toRecord">To record</span>
        <span class="pill pill-accent">{{ dueCount() }}</span>
      </p>
      <ng-container *ngTemplateOutlet="list; context: { rows: due() }" />
    }
    @if (ahead().length > 0) {
      <p class="dash-group" i18n="@@dash.ahead">Ahead</p>
      <ng-container *ngTemplateOutlet="list; context: { rows: ahead() }" />
    }
    @if (rest() > 0) {
      <p class="dash-more">
        <span i18n="@@dash.morePayments">{rest(), plural,
          one {{{ rest() }} more payment}
          other {{{ rest() }} more payments}
        }</span>
        @if (links()) {
          {{ dot }}<a routerLink="/subjects/instruments" i18n="@@dash.showAll">show all</a>
        }
      </p>
    }
    <ng-content />
    <ng-template #list let-rows="rows">
      <ul class="dash-lines">
        @for (row of rows; track row.key) {
          <li class="dash-line">
            <span class="dash-line-text">
              @if (links()) {
                <a class="dash-line-name" [routerLink]="['/subjects', row.subject]">{{
                  row.name
                }}</a>
              } @else {
                <span class="dash-line-name">{{ row.name }}</span>
              }
              <span class="dash-line-sub"
                >{{ row.what }} · {{ row.ago === null ? row.date : row.date + ',' }}
                @if (row.ago !== null) {
                  <span i18n="@@dash.ago">{row.ago, plural,
                    =0 {today}
                    one {{{ row.ago }} day ago}
                    other {{{ row.ago }} days ago}
                  }</span>
                }
              </span>
            </span>
            <span class="dash-line-sums">
              @if (row.amount; as money) {
                <ws-amount [value]="money.amount" [asset]="money.asset" />
              }
              @if (row.note === 'forecast') {
                <span class="dash-line-value" i18n="@@dash.forecast">forecast</span>
              } @else if (row.note === 'unknown') {
                <span class="dash-line-value" i18n="@@dash.amountUnknown">amount unknown</span>
              }
            </span>
          </li>
        }
      </ul>
    </ng-template>
  `,
  host: { style: 'display: contents' },
})
export class DashPayments {
  readonly head = input.required<PaymentsHead>();
  readonly dueCount = input(0);
  readonly due = input<readonly PaymentRow[]>([]);
  readonly ahead = input<readonly PaymentRow[]>([]);
  readonly rest = input(0);
  /** A preview has no links. */
  readonly links = input(true);
  protected readonly dot = '· ';
}
