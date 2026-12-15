import type { FieldTree, ValidationError } from '@angular/forms/signals';

import type { ValidationFailedError } from '../../api/generated';
import type { ApiFailure, ErrorEnvelope } from '../http/api-failure';
import { errorText } from './error-text';
import { errorMessages } from './messages';
import { ruleText } from './rule-text';

/** Where server errors land on a form; anything not placed is shown above the actions. */
export interface ErrorTargets<E extends ErrorEnvelope> {
  /** The field each business error code belongs to. */
  readonly codes?: Partial<Record<E['error'], FieldTree<unknown>>>;
  /** Form fields by the request field names `ValidationFailed` reports. */
  readonly fields?: Readonly<Record<string, FieldTree<unknown>>>;
}

/** A failed submit as Signal Forms errors: each violation or code on its field, the rest on the form. */
export function serverErrors<E extends ErrorEnvelope>(
  failure: ApiFailure<E>,
  targets: ErrorTargets<E> = {},
): ValidationError.WithOptionalFieldTree[] {
  if (failure.kind === 'api' && failure.body.error === 'ValidationFailed') {
    const violations = (failure.body as unknown as ValidationFailedError).details.fields;
    const placed = violations.flatMap((v) => {
      const fieldTree = targets.fields?.[v.field];
      return fieldTree ? [{ kind: 'server', message: ruleText(v.rule), fieldTree }] : [];
    });
    return placed.length === violations.length
      ? placed
      : [...placed, { kind: 'server', message: errorMessages.ValidationFailed }];
  }
  const { message } = errorText(failure);
  const fieldTree =
    failure.kind === 'api' ? targets.codes?.[failure.body.error as E['error']] : undefined;
  return [fieldTree ? { kind: 'server', message, fieldTree } : { kind: 'server', message }];
}
