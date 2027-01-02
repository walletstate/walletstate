import { type Signal, signal } from '@angular/core';

/** A switch of a page that the browser remembers under `key`; without storage it lasts until the page is closed. */
export class RememberedFlag {
  private readonly state = signal(false);
  readonly on: Signal<boolean> = this.state.asReadonly();

  constructor(private readonly key: string) {
    try {
      this.state.set(localStorage.getItem(key) === 'true');
    } catch {
      // Storage is not available: the flag starts off.
    }
  }

  set(on: boolean): void {
    this.state.set(on);
    try {
      localStorage.setItem(this.key, String(on));
    } catch {
      // The choice only lasts until the page is closed.
    }
  }
}
