import {
  type ConnectedPosition,
  CdkConnectedOverlay,
  CdkOverlayOrigin,
} from '@angular/cdk/overlay';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';

import { watchPhone } from '../../core/page/breakpoints';
import type { TagFilterValue, TagKind } from '../../core/tags/tag-filter';
import { TagsStore } from '../../core/tags/tags-store';
import { Button } from '../button/button';
import { Dialogs } from '../dialog/dialog';
import { Icon } from '../icon/icon';
import { TagPicker } from './tag-picker';
import { TagSheet, type TagSheetData } from './tag-sheet';

/**
 * «Тег»: a button that opens the picker (a popover on the CDK overlay, a bottom sheet dialog on the phone) with a key
 * field and the key's values, «Any» first. The screen owns the filter (the `?tag=` of its address) and shows it as a chip
 * with `ws-active-filters` under its toolbar. Focus moves into the picker, stays there, and returns to the button when it closes.
 */
@Component({
  selector: 'ws-tag-filter',
  imports: [Button, CdkConnectedOverlay, CdkOverlayOrigin, CdkTrapFocus, Icon, TagPicker],
  providers: [TagsStore],
  template: `
    <div class="tag-filter-bar">
      <button
        type="button"
        wsButton="soft"
        size="sm"
        cdkOverlayOrigin
        #origin="cdkOverlayOrigin"
        aria-haspopup="dialog"
        [attr.aria-expanded]="open()"
        (click)="toggle()"
      >
        <ws-icon name="tag" [size]="15" /><span i18n="@@tagFilter.button">Tag</span>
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
          class="menu tag-filter-pop tag-filter-pop-overlay"
          role="dialog"
          cdkTrapFocus
          cdkTrapFocusAutoCapture
          i18n-aria-label="@@tagFilter.label"
          aria-label="Tag filter"
        >
          <ws-tag-picker
            [tags]="store.list()"
            [status]="store.status()"
            [value]="value()"
            (pick)="pickAndClose($event)"
          />
        </div>
      </ng-template>
    </div>
  `,
})
export class TagFilter {
  /** What the screen's rows are tagged with: the picker lists the keys of these kinds. */
  readonly kinds = input.required<readonly TagKind[]>();
  readonly value = input<TagFilterValue | null>(null);
  readonly changed = output<TagFilterValue | null>();

  protected readonly store = inject(TagsStore);
  private readonly dialogs = inject(Dialogs);
  private readonly phone = watchPhone();
  protected readonly open = signal(false);
  protected readonly popover = computed(() => this.open() && !this.phone());
  protected readonly positions: ConnectedPosition[] = [
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 6 },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -6 },
  ];
  private sheet: { close(): void } | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.sheet?.close());
  }

  protected toggle(): void {
    if (this.open()) {
      this.open.set(false);
      this.sheet?.close();
      return;
    }
    this.open.set(true);
    void this.store.load(this.kinds(), true);
    if (!this.phone()) return;
    const data: TagSheetData = {
      store: this.store,
      value: this.value,
      pick: (filter) => this.pick(filter),
    };
    const ref = this.dialogs.open<unknown, TagSheetData>(TagSheet, data, {
      sheet: true,
      label: $localize`:@@tagFilter.label:Tag filter`,
    });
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

  protected pickAndClose(filter: TagFilterValue | null): void {
    this.pick(filter);
    this.open.set(false);
  }

  protected pick(filter: TagFilterValue | null): void {
    this.changed.emit(filter);
  }
}
