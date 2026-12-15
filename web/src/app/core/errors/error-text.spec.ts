import type { ErrorCode } from '../../api/generated';
import type { ApiFailure, ErrorEnvelope } from '../http/api-failure';
import { errorText } from './error-text';
import { errorMessages, genericError } from './messages';

describe('errorText', () => {
  it('shows the Ukrainian message of a known code', () => {
    const failure: ApiFailure = {
      kind: 'api',
      status: 401,
      requestId: 'r1',
      body: { error: 'TokenExpired', message: 'Authentication token has expired', details: {} },
    };
    expect(errorText(failure)).toEqual({ message: errorMessages.TokenExpired, requestId: null });
  });

  it('shows the generic message with the request id for an unknown code', () => {
    const failure: ApiFailure<ErrorEnvelope> = {
      kind: 'api',
      status: 409,
      requestId: 'r2',
      body: { error: 'SomethingNew', message: 'Server is newer than the web app' },
    };
    expect(errorText(failure)).toEqual({ message: genericError, requestId: 'r2' });
    expect(genericError).toBe('Щось пішло не так. Спробуйте ще раз.');
  });

  it('shows the generic message with the request id when there is no response body', () => {
    expect(errorText({ kind: 'unknown', status: 0, requestId: 'r3' })).toEqual({
      message: genericError,
      requestId: 'r3',
    });
  });

  it('keeps the request id of an internal error', () => {
    const failure: ApiFailure = {
      kind: 'api',
      status: 500,
      requestId: 'r4',
      body: { error: 'InternalError', message: 'Something went wrong', requestId: 'r4' },
    };
    expect(errorText(failure).requestId).toBe('r4');
  });

  it('has a message for every registered code (checked by the compiler)', () => {
    const { NoToken: _removed, ...incomplete } = errorMessages;
    // @ts-expect-error a registered code without a Ukrainian message does not compile
    const missing: Record<ErrorCode, string> = incomplete;
    expect(Object.keys(missing)).not.toContain('NoToken');
  });
});
