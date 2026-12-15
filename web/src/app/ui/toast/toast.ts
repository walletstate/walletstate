import { Component, Injectable, signal, inject } from '@angular/core';

import { Icon } from '../icon/icon';
import type { IconName } from '../icon/icons';

export type ToastKind = 'ok' | 'err' | 'info';

export interface ToastMessage {
  readonly id: number;
  readonly kind: ToastKind;
  readonly title: string;
  readonly text?: string;
  readonly action?: { readonly label: string; readonly run: () => void };
}

/** Notifications for finished actions and background work; not for validation errors. */
@Injectable({ providedIn: 'root' })
export class Toasts {
  private nextId = 1;
  readonly messages = signal<readonly ToastMessage[]>([]);

  show(
    kind: ToastKind,
    title: string,
    text?: string,
    durationMs = 5000,
    action?: ToastMessage['action'],
  ): number {
    const message: ToastMessage = { id: this.nextId++, kind, title, text, action };
    this.messages.update((list) => [...list, message]);
    if (durationMs > 0) setTimeout(() => this.dismiss(message.id), durationMs);
    return message.id;
  }

  dismiss(id: number): void {
    this.messages.update((list) => list.filter((m) => m.id !== id));
  }
}

const marks: Record<ToastKind, IconName> = { ok: 'check', err: 'alert', info: 'info' };

@Component({
  selector: 'ws-toasts',
  imports: [Icon],
  template: `
    <div class="ws-toasts" aria-live="polite">
      @for (m of toasts.messages(); track m.id) {
        <div [class]="'toast toast-' + m.kind" role="status">
          <span class="toast-mark"><ws-icon [name]="mark(m.kind)" [size]="16" /></span>
          <div class="toast-body">
            <b>{{ m.title }}</b>
            @if (m.text) {
              <span>{{ m.text }}</span>
            }
          </div>
          @if (m.action; as action) {
            <button type="button" class="btn btn-ghost btn-sm" (click)="act(m.id, action.run)">
              {{ action.label }}
            </button>
          }
        </div>
      }
    </div>
  `,
})
export class ToastOutlet {
  protected readonly toasts = inject(Toasts);

  protected act(id: number, run: () => void): void {
    this.toasts.dismiss(id);
    run();
  }

  protected mark(kind: ToastKind): IconName {
    return marks[kind];
  }
}
