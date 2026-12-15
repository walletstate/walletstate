import { Injectable, inject } from '@angular/core';

import type { UserId } from '../../../api/generated';
import { SessionStore } from '../../../core/auth/session';

/** The names of the wallet's members the app knows: the signed-in user's own (the server has no list of members to read). */
@Injectable({ providedIn: 'root' })
export class SessionNames {
  private readonly session = inject(SessionStore);

  nameOf(id: UserId): string | null {
    const user = this.session.user();
    return user && user.id === id ? user.displayName : null;
  }
}
