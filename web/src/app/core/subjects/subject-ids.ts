import type { SubjectId } from '../../api/generated';

/** A string from the router becomes a subject id here, and nowhere else. */
export const toSubjectId = (value: string): SubjectId => value as SubjectId;
