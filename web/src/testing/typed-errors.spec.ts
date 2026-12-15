import type { ApiFailure } from '../app/core/http/api-failure';
import { serverErrors } from '../app/core/errors/server-errors';
import type { RemoveProbeError, UserId } from './probe-client';
import { ownedByOther } from './probe-client/fixtures';

function ownerOf(failure: ApiFailure<RemoveProbeError>): UserId | null {
  if (failure.kind === 'api' && failure.body.error === 'ProbeOwnedByOther') {
    return failure.body.details.owner;
  }
  // @ts-expect-error GetProbeDetails is not an error removeProbe declares
  if (failure.kind === 'api' && failure.body.error === 'GetProbeDetails') return null;
  return null;
}

describe('typed API errors', () => {
  const failure = {
    kind: 'api',
    status: 403,
    requestId: null,
    body: ownedByOther,
  } as ApiFailure<RemoveProbeError>;

  it('narrows a declared error by code and exposes its typed details', () => {
    expect(ownerOf(failure)).toBe('7');
  });

  it('turns a failure into a form-level server error when no field is mapped', () => {
    expect(serverErrors(failure)).toEqual([
      { kind: 'server', message: 'Щось пішло не так. Спробуйте ще раз.' },
    ]);
  });
});
