import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { type ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import {
  TitleStrategy,
  UrlSerializer,
  provideRouter,
  withComponentInputBinding,
} from '@angular/router';

import { routes } from './app.routes';
import { apiInterceptor } from './core/http/api-interceptor';
import { PageTitle } from './core/page/page-title';
import { TagUrlSerializer } from './core/tags/tag-url';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(withInterceptors([apiInterceptor])),
    { provide: TitleStrategy, useExisting: PageTitle },
    { provide: UrlSerializer, useClass: TagUrlSerializer },
  ],
};
