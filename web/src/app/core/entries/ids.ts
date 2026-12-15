import type { AccountId, EntryId } from '../../api/generated';

/** A string from the router becomes an entry id here, and nowhere else. */
export const toEntryId = (value: string): EntryId => value as EntryId;

export const toAccountId = (value: string): AccountId => value as AccountId;
