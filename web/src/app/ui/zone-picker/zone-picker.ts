import { CdkTrapFocus } from '@angular/cdk/a11y';
import {
  type ConnectedPosition,
  CdkConnectedOverlay,
  CdkOverlayOrigin,
} from '@angular/cdk/overlay';
import {
  booleanAttribute,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  model,
  signal,
  viewChild,
} from '@angular/core';
import type { FormValueControl } from '@angular/forms/signals';

import { filterZones, utcOffset } from '../../core/wallet/zone-offset';
import { Icon } from '../icon/icon';

let nextPicker = 0;

/**
 * A time zone chosen from a long list: a select-like button showing `zone · UTC±hh:mm`, and under it a popover (a CDK
 * connected overlay as wide as the button) with a search field and the zones that match, each with its offset. From the
 * keyboard: ArrowDown on the button opens it; ArrowUp / ArrowDown in the search field move through the list, Enter picks,
 * Escape closes and returns to the button. The button is named by the field's label and the chosen zone.
 */
@Component({
  selector: 'ws-zone-picker',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, CdkTrapFocus, Icon],
  template: `
    <button
      #trigger
      cdkOverlayOrigin
      #origin="cdkOverlayOrigin"
      type="button"
      class="select zone-btn"
      aria-haspopup="listbox"
      [class.is-error]="wsInvalid()"
      [attr.id]="triggerId()"
      [attr.aria-labelledby]="labelledBy()"
      [attr.aria-expanded]="isOpen()"
      [attr.aria-invalid]="wsInvalid() || null"
      [attr.aria-describedby]="describedBy() ?? null"
      [disabled]="disabled()"
      (click)="toggle()"
      (keydown.arrowDown)="openFromKey($event)"
    >
      <span>{{ value() }}</span>
      <span class="zone-off">{{ offsetOf(value()) }}</span>
    </button>
    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="origin"
      [cdkConnectedOverlayOpen]="isOpen()"
      [cdkConnectedOverlayPositions]="positions"
      [cdkConnectedOverlayWidth]="width()"
      (overlayOutsideClick)="outside($event)"
      (overlayKeydown)="keydown($event)"
      (attach)="focusSearch()"
      (detach)="isOpen.set(false)"
    >
      <div class="menu zone-pop zone-pop-overlay" cdkTrapFocus cdkTrapFocusAutoCapture>
        <div class="search-box">
          <ws-icon name="search" [size]="16" />
          <input
            class="input"
            type="search"
            cdkFocusInitial
            [attr.id]="uid + '-search'"
            autocomplete="off"
            role="combobox"
            i18n-aria-label="@@zone.search"
            aria-label="Search zones"
            aria-expanded="true"
            [attr.aria-controls]="uid + '-list'"
            [attr.aria-activedescendant]="activeId()"
            [value]="query()"
            (input)="typed($event)"
            (keydown.arrowDown)="move($event, 1)"
            (keydown.arrowUp)="move($event, -1)"
            (keydown.enter)="pickActive($event)"
          />
        </div>
        <div
          class="zone-list"
          role="listbox"
          [attr.id]="uid + '-list'"
          i18n-aria-label="@@zone.listLabel"
          aria-label="Time zone"
        >
          @for (zone of shown(); track zone; let i = $index) {
            <button
              type="button"
              class="zone-opt"
              role="option"
              tabindex="-1"
              [attr.id]="uid + '-' + i"
              [class.is-hover]="i === active()"
              [attr.aria-selected]="zone === value()"
              (click)="pick(zone)"
            >
              {{ zone }}<span class="zone-off">{{ offsetOf(zone) }}</span>
            </button>
          } @empty {
            <div class="zone-empty" i18n="@@zone.none">No zone matches.</div>
          }
        </div>
      </div>
    </ng-template>
  `,
})
export class ZonePicker implements FormValueControl<string> {
  readonly value = model('');
  readonly zones = input.required<readonly string[]>();
  readonly disabled = input(false, { transform: booleanAttribute });
  /** The id of the button; the field's label (`<id>-label`) and the chosen zone name it. */
  readonly inputId = input<string>();
  /** The look and the `aria-invalid` of a field with errors; `describedBy` is the id of the error text. */
  readonly wsInvalid = input(false, { transform: booleanAttribute });
  readonly describedBy = input<string>();

  protected readonly uid = `ws-zone-${nextPicker++}`;
  protected readonly isOpen = signal(false);
  protected readonly query = signal('');
  protected readonly active = signal(0);
  protected readonly width = signal(0);
  protected readonly positions: ConnectedPosition[] = [
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 4 },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -4 },
  ];

  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly now = new Date();

  protected readonly triggerId = computed(() => this.inputId() ?? `${this.uid}-button`);
  protected readonly labelledBy = computed(() => `${this.triggerId()}-label ${this.triggerId()}`);

  /** The offsets are read once per list: the browser's zone data is asked for each zone only here. */
  private readonly offsets = computed(
    () => new Map(this.zones().map((z) => [z, utcOffset(z, this.now)] as const)),
  );
  protected readonly shown = computed(() =>
    filterZones(this.zones(), this.offsets(), this.query()),
  );
  protected readonly activeId = computed(() =>
    this.shown().length > 0 ? `${this.uid}-${this.active()}` : null,
  );

  constructor() {
    effect(() => {
      const id = this.activeId();
      if (id) document.getElementById(id)?.scrollIntoView?.({ block: 'nearest' });
    });
  }

  protected offsetOf(zone: string): string {
    return this.offsets().get(zone) ?? utcOffset(zone, this.now);
  }

  protected toggle(): void {
    if (this.isOpen()) this.close(false);
    else this.open();
  }

  protected openFromKey(event: Event): void {
    event.preventDefault();
    if (!this.isOpen()) this.open();
  }

  protected typed(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
    this.active.set(0);
  }

  protected move(event: Event, step: 1 | -1): void {
    event.preventDefault();
    const count = this.shown().length;
    if (count > 0) this.active.set((this.active() + step + count) % count);
  }

  protected pickActive(event: Event): void {
    event.preventDefault();
    const zone = this.shown()[this.active()];
    if (zone) this.pick(zone);
  }

  protected pick(zone: string): void {
    this.value.set(zone);
    this.close(true);
  }

  protected focusSearch(): void {
    document.getElementById(`${this.uid}-search`)?.focus();
  }

  protected keydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    this.close(true);
  }

  protected outside(event: MouseEvent): void {
    if (!this.trigger().nativeElement.contains(event.target as Node)) this.close(false);
  }

  private open(): void {
    this.query.set('');
    this.active.set(Math.max(0, this.zones().indexOf(this.value())));
    this.width.set(this.trigger().nativeElement.offsetWidth);
    this.isOpen.set(true);
  }

  private close(refocus: boolean): void {
    this.isOpen.set(false);
    if (refocus) this.trigger().nativeElement.focus();
  }
}
