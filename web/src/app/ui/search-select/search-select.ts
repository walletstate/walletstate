import { CdkTrapFocus } from '@angular/cdk/a11y';
import {
  type ConnectedPosition,
  CdkConnectedOverlay,
  CdkOverlayOrigin,
} from '@angular/cdk/overlay';
import { NgTemplateOutlet } from '@angular/common';
import {
  booleanAttribute,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  output,
  signal,
  type TemplateRef,
  viewChild,
} from '@angular/core';

import { Icon } from '../icon/icon';

let nextSelect = 0;

/**
 * A select for a list that can be long: a select-like button with the projected content, and under it a popover (a CDK
 * connected overlay as wide as the button) with a search field and the options that match. From the keyboard: ArrowDown
 * on the button opens it; ArrowUp / ArrowDown in the search field move through the list, Enter picks, Escape closes and
 * returns to the button. The button is named by the field's label and the chosen option.
 */
@Component({
  selector: 'ws-search-select',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, CdkTrapFocus, Icon, NgTemplateOutlet],
  host: { style: 'display: contents' },
  template: `
    <button
      #trigger
      cdkOverlayOrigin
      #origin="cdkOverlayOrigin"
      type="button"
      class="select zone-btn"
      [attr.aria-haspopup]="popup()"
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
      <ng-content />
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
            [attr.aria-label]="searchLabel()"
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
          [attr.aria-label]="listLabel()"
        >
          @for (o of shown(); track o; let i = $index) {
            <button
              type="button"
              class="zone-opt"
              role="option"
              tabindex="-1"
              [attr.id]="uid + '-' + i"
              [class.is-hover]="i === active()"
              [attr.aria-selected]="o === chosen()"
              (click)="pick(o)"
            >
              <ng-container
                [ngTemplateOutlet]="row()"
                [ngTemplateOutletContext]="{ $implicit: o }"
              />
            </button>
          } @empty {
            <div class="zone-empty">{{ emptyText() }}</div>
          }
        </div>
      </div>
    </ng-template>
  `,
})
export class SearchSelect<T> {
  readonly options = input.required<readonly T[]>();
  readonly chosen = input.required<T | undefined>();
  /** The options that match what is typed in the search field. */
  readonly matching = input.required<(text: string) => readonly T[]>();
  /** What an option shows in the list. */
  readonly row = input.required<TemplateRef<{ readonly $implicit: T }>>();
  readonly searchLabel = input.required<string>();
  readonly listLabel = input.required<string>();
  readonly emptyText = input.required<string>();
  readonly popup = input<'dialog' | 'listbox'>('listbox');
  readonly disabled = input(false, { transform: booleanAttribute });
  /** The id of the button; the field's label (`<id>-label`) and the chosen option name it. */
  readonly inputId = input<string>();
  /** The look and the `aria-invalid` of a field with errors; `describedBy` is the id of the error text. */
  readonly wsInvalid = input(false, { transform: booleanAttribute });
  readonly describedBy = input<string>();
  readonly picked = output<T>();

  protected readonly uid = `ws-search-select-${nextSelect++}`;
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
  protected readonly shown = computed(() => this.matching()(this.query()));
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
    if (option !== undefined) this.pick(option);
  }

  protected pick(option: T): void {
    this.picked.emit(option);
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
    const chosen = this.chosen();
    this.query.set('');
    this.active.set(chosen === undefined ? 0 : Math.max(0, this.options().indexOf(chosen)));
    this.width.set(this.trigger().nativeElement.offsetWidth);
    this.isOpen.set(true);
  }

  private close(refocus: boolean): void {
    this.isOpen.set(false);
    if (refocus) this.trigger().nativeElement.focus();
  }
}
