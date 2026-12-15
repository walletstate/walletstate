// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import type { ApiCall } from './client';
import type { GetAuthOptionsError, GetSessionError, RegisterError, SignInError, SignOutError } from './errors';
import type { AuthOptions, Register, Session, SignIn } from './model';

@Injectable({ providedIn: 'root' })
export class AuthApi {
  private readonly http = inject(HttpClient);

  getAuthOptions(): ApiCall<AuthOptions, GetAuthOptionsError> {
    return this.http.request<AuthOptions>('GET', `/api/auth/options`);
  }

  getSession(): ApiCall<Session, GetSessionError> {
    return this.http.request<Session>('GET', `/api/auth/session`);
  }

  register(body: Register): ApiCall<Session, RegisterError> {
    return this.http.request<Session>('POST', `/api/auth/register`, { body });
  }

  signIn(body: SignIn): ApiCall<Session, SignInError> {
    return this.http.request<Session>('POST', `/api/auth/sign-in`, { body });
  }

  signOut(): ApiCall<void, SignOutError> {
    return this.http.request<void>('POST', `/api/auth/sign-out`);
  }
}
