import type { ApiFailure } from '../http/api-failure';
import type { ApiError } from '../../api/generated';
import type { Toasts } from '../../ui/toast/toast';
import { folderFailureToast } from './folder-failure';

const limit = {
  kind: 'api',
  status: 409,
  requestId: 'r',
  body: { error: 'FolderLimitReached', message: '', details: { limit: 500 } },
} as unknown as ApiFailure<ApiError>;

function shown(kind: Parameters<typeof folderFailureToast>[3]): string[] {
  const calls: string[][] = [];
  const toasts = { show: (_: string, title: string, text: string) => calls.push([title, text]) };
  folderFailureToast(toasts as unknown as Toasts, 'Не вдалося створити', limit, kind);
  return calls[0]!;
}

describe('folder limit toast', () => {
  it('names the kind of folders it is about', () => {
    expect(shown('Assets')).toEqual([
      'Забагато папок з активами',
      'У гаманці може бути до 500 папок з активами.',
    ]);
    expect(shown('Accounts')[0]).toBe('Забагато папок з рахунками');
    expect(shown('Income')[0]).toBe('Забагато папок з категоріями');
    expect(shown('Expense')[0]).toBe('Забагато папок з категоріями');
  });
});
