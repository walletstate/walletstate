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

import type { AssetId } from '../../api/generated';
import { Chip } from '../../ui/chip/chip';
import { Icon } from '../../ui/icon/icon';
import type { PriceChoice } from './price-dialog';

let nextSelect = 0;

const monogram = (c: PriceChoice): string => c.ticker.slice(0, 3).toLocaleUpperCase('uk-UA');

/**
 * An asset chosen from a list that can be long: a select-like button with the asset's chip and name, and under it a
 * popover (as wide as the button) with a search field and the matching assets. It follows `ws-zone-picker`: ArrowDown
 * on the button opens it; ArrowUp / ArrowDown in the search move through the list, Enter picks, Escape closes and
 * returns to the button. The button is named by the field's label and the chosen asset.
 */
@Component({
  selector: 'ws-asset-select',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, CdkTrapFocus, Chip, Icon],
  template: `
    <button
      #trigger
      cdkOverlayOrigin
      #origin="cdkOverlayOrigin"
      type="button"
      class="select zone-btn"
      aria-haspopup="dialog"
      [attr.id]="triggerId()"
      [attr.aria-labelledby]="labelledBy()"
      [attr.aria-expanded]="isOpen()"
      [disabled]="disabled()"
      (click)="toggle()"
      (keydown.arrowDown)="openFromKey($event)"
    >
      @if (chosen(); as c) {
        <ws-chip asset size="sm">{{ monogram(c) }}</ws-chip>
        <span>{{ c.ticker }} · {{ c.name }}</span>
      }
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
            i18n-aria-label="@@ledgerFilter.search.asset"
            aria-label="Search for an asset"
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
          i18n-aria-label="@@price.asset"
          aria-label="Asset"
        >
          @for (o of shown(); track o.id; let i = $index) {
            <button
              type="button"
              class="zone-opt"
              role="option"
              tabindex="-1"
              [attr.id]="uid + '-' + i"
              [class.is-hover]="i === active()"
              [attr.aria-selected]="o.id === value()"
              (click)="pick(o)"
            >
              <ws-chip asset size="sm">{{ monogram(o) }}</ws-chip>
              <span>{{ o.ticker }} · {{ o.name }}</span>
            </button>
          } @empty {
            <div class="zone-empty" i18n="@@picker.none.global">No matching assets</div>
          }
        </div>
      </div>
    </ng-template>
  `,
})
export class AssetSelect {
  readonly value = model<AssetId | ''>('');
  readonly options = input.required<readonly PriceChoice[]>();
  readonly disabled = input(false, { transform: booleanAttribute });
  /** The id of the button; the field's label (`<id>-label`) and the chosen asset name it. */
  readonly inputId = input<string>();

  protected readonly monogram = monogram;
  protected readonly uid = `ws-asset-${nextSelect++}`;
  protected readonly isOpen = signal(false);
  protected readonly query = signal('');
  protected readonly active = signal(0);
  protected readonly width = signal(0);
  protected readonly positions: ConnectedPosition[] = [
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 4 },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -4 },
  ];

  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');

  protected readonly triggerId = computed(() => this.inputId() ?? `${this.uid}-button`);
  protected readonly labelledBy = computed(() => `${this.triggerId()}-label ${this.triggerId()}`);
  protected readonly chosen = computed(() => this.options().find((o) => o.id === this.value()));
  protected readonly shown = computed(() => {
    const text = this.query().trim().toLowerCase();
    return this.options().filter(
      (o) => text === '' || `${o.ticker} ${o.name}`.toLowerCase().includes(text),
    );
  });
  protected readonly activeId = computed(() =>
    this.shown().length > 0 ? `${this.uid}-${this.active()}` : null,
  );

  constructor() {
    effect(() => {
      const id = this.activeId();
      if (id) document.getElementById(id)?.scrollIntoView?.({ block: 'nearest' });
    });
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
    const option = this.shown()[this.active()];
    if (option) this.pick(option);
  }

  protected pick(option: PriceChoice): void {
    this.value.set(option.id);
    this.close(true);
  }

  protected focusSearch(): void {
    document.getElementById(`${this.uid}-search`)?.focus();
  }

  protected keydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    this.close(true);
  }

  protected outside(event: MouseEvent): void {
    if (!this.trigger().nativeElement.contains(event.target as Node)) this.close(false);
  }

  private open(): void {
    this.query.set('');
    this.active.set(
      Math.max(
        0,
        this.options().findIndex((o) => o.id === this.value()),
      ),
    );
    this.width.set(this.trigger().nativeElement.offsetWidth);
    this.isOpen.set(true);
  }

  private close(refocus: boolean): void {
    this.isOpen.set(false);
    if (refocus) this.trigger().nativeElement.focus();
  }
}
