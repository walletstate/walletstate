import { HttpErrorResponse } from '@angular/common/http';

import type { ApiError } from '../../api/generated';

/** The `{ error, message }` envelope every server error shares. */
export interface ErrorEnvelope {
  readonly error: string;
  readonly message: string;
}

/** A failed API call: an error the server described, or a failure without a usable body. */
export type ApiFailure<E extends ErrorEnvelope = ApiError> =
  | {
      readonly kind: 'api';
      readonly status: number;
      readonly requestId: string | null;
      readonly body: E;
    }
  | { readonly kind: 'unknown'; readonly status: number; readonly requestId: string | null };

export function isApiFailure(value: unknown): value is ApiFailure {
  return (
    typeof value === 'object' &&
    value !== null &&
    'kind' in value &&
    (value.kind === 'api' || value.kind === 'unknown')
  );
}

export function toApiFailure(
  response: HttpErrorResponse,
  sentRequestId: string | null,
): ApiFailure {
  const body: unknown = response.error;
  const requestId =
    response.headers?.get('X-Request-Id') ?? field(body, 'requestId') ?? sentRequestId ?? null;
  if (field(body, 'error') !== null && field(body, 'message') !== null) {
    return { kind: 'api', status: response.status, requestId, body: body as ApiError };
  }
  return { kind: 'unknown', status: response.status, requestId };
}

function field(body: unknown, name: string): string | null {
  if (typeof body !== 'object' || body === null || !(name in body)) return null;
  const value: unknown = (body as Record<string, unknown>)[name];
  return typeof value === 'string' ? value : null;
}
