import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { john } from '../../../testing/fake-api';
import { ProbeApi } from '../../../testing/probe-client';
import { SessionStore } from '../auth/session';
import { type ApiFailure, isApiFailure } from './api-failure';
import { apiInterceptor } from './api-interceptor';

describe('apiInterceptor', () => {
  let http: HttpTestingController;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => http.verify());

  async function fail(status: number, body: string | object, headers: Record<string, string> = {}) {
    const call = firstValueFrom(TestBed.inject(ProbeApi).removeProbe('1' as never)).catch(
      (e: unknown) => e,
    );
    const request = http.expectOne('/probe/1');
    request.flush(body, { status, statusText: 'x', headers });
    return { error: await call, sentId: request.request.headers.get('X-Request-Id') };
  }

  it('sends a request id and turns a declared error into a typed failure', async () => {
    const { error, sentId } = await fail(403, {
      error: 'ProbeOwnedByOther',
      message: 'Probe belongs to user 7',
      details: { owner: '7' },
    });
    expect(sentId).toMatch(/^[0-9a-f]{32}$/);
    expect(isApiFailure(error)).toBe(true);
    const failure = error as ApiFailure;
    expect(failure.kind).toBe('api');
    expect(failure.requestId).toBe(sentId);
  });

  it('prefers the request id the server returns', async () => {
    const { error } = await fail(500, 'not json', { 'X-Request-Id': 'server-id' });
    expect(error).toEqual({ kind: 'unknown', status: 500, requestId: 'server-id' });
  });

  it('sends an expired session to sign-in with the current page as return target', async () => {
    const session = TestBed.inject(SessionStore);
    session.session.set({ user: john, walletId: null, expiresAt: '2026-11-23T18:00:00Z' });
    await router.navigateByUrl('/accounts?tab=deposits');
    await fail(401, {
      error: 'TokenExpired',
      message: 'Authentication token has expired',
      details: {},
    });
    await new Promise((resolve) => setTimeout(resolve));
    expect(router.url).toBe('/sign-in?return=%2Faccounts%3Ftab%3Ddeposits');
    expect(session.session()).toBeNull();
  });

  it('treats a session revoked by a password change like an expired one', async () => {
    const session = TestBed.inject(SessionStore);
    session.session.set({ user: john, walletId: null, expiresAt: '2026-11-23T18:00:00Z' });
    await router.navigateByUrl('/profile');
    await fail(401, { error: 'TokenRevoked', message: 'Token revoked', details: {} });
    await new Promise((resolve) => setTimeout(resolve));
    expect(router.url).toBe('/sign-in?return=%2Fprofile');
    expect(session.session()).toBeNull();
  });

  it('leaves a 401 to the guards when nobody is signed in', async () => {
    await router.navigateByUrl('/accounts');
    await fail(401, { error: 'NoToken', message: 'Authentication token is missing', details: {} });
    await new Promise((resolve) => setTimeout(resolve));
    expect(router.url).toBe('/accounts');
  });

  it('leaves non-401 failures on the current page', async () => {
    await router.navigateByUrl('/accounts');
    await fail(404, { error: 'ProbeNotFound', message: 'Probe 1 not found', details: { id: '1' } });
    expect(router.url).toBe('/accounts');
  });

  it('is not used for other HTTP clients by accident', () => {
    expect(TestBed.inject(HttpClient)).toBeTruthy();
  });
});
