import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';

import { SignInRedirect } from '../auth/sign-in-redirect';
import { toApiFailure } from './api-failure';
import { newRequestId } from './request-id';

/** Adds a request id, turns error responses into `ApiFailure` and sends 401s to sign-in. */
export const apiInterceptor: HttpInterceptorFn = (request, next) => {
  const signIn = inject(SignInRedirect);
  const requestId = newRequestId();
  return next(request.clone({ setHeaders: { 'X-Request-Id': requestId } })).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse)) return throwError(() => error);
      if (error.status === 401) signIn.redirect();
      return throwError(() => toApiFailure(error, requestId));
    }),
  );
};
