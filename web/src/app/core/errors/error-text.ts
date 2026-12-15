import type { ApiFailure, ErrorEnvelope } from '../http/api-failure';
import type { ErrorCode } from '../../api/generated';
import { errorMessages, genericError } from './messages';

export interface ErrorText {
  readonly message: string;
  /** Shown with unknown failures so the user can quote it. */
  readonly requestId: string | null;
}

export function errorText(failure: ApiFailure<ErrorEnvelope>): ErrorText {
  if (failure.kind === 'api' && isKnown(failure.body.error)) {
    const message = errorMessages[failure.body.error];
    return {
      message,
      requestId: failure.body.error === 'InternalError' ? failure.requestId : null,
    };
  }
  return { message: genericError, requestId: failure.requestId };
}

function isKnown(code: string): code is ErrorCode {
  return Object.hasOwn(errorMessages, code);
}
