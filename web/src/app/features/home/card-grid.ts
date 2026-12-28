import { CdkDrag, type CdkDragDrop, CdkDragPlaceholder, CdkDropList } from '@angular/cdk/drag-drop';
import {
  Component,
  ElementRef,
  booleanAttribute,
  input,
  output,
  viewChild,
  viewChildren,
} from '@angular/core';

import type { Card } from '../../api/generated';
import { watchWidth } from '../../core/page/breakpoints';
import { Icon } from '../../ui/icon/icon';
import { CardFrame, type ResizeStep } from './card-frame';
import type { CardSize } from './card-resize';
import { kindOf } from './cards/card-kinds';
import { MaxHeight } from './cards/card-model';
import { type Slot, clamp, stepWidth } from './dashboard-draft';
import type { ViewChoice } from './dashboard-view';

/** Dragging and resizing by a corner need a page this wide; narrower ones use the menu and the editor. */
const DragFrom = 640;

/** The grid of a dashboard: cards in order, flowing through 12 columns, and in edit mode their drag, menu and corner. */
@Component({
  selector: 'ws-card-grid',
  imports: [CardFrame, CdkDrag, CdkDragPlaceholder, CdkDropList, Icon],
  template: `
    <div
      #grid
      class="dash-grid"
      [class.is-editing]="editing()"
      cdkDropList
      cdkDropListOrientation="mixed"
      [cdkDropListDisabled]="!draggable()"
      (cdkDropListDropped)="drop($event)"
    >
      @for (slot of slots(); track slot.key; let i = $index) {
        <ws-dash-card
          cdkDrag
          [cdkDragDisabled]="!draggable() || !known(slot.card)"
          [card]="slot.card"
          [view]="view()"
          [editing]="editing()"
          [first]="i === 0"
          [last]="i === slots().length - 1"
          [resizable]="draggable()"
          (configure)="configure.emit(slot.key)"
          (remove)="remove.emit(slot.key)"
          (earlier)="moved.emit({ from: i, to: i - 1 })"
          (later)="moved.emit({ from: i, to: i + 1 })"
          (step)="stepped(slot, $event)"
          (resized)="resized.emit({ key: slot.key, size: $event })"
        >
          <div
            *cdkDragPlaceholder
            class="dash-slot dash-card"
            [class]="'dash-slot dash-card dash-w-' + slot.card.width"
            [style.--dash-h]="slot.card.height"
          ></div>
        </ws-dash-card>
      }
      @if (editing()) {
        <button #addTile type="button" class="dash-add" (click)="add.emit()">
          <ws-icon name="plus" [size]="16" [stroke]="2" />
          <span i18n="@@dash.addCard">Add a card</span>
        </button>
      }
    </div>
  `,
  host: { style: 'display: block' },
})
export class CardGrid {
  readonly slots = input.required<readonly Slot[]>();
  readonly editing = input(false, { transform: booleanAttribute });
  readonly view = input<ViewChoice | null>(null);

  readonly configure = output<number>();
  readonly remove = output<number>();
  readonly add = output();
  readonly moved = output<{ readonly from: number; readonly to: number }>();
  readonly resized = output<{ readonly key: number; readonly size: CardSize }>();

  private readonly grid = viewChild<ElementRef<HTMLElement>>('grid');
  private readonly addTile = viewChild<ElementRef<HTMLElement>>('addTile');
  private readonly frames = viewChildren(CardFrame);
  private readonly wide = watchWidth(() => this.grid(), DragFrom);

  protected readonly draggable = () => this.editing() && this.wide();
  /** A card of a type this page does not know has no grip, so it is moved by its menu only. */
  protected readonly known = (card: Card) => kindOf(card) !== undefined;

  /** Puts the focus on a card's menu button (after the card moved). */
  focusCard(index: number): void {
    this.frames()[index]?.focusMenu();
  }

  /** Puts the focus on «Add a card», where it goes when the last card is gone. */
  focusAdd(): void {
    this.addTile()?.nativeElement.focus();
  }

  protected drop(event: CdkDragDrop<unknown>): void {
    if (event.previousIndex !== event.currentIndex)
      this.moved.emit({ from: event.previousIndex, to: event.currentIndex });
  }

  protected stepped(slot: Slot, step: ResizeStep): void {
    const { width, height } = slot.card;
    const size: CardSize =
      step === 'wider'
        ? { width: stepWidth(width, 1), height }
        : step === 'narrower'
          ? { width: stepWidth(width, -1), height }
          : step === 'taller'
            ? { width, height: clamp(height + 1, 1, MaxHeight) }
            : { width, height: clamp(height - 1, 1, MaxHeight) };
    this.resized.emit({ key: slot.key, size });
  }
}
