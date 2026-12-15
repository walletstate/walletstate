// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

import type { ApiCall } from './client';
import type { CheckHookError, ReceiveHookError } from './errors';

@Injectable({ providedIn: 'root' })
export class ImportHooksApi {
  private readonly http = inject(HttpClient);

  checkHook(secret: string): ApiCall<void, CheckHookError> {
    return this.http.request<void>('GET', `/api/imports/hooks/${encodeURIComponent(secret)}`);
  }

  receiveHook(secret: string, body: string): ApiCall<void, ReceiveHookError> {
    return this.http.request<void>('POST', `/api/imports/hooks/${encodeURIComponent(secret)}`, { body });
  }
}
