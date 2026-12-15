import { DOCUMENT, Injectable, inject, signal } from '@angular/core';

export type ThemeChoice = 'system' | 'light' | 'dark';

const StorageKey = 'ws-theme';

/** The theme follows the system until the user picks one; `index.html` applies it before first render. */
@Injectable({ providedIn: 'root' })
export class Theme {
  private readonly root = inject(DOCUMENT).documentElement;

  readonly choice = signal<ThemeChoice>(readChoice());

  choose(choice: ThemeChoice): void {
    this.choice.set(choice);
    if (choice === 'system') this.root.removeAttribute('data-theme');
    else this.root.setAttribute('data-theme', choice);
    try {
      if (choice === 'system') localStorage.removeItem(StorageKey);
      else localStorage.setItem(StorageKey, choice);
    } catch {
      // Storage may be unavailable (private mode); the choice still applies to this page.
    }
  }
}

function readChoice(): ThemeChoice {
  try {
    const stored = localStorage.getItem(StorageKey);
    return stored === 'light' || stored === 'dark' ? stored : 'system';
  } catch {
    return 'system';
  }
}
