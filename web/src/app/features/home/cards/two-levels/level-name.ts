import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Icon } from '../../../../ui/icon/icon';
import type { LevelGroup, LevelRow } from './levels';

/** What a row that did not fit counts. */
export type RestOf = 'items' | 'accounts' | 'assets' | 'categories';

/** The name of a row in the legend of a ring: a link, plain text, or how many did not fit. */
@Component({
  selector: 'ws-level-name',
  imports: [Icon, RouterLink],
  template: `
    @let r = row();
    @if (r.rest !== null) {
      <span [class]="css() + ' is-rest'">
        @switch (restOf()) {
          @case ('assets') {
            <ng-container i18n="@@dash.alloc.restAssets"
              >Rest:
              {r.rest, plural, one {{{ r.rest }} asset} other {{{ r.rest }} assets}}</ng-container
            >
          }
          @case ('accounts') {
            <ng-container i18n="@@dash.alloc.restAccounts"
              >Rest:
              {r.rest, plural,
                one {{{ r.rest }} account}
                other {{{ r.rest }} accounts}
              }</ng-container
            >
          }
          @case ('categories') {
            <ng-container i18n="@@dash.restCategories"
              >Rest:
              {r.rest, plural,
                one {{{ r.rest }} category}
                other {{{ r.rest }} categories}
              }</ng-container
            >
          }
          @default {
            <ng-container i18n="@@dash.restFolders"
              >Rest:
              {r.rest, plural, one {{{ r.rest }} item} other {{{ r.rest }} items}}</ng-container
            >
          }
        }
      </span>
    } @else if (r.link && links()) {
      <a [class]="css()" [routerLink]="r.link" [queryParams]="r.query">
        @if (r.folder) {
          <ws-icon name="folder" [size]="16" />
        }
        {{ r.name }}
        @if (r.retired) {
          <span class="pill" i18n="@@dash.archived">archived</span>
        }
      </a>
    } @else {
      <span [class]="css()">
        @if (r.folder) {
          <ws-icon name="folder" [size]="16" />
        }
        {{ r.name }}
        @if (r.retired) {
          <span class="pill" i18n="@@dash.archived">archived</span>
        }
      </span>
    }
  `,
  host: { style: 'display: contents' },
})
export class LevelName {
  readonly row = input.required<LevelRow & Pick<LevelGroup, 'folder'>>();
  readonly css = input.required<'dash-top-name' | 'alloc-part'>();
  readonly restOf = input.required<RestOf>();
  /** A preview has no links. */
  readonly links = input(true);
}
