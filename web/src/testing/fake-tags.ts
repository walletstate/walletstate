import {
  HttpErrorResponse,
  type HttpEvent,
  HttpResponse,
  type HttpRequest,
} from '@angular/common/http';
import { type Observable, of, throwError } from 'rxjs';

import type { Tag, TagSummary } from '../app/api/generated';
import { mergeTags } from '../app/core/tags/tag-suggest';
import type { FakeState } from './fake-api';

const kinds = ['Account', 'Subject', 'Entry', 'Posting'];

/** `GET /api/tags` over the tags the fake wallet holds; undefined for any other request. */
export function tagsApi(
  state: FakeState,
  req: HttpRequest<unknown>,
  key: string,
): Observable<HttpEvent<unknown>> | undefined {
  if (key !== 'GET /api/tags') return undefined;
  const entity = req.params.get('entity');
  if (entity !== null && !kinds.includes(entity))
    return throwError(
      () =>
        new HttpErrorResponse({
          status: 400,
          error: {
            error: 'ValidationFailed',
            message: 'ValidationFailed',
            details: { fields: [{ field: 'entity', rule: { kind: 'oneOf' } }] },
          },
        }),
    );
  const all = (kind: string): Tag[][] => {
    switch (kind) {
      case 'Account':
        return state.accounts.map((a) => [...a.tags]);
      case 'Subject':
        return state.subjects.map((s) => [...s.tags]);
      case 'Entry':
        return state.entries.map((e) => [...e.tags]);
      default:
        return state.entries.flatMap((e) => e.postings.map((p) => [...p.tags]));
    }
  };
  const summaries = (kind: string): TagSummary[] => {
    const counts = new Map<string, Map<string, number>>();
    for (const tags of all(kind))
      for (const t of tags) {
        const values = counts.get(t.key) ?? new Map<string, number>();
        values.set(t.value, (values.get(t.value) ?? 0) + 1);
        counts.set(t.key, values);
      }
    return [...counts.entries()].map(([k, values]) => ({
      key: k,
      values: [...values.entries()].map(([value, count]) => ({ value, count })),
    }));
  };
  const body = mergeTags((entity ? [entity] : kinds).map(summaries));
  return of(new HttpResponse({ status: 200, body }));
}
