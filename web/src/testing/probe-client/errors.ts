// Generated from the server's endpoint declarations by WebClientGen. Do not edit.

import type { ProbeLocked, ProbeNotFound, ProbeOwnedByOther, ValidationFailed } from './model';

/** 400: the request could not be decoded; `reason` names the decoding failure. */
export interface InvalidRequestError {
  readonly error: 'InvalidRequest';
  readonly message: string;
  readonly details: { readonly reason: string };
}

/** 401 or 403 from authentication and wallet access. */
export interface AuthError {
  readonly error: 'NoToken' | 'TokenExpired' | 'TokenRevoked' | 'InvalidToken' | 'WalletContextRequired' | 'NotWalletMember' | 'AdminRequired';
  readonly message: string;
  readonly details: Record<string, never>;
}

/** 404: no endpoint serves the path. */
export interface RouteNotFoundError {
  readonly error: 'RouteNotFound';
  readonly message: string;
  readonly details: { readonly method: string; readonly path: string };
}

/** 500: unexpected failure. */
export interface InternalError {
  readonly error: 'InternalError';
  readonly message: string;
  readonly requestId: string;
}

export type CommonError = InvalidRequestError | AuthError | RouteNotFoundError | InternalError;

/** 403 */
export interface ProbeLockedError {
  readonly error: 'ProbeLocked';
  readonly message: string;
  readonly details: ProbeLocked;
}

/** 404 */
export interface ProbeNotFoundError {
  readonly error: 'ProbeNotFound';
  readonly message: string;
  readonly details: ProbeNotFound;
}

/** 403 */
export interface ProbeOwnedByOtherError {
  readonly error: 'ProbeOwnedByOther';
  readonly message: string;
  readonly details: ProbeOwnedByOther;
}

/** 400 */
export interface ValidationFailedError {
  readonly error: 'ValidationFailed';
  readonly message: string;
  readonly details: ValidationFailed;
}

/** Every error any endpoint may return. */
export type ApiError = ProbeLockedError | ProbeNotFoundError | ProbeOwnedByOtherError | ValidationFailedError | CommonError;

export type CreateProbeError = CommonError;
export type GetProbeError = ProbeNotFoundError | CommonError;
export type GetProbeBlobError = ProbeNotFoundError | CommonError;
export type GetProbeDetailsError = ProbeNotFoundError | CommonError;
export type LabelProbeError = ValidationFailedError | ProbeNotFoundError | CommonError;
export type ListProbesError = ValidationFailedError | CommonError;
export type RemoveProbeError = ProbeLockedError | ProbeNotFoundError | ProbeOwnedByOtherError | CommonError;
export type StartProbeSessionError = CommonError;

/** Every error code the server can return. */
export type ErrorCode =
  | 'AdminRequired'
  | 'InvalidRequest'
  | 'InvalidToken'
  | 'NoToken'
  | 'NotWalletMember'
  | 'ProbeLocked'
  | 'ProbeNotFound'
  | 'ProbeOwnedByOther'
  | 'RouteNotFound'
  | 'TokenExpired'
  | 'TokenRevoked'
  | 'ValidationFailed'
  | 'WalletContextRequired'
  | 'InternalError';
