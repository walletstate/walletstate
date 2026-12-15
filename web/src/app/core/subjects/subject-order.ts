import type { FolderId, SubjectView } from '../../api/generated';
import { type LeafOps, leavesIn, placed as placedIn } from '../folders/folder-leaves';

/** The ordering facts of subjects; the rows are added by `subjectOps` in the subjects tab. */
export const subjectOrder: Omit<LeafOps<SubjectView>, 'node'> = {
  key: (s) => s.id,
  nodeId: (s) => `subject-${s.id}`,
  folder: (s) => s.folder ?? null,
  idx: (s) => s.idx,
  placeAt: (s, folder, idx) => ({ ...s, folder, idx }),
  isHidden: (s) => !s.isActive,
  label: (s) => s.name,
};

const ops: LeafOps<SubjectView> = { ...subjectOrder, node: (s) => ({ id: s.id, label: s.name }) };

/** The subjects a folder (null: the top level) holds, in order, retired ones included. */
export function inFolder(
  list: readonly SubjectView[],
  folder: FolderId | null,
): readonly SubjectView[] {
  return leavesIn(list, ops, folder);
}

/** The list after `subject` moved into `folder` at `index` among the subjects already there; both folders are renumbered like the server does. */
export function placed(
  list: readonly SubjectView[],
  subject: SubjectView,
  folder: FolderId | null,
  index: number,
): readonly SubjectView[] {
  return placedIn(list, subject, folder, index, ops);
}
