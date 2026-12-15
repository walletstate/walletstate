import { type Observable, catchError, firstValueFrom, map, of, throwError } from 'rxjs';

import type { ApiCall, ApiError } from '../../api/generated';
import { type ApiFailure, isApiFailure } from './api-failure';

export type ApiResult<T, E extends ApiError> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly failure: ApiFailure<E> };

/** Turns a call into a stream of results, so failures are values typed by the endpoint's errors. */
export function apiResult<T, E extends ApiError>(call: ApiCall<T, E>): Observable<ApiResult<T, E>> {
  return call.pipe(
    map((value): ApiResult<T, E> => ({ ok: true, value })),
    catchError((error: unknown) =>
      isApiFailure(error)
        ? of<ApiResult<T, E>>({ ok: false, failure: error as ApiFailure<E> })
        : throwError(() => error),
    ),
  );
}

/** The call's single result: failures resolve as values, other errors reject. */
export function request<T, E extends ApiError>(call: ApiCall<T, E>): Promise<ApiResult<T, E>> {
  return firstValueFrom(apiResult(call));
}
