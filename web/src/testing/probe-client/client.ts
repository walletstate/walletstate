// Generated from the server's endpoint declarations by WebClientGen. Do not edit.
import { HttpParams } from '@angular/common/http';
import type { Observable } from 'rxjs';

import type { ApiError } from './errors';

declare const errorType: unique symbol;

/** A call whose failure is an `ApiFailure` carrying one of `E`. */
export type ApiCall<T, E extends ApiError = ApiError> = Observable<T> & { readonly [errorType]?: E };

export type QueryValue = string | number | boolean | readonly (string | number | boolean)[] | null | undefined;

export function queryParams(query: Readonly<Record<string, QueryValue>>): HttpParams {
  let params = new HttpParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === null || value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value]) params = params.append(key, String(v));
  }
  return params;
}
