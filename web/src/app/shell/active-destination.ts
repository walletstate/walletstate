import { Injectable, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';

import { PageTitle } from '../core/page/page-title';

/** The path of the highlighted destination: the first URL segment, unless the page says it belongs to another. */
@Injectable({ providedIn: 'root' })
export class ActiveDestination {
  private readonly router = inject(Router);
  private readonly pageTitle = inject(PageTitle);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );

  readonly path = computed(
    () => this.pageTitle.section() ?? this.url().split(/[?#]/)[0]?.split('/')[1] ?? '',
  );
}
