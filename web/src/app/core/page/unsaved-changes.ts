import { Injectable } from '@angular/core';

/**
 * Whatever the open screen holds that would be lost by leaving: it registers a question while it has unsaved changes,
 * and things that leave without a navigation of their own (the wallet switcher) ask it first.
 */
@Injectable({ providedIn: 'root' })
export class UnsavedChanges {
  private asker: (() => Promise<boolean>) | null = null;

  /** Registers the question; the returned function takes it back (only if it is still the registered one). */
  register(ask: () => Promise<boolean>): () => void {
    this.asker = ask;
    return () => {
      if (this.asker === ask) this.asker = null;
    };
  }

  /** True when nothing is at stake or the user agreed to lose it. */
  async canLeave(): Promise<boolean> {
    return this.asker ? this.asker() : true;
  }
}
