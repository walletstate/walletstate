import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of } from 'rxjs';

/** The server's build version, from the system endpoint outside the API contract. */
@Injectable({ providedIn: 'root' })
export class ServerVersion {
  readonly value = toSignal(
    inject(HttpClient)
      .get<{ version: string }>('/version')
      .pipe(
        map((v) => v.version),
        catchError(() => of(null)),
      ),
    { initialValue: null },
  );
}
