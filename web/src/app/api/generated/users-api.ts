// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import type { ApiCall } from './client';
import type { ChangePasswordError, UpdateProfileError } from './errors';
import type { ChangePassword, UpdateProfile, User } from './model';

@Injectable({ providedIn: 'root' })
export class UsersApi {
  private readonly http = inject(HttpClient);

  changePassword(body: ChangePassword): ApiCall<void, ChangePasswordError> {
    return this.http.request<void>('POST', `/api/users/me/password`, { body });
  }

  updateProfile(body: UpdateProfile): ApiCall<User, UpdateProfileError> {
    return this.http.request<User>('PUT', `/api/users/me`, { body });
  }
}
