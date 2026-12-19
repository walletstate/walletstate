import { DIALOG_DATA, Dialog, DialogRef } from '@angular/cdk/dialog';
import { createGlobalPositionStrategy } from '@angular/cdk/overlay';
import type { ComponentType } from '@angular/cdk/portal';
import { booleanAttribute, Component, Injector, inject, Injectable, input } from '@angular/core';

import { IconButton } from '../button/button';
import { Icon } from '../icon/icon';

/** Opens dialogs with focus trapped inside, Escape to close and focus returned to the trigger. */
@Injectable({ providedIn: 'root' })
export class Dialogs {
  private readonly dialog = inject(Dialog);
  private readonly injector = inject(Injector);

  /**
   * `sheet` docks the dialog to the bottom edge at full width (the phone's bottom sheet); `side` docks it to the start
   * edge at the full height, `side` pixels wide (a side sheet).
   */
  open<R = unknown, D = unknown, C = unknown>(
    component: ComponentType<C>,
    data?: D,
    options: {
      readonly sheet?: boolean;
      readonly side?: number;
      readonly label?: string;
      /** A panel wider than the default, in px (up to the viewport); pair it with `xwide` on the dialog layout. */
      readonly width?: number;
      /** The whole viewport (a phone's full-screen dialog). */
      readonly fullscreen?: boolean;
      /** Where focus goes on open: the first tabbable element (default), the dialog itself, or the element a CSS selector finds. */
      readonly autoFocus?: 'first-tabbable' | 'dialog' | `#${string}`;
    } = {},
  ): DialogRef<R, C> {
    return this.dialog.open<R, D, C>(component, {
      data,
      backdropClass: 'ws-backdrop',
      panelClass: options.fullscreen
        ? ['ws-dialog-panel', 'ws-fullscreen-panel']
        : options.sheet || options.side
          ? ['ws-dialog-panel', 'ws-sheet-panel']
          : 'ws-dialog-panel',
      ...(options.label ? { ariaLabel: options.label } : {}),
      ...(options.width && !options.fullscreen
        ? { width: `min(${options.width}px, calc(100vw - 48px))` }
        : {}),
      ...(options.fullscreen
        ? {
            positionStrategy: createGlobalPositionStrategy(this.injector).top('0').left('0'),
            width: '100vw',
            maxWidth: '100vw',
            height: '100%',
          }
        : {}),
      ...(options.sheet
        ? {
            positionStrategy: createGlobalPositionStrategy(this.injector)
              .centerHorizontally()
              .bottom('0'),
            width: '100vw',
            maxWidth: '100vw',
          }
        : {}),
      ...(options.side
        ? {
            positionStrategy: createGlobalPositionStrategy(this.injector).left('0').top('0'),
            width: `${options.side}px`,
            maxWidth: '100vw',
            height: '100%',
          }
        : {}),
      autoFocus: options.autoFocus ?? 'first-tabbable',
      restoreFocus: true,
      ariaModal: true,
    });
  }
}

export { DIALOG_DATA, DialogRef };

/** Dialog layout: heading with close, body, and actions (`[dialogActions]`) with the primary on the right. */
@Component({
  selector: 'ws-dialog',
  imports: [Icon, IconButton],
  template: `
    <div class="modal-head">
      @if (subheading(); as sub) {
        <div class="modal-title">
          <h2>{{ heading() }}</h2>
          <span class="form-note">{{ sub }}</span>
        </div>
      } @else {
        <h2>{{ heading() }}</h2>
      }
      <span class="topbar-spacer"></span>
      <button
        type="button"
        wsIconButton
        i18n-label="@@dialog.close"
        label="Close"
        (click)="close()"
      >
        <ws-icon name="x" />
      </button>
    </div>
    <div class="modal-body"><ng-content /></div>
    <div class="modal-foot">
      <ng-content select="[dialogStart]" />
      <span class="topbar-spacer"></span>
      <ng-content select="[dialogActions]" />
    </div>
  `,
  host: {
    class: 'modal',
    '[class.modal-wide]': 'wide()',
    '[class.modal-xwide]': 'xwide()',
    '[class.modal-editor]': 'editor()',
    '[class.modal-actions-stack]': 'stackActions()',
  },
})
export class DialogLayout {
  private readonly ref = inject(DialogRef, { optional: true });

  readonly heading = input.required<string>();
  readonly subheading = input<string>();
  readonly wide = input(false, { transform: booleanAttribute });
  /** A dialog of two columns (760 px). */
  readonly xwide = input(false, { transform: booleanAttribute });
  /** The card editor: settings beside a live preview (940 px). */
  readonly editor = input(false, { transform: booleanAttribute });
  /** Actions stacked at full width on a phone, the last one (the primary) on top. */
  readonly stackActions = input(false, { transform: booleanAttribute });

  protected close(): void {
    this.ref?.close();
  }
}
