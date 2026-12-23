import { NgTemplateOutlet } from '@angular/common';
import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Amount } from '../../../../ui/amount/amount';
import { Icon } from '../../../../ui/icon/icon';
import type { TopGroup } from '../card-result';

/** The id of «Решта» among the rows of a group. */
export const RestId = 'rest';

/** The ranked rows of one asset: with bars, or as the legend of a ring with the colours of its slices. */
@Component({
  selector: 'ws-dash-top-rows',
  imports: [Amount, Icon, NgTemplateOutlet, RouterLink],
  template: `
    <ol class="dash-top" role="list" [attr.aria-label]="label()">
      @for (row of group().rows; track row.id; let i = $index) {
        <li
          [class.is-marked]="legend() && row.id === marked()"
          (pointerenter)="pointed.emit(row.id)"
          (pointerleave)="pointed.emit(null)"
          (focusin)="focused.emit(row.id)"
          (focusout)="focused.emit(null)"
        >
          @if (legend()) {
            <i [class]="'ring-key is-part-' + (i + 1)" aria-hidden="true"></i>
          }
          @if (row.link && links()) {
            <a class="dash-top-name" routerLink="/entries" [queryParams]="row.link">
              <ng-container *ngTemplateOutlet="name; context: { row: row }" />
            </a>
          } @else {
            <span class="dash-top-name">
              <ng-container *ngTemplateOutlet="name; context: { row: row }" />
            </span>
          }
          <ws-amount [value]="row.amount" [asset]="group().asset" [exact]="false" />
          <span class="dash-share">{{ row.share }}</span>
          @if (!legend()) {
            <span class="dash-bar-track" aria-hidden="true"
              ><span [style.--share]="row.bar"></span
            ></span>
          }
        </li>
      }
      @if (group().rest; as rest) {
        <li
          [class.is-marked]="legend() && restId === marked()"
          (pointerenter)="pointed.emit(restId)"
          (pointerleave)="pointed.emit(null)"
        >
          @if (legend()) {
            <i class="ring-key is-part-rest" aria-hidden="true"></i>
          }
          <span class="dash-top-name is-rest">
            @if (rest.folders) {
              <ng-container i18n="@@dash.restFolders"
                >Rest:
                {rest.count, plural,
                  one {{{ rest.count }} item}
                  other {{{ rest.count }} items}
                }</ng-container
              >
            } @else {
              <ng-container i18n="@@dash.restCategories"
                >Rest:
                {rest.count, plural,
                  one {{{ rest.count }} category}
                  other {{{ rest.count }} categories}
                }</ng-container
              >
            }
          </span>
          <ws-amount [value]="rest.amount" [asset]="group().asset" [exact]="false" />
          <span class="dash-share">{{ rest.share }}</span>
          @if (!legend()) {
            <span class="dash-bar-track is-rest" aria-hidden="true"
              ><span [style.--share]="rest.bar"></span
            ></span>
          }
        </li>
      }
    </ol>
    <ng-template #name let-row="row">
      @if (row.folder) {
        <ws-icon name="folder" [size]="16" />
      }
      {{ row.name }}
      @if (row.retired) {
        <span class="pill" i18n="@@dash.archived">archived</span>
      }
    </ng-template>
  `,
  host: { style: 'display: contents' },
})
export class TopRows {
  readonly group = input.required<TopGroup>();
  /** Names the list where no heading above it does. */
  readonly label = input<string | null>(null);
  /** A preview has no links. */
  readonly links = input(true);
  /** The rows are the legend of a ring. */
  readonly legend = input(false);
  readonly marked = input<string | null>(null);
  readonly pointed = output<string | null>();
  readonly focused = output<string | null>();

  protected readonly restId = RestId;
}
