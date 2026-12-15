import type { ApiError, FolderKind } from '../../api/generated';
import { errorText } from '../errors/error-text';
import type { ApiFailure } from '../http/api-failure';
import type { Toasts } from '../../ui/toast/toast';

const stale: readonly string[] = ['FolderNotFound', 'ParentFolderNotFound'];
const leaving: readonly string[] = [...stale, 'FolderTooDeep', 'FolderLimitReached'];

function code(failure: ApiFailure<ApiError>): string {
  return failure.kind === 'api' ? failure.body.error : '';
}

/** Whether a failed create or rename ends the dialog: the name field is not what is wrong. */
export function leavesDialog(failure: ApiFailure<ApiError>): boolean {
  return leaving.includes(code(failure));
}

/** The title and text of the folder limit toast: they name the kind of folders it is about. */
function limitText(kind: FolderKind): { readonly title: string; readonly message: string } {
  switch (kind) {
    case 'Assets':
      return {
        title: $localize`:@@folder.tooManyAssets:Too many asset folders`,
        message: $localize`:@@folder.limitAssets:The wallet can have up to 500 asset folders.`,
      };
    case 'Income':
    case 'Expense':
      return {
        title: $localize`:@@folder.tooManyCategories:Too many category folders`,
        message: $localize`:@@folder.limitCategories:A list of categories can have up to 500 folders.`,
      };
    case 'Subjects':
      return {
        title: $localize`:@@folder.tooManySubjects:Too many subject folders`,
        message: $localize`:@@folder.limitSubjects:The list of subjects can have up to 500 folders.`,
      };
    default:
      return {
        title: $localize`:@@folder.tooManyAccounts:Too many account folders`,
        message: $localize`:@@folder.limitAccounts:The list of accounts can have up to 500 folders.`,
      };
  }
}

/** An error toast: a stale tree and the folder limit (named by the kind of `kind`) have titles of their own. */
export function folderFailureToast(
  toasts: Toasts,
  title: string,
  failure: ApiFailure<ApiError>,
  kind: FolderKind,
): void {
  if (code(failure) === 'FolderLimitReached') {
    const limit = limitText(kind);
    toasts.show('err', limit.title, limit.message);
    return;
  }
  const heading = stale.includes(code(failure))
    ? $localize`:@@folder.stale:Folders have already changed`
    : title;
  toasts.show('err', heading, errorText(failure).message);
}
