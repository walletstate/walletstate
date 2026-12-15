import type { ApiError } from '../../../api/generated';
import { errorText } from '../../../core/errors/error-text';
import type { ApiFailure } from '../../../core/http/api-failure';
import type { Toasts } from '../../../ui/toast/toast';

const stale: readonly string[] = ['SubjectNotFound', 'SubjectFolderNotFound'];

/** An error toast: a stale list and the subject limit have titles of their own. */
export function subjectFailureToast(
  toasts: Toasts,
  title: string,
  failure: ApiFailure<ApiError>,
): void {
  const code = failure.kind === 'api' ? failure.body.error : '';
  const heading = stale.includes(code)
    ? $localize`:@@subject.stale:Subjects have already changed`
    : code === 'SubjectLimitReached'
      ? $localize`:@@subject.tooMany:Too many subjects`
      : title;
  toasts.show('err', heading, errorText(failure).message);
}
