import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';

import { SessionStore } from './session';

export const SignInPath = 'sign-in';

/** The `return` target when it is a path inside the app (a fragment stays: `/join#CODE`), else null. */
export function returnTarget(url: string | null | undefined): string | null {
  if (!url || !url.startsWith('/') || url.startsWith('//') || url.startsWith(`/${SignInPath}`))
    return null;
  return url;
}

/** Only paths inside the app are followed after sign-in or registration (no open redirects). */
export function safeReturn(url: string | null | undefined, fallback = '/home'): string {
  return returnTarget(url) ?? fallback;
}

@Injectable({ providedIn: 'root' })
export class SignInRedirect {
  private readonly router = inject(Router);
  private readonly session = inject(SessionStore);

  /** Ends the session on the server and opens sign-in; with `returnTo` (an in-app path), signing in again comes back to it. */
  async signOut(returnTo?: string): Promise<void> {
    await this.session.signOut();
    const target = returnTarget(returnTo);
    if (target) await this.router.navigate([`/${SignInPath}`], { queryParams: { return: target } });
    else await this.router.navigateByUrl(`/${SignInPath}`);
  }

  /** A signed-in session expired: forget it and open sign-in, returning to this page afterwards. */
  redirect(): void {
    if (!this.session.session()) return;
    this.session.ended();
    void this.router.navigate([`/${SignInPath}`], {
      queryParams: { return: safeReturn(this.router.url) },
    });
  }
}
