import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, input, output } from '@angular/core';

import { Icon } from '../../ui/icon/icon';
import { TreeAction } from '../../ui/tree/tree';

/** The «⋯» button of a folder's row and its menu. */
@Component({
  selector: 'ws-folder-menu',
  imports: [CdkMenu, CdkMenuItem, CdkMenuTrigger, Icon, TreeAction],
  host: { style: 'display: contents' },
  template: `
    <button
      type="button"
      wsTreeAction
      [active]="active()"
      [label]="label()"
      [cdkMenuTriggerFor]="menu"
    >
      <ws-icon name="more" [size]="16" />
    </button>
    <ng-template #menu>
      <div class="menu" cdkMenu [attr.aria-label]="label()">
        @if (newHere(); as text) {
          <button
            type="button"
            class="menu-item"
            cdkMenuItem
            (cdkMenuItemTriggered)="addLeaf.emit()"
          >
            <ws-icon name="plus" [size]="16" />
            <span>{{ text }}</span>
          </button>
        }
        @if (canAddSub()) {
          <button type="button" class="menu-item" cdkMenuItem (cdkMenuItemTriggered)="add.emit()">
            <ws-icon name="folder" [size]="16" />
            <span i18n="@@folder.newSub">New subfolder</span>
          </button>
        }
        <button type="button" class="menu-item" cdkMenuItem (cdkMenuItemTriggered)="rename.emit()">
          <ws-icon name="edit" [size]="16" />
          <span i18n="@@folder.rename">Rename</span>
        </button>
        <button type="button" class="menu-item" cdkMenuItem (cdkMenuItemTriggered)="move.emit()">
          <ws-icon name="folder" [size]="16" />
          <span i18n="@@folder.move">Move…</span>
        </button>
        <div class="menu-sep"></div>
        <button
          type="button"
          class="menu-item danger"
          cdkMenuItem
          (cdkMenuItemTriggered)="remove.emit()"
        >
          <ws-icon name="trash" [size]="16" />
          <span i18n="@@folder.delete">Delete</span>
        </button>
      </div>
    </ng-template>
  `,
})
export class FolderMenu {
  readonly name = input.required<string>();
  /** The row is the tree's tab stop. */
  readonly active = input(false);
  readonly canAddSub = input(false);
  /** The words of the item that adds a leaf to the folder; without them the item is not offered. */
  readonly newHere = input<string>();

  readonly addLeaf = output();
  readonly add = output();
  readonly rename = output();
  readonly move = output();
  readonly remove = output();

  protected readonly label = computed(() => {
    const name = this.name();
    return $localize`:@@folder.actions:Actions for folder ${name}:name:`;
  });
}
