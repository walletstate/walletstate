import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  TitleStrategy,
  UrlSerializer,
  provideRouter,
  withComponentInputBinding,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { routes } from '../app/app.routes';
import { apiInterceptor } from '../app/core/http/api-interceptor';
import { PageTitle } from '../app/core/page/page-title';
import { TagUrlSerializer } from '../app/core/tags/tag-url';
import { type FakeState, fakeApi } from './fake-api';
import { memoryStorage } from './memory-storage';

/** The whole app (routes, guards, stores) against the in-memory API. */
export async function startApp(
  state: FakeState,
  url: string,
  storage: Record<string, string> = {},
): Promise<RouterTestingHarness> {
  const local = memoryStorage();
  Object.entries(storage).forEach(([k, v]) => local.setItem(k, v));
  vi.stubGlobal('localStorage', local);
  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes, withComponentInputBinding()),
      provideHttpClient(withInterceptors([apiInterceptor, fakeApi(state)])),
      { provide: TitleStrategy, useExisting: PageTitle },
      { provide: UrlSerializer, useClass: TagUrlSerializer },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  await settle();
  return harness;
}

export async function settle(): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await TestBed.inject(ApplicationRef).whenStable();
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

export function cleanUp(): void {
  document.querySelectorAll('.cdk-overlay-container').forEach((c) => c.remove());
  vi.unstubAllGlobals();
}

export function type(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input'));
  input.dispatchEvent(new Event('blur'));
}
