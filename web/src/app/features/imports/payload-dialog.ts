import { Clipboard } from '@angular/cdk/clipboard';
import { Component, inject } from '@angular/core';

import { Button } from '../../ui/button/button';
import { DIALOG_DATA, DialogLayout, DialogRef } from '../../ui/dialog/dialog';
import { Icon } from '../../ui/icon/icon';
import { Toasts } from '../../ui/toast/toast';

export interface PayloadData {
  /** When the delivery came, in the wallet's words: «сьогодні 14:05». */
  readonly when: string;
  /** The payload as received; null when it was not kept. */
  readonly payload: string | null;
}

/** The JSON text with indents when it parses; anything else as received. */
export function formatPayload(payload: string): string {
  try {
    return JSON.stringify(JSON.parse(payload), null, 2);
  } catch {
    return payload;
  }
}

const size = (text: string): string => {
  const kb = new TextEncoder().encode(text).length / 1024;
  return new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 1 }).format(Math.max(kb, 0.1));
};

/** The raw payload of one delivery, pretty-printed when it is JSON. */
@Component({
  selector: 'ws-payload-dialog',
  imports: [Button, DialogLayout, Icon],
  template: `
    <ws-dialog [heading]="heading" wide>
      @if (shown !== null) {
        <pre
          class="mono dl-payload"
          tabindex="0"
          i18n-aria-label="@@delivery.payload"
          aria-label="Payload"
          >{{ shown }}</pre>
        <p class="field-hint dl-note" i18n="@@delivery.payloadNote">
          Received {{ data.when }}: {{ kb }} KB · shown as received, formatted
        </p>
      } @else {
        <p class="form-note" i18n="@@delivery.noPayload">
          The payload was not kept: it was over the size limit.
        </p>
      }
      @if (shown !== null) {
        <button dialogActions wsButton="ghost" type="button" (click)="copy()">
          <ws-icon name="copy" [size]="16" />
          <span i18n="@@common.copy">Copy</span>
        </button>
      }
      <button dialogActions wsButton="primary" type="button" (click)="ref.close()">
        <span i18n="@@delivery.close">Close</span>
      </button>
    </ws-dialog>
  `,
  styles: `
    .dl-payload {
      margin: 0;
      padding: var(--sp-3);
      background: var(--surface-2);
      border-radius: var(--r-sm);
      font-size: 12px;
      line-height: 1.5;
      white-space: pre;
      overflow: auto;
      max-height: 330px;
    }
    .dl-note {
      margin: var(--sp-3) 0 0;
    }
  `,
})
export class PayloadDialog {
  protected readonly ref = inject<DialogRef<void>>(DialogRef);
  protected readonly data = inject<PayloadData>(DIALOG_DATA);
  private readonly clipboard = inject(Clipboard);
  private readonly toasts = inject(Toasts);

  protected readonly heading = $localize`:@@delivery.heading:Delivery · ${this.data.when}:when:`;
  protected readonly shown = this.data.payload === null ? null : formatPayload(this.data.payload);
  protected readonly kb = this.data.payload === null ? '' : size(this.data.payload);

  protected copy(): void {
    if (this.data.payload === null) return;
    this.clipboard.copy(this.shown ?? this.data.payload);
    this.toasts.show('ok', $localize`:@@delivery.copied:Payload copied`);
  }
}
