import type { DraftProblem, ProblemReason, SkipReason } from '../../api/generated';
import type { EntryLookups } from '../../core/entries/entry-lookups';

/** The words for why a row was not drafted, and the hint on what to do, when there is one. */
export function skipText(
  reason: SkipReason,
  accountLookup: string | null,
): { text: string; hint: string | null } {
  switch (reason.kind) {
    case 'FieldProblem': {
      const name = reason.field;
      return {
        text: $localize`:@@preview.skipField:Field ${name}:field: cannot be read.`,
        hint: null,
      };
    }
    case 'MissingValue': {
      const name = reason.binding;
      if (name === 'dedup') {
        return {
          text: $localize`:@@preview.skipMissingDedup:No value of the dedup key.`,
          hint: null,
        };
      }
      return {
        text: $localize`:@@preview.skipMissing:No value for “${name}:binding:”.`,
        hint: null,
      };
    }
    case 'AccountUnresolved': {
      const value = reason.value ?? '';
      const lookup = accountLookup;
      return {
        text: $localize`:@@preview.skipAccount:Account not found: ${value}:value:`,
        hint: lookup
          ? $localize`:@@preview.skipAccountHint:Add it to the lookup “${lookup}:lookup:”, and the row becomes an entry.`
          : null,
      };
    }
    case 'ZeroAmount':
      return { text: $localize`:@@preview.skipZero:The amount is zero.`, hint: null };
    case 'AssetUnresolved':
      return {
        text: $localize`:@@preview.skipAsset:The asset is not known: the lookup does not find it and the account takes any.`,
        hint: null,
      };
  }
}

/** The words for what the ledger would refuse in a draft. */
export function problemText(problem: DraftProblem, accounts: EntryLookups): string {
  switch (problem.kind) {
    case 'AccountMissing':
      return $localize`:@@preview.problemMissing:The account does not exist.`;
    case 'AccountRetired': {
      const name = accounts.nameOf(problem.account);
      return $localize`:@@preview.problemRetired:Account ${name}:account: is archived.`;
    }
    case 'AssetNotEnabled': {
      const asset = accounts.assetOf(problem.asset).ticker;
      return $localize`:@@preview.problemAsset:${asset}:asset: is not enabled in the wallet.`;
    }
    case 'AssetNotSupported': {
      const name = accounts.nameOf(problem.account);
      const asset = accounts.assetOf(problem.asset).ticker;
      return $localize`:@@preview.problemSupported:Account ${name}:account: does not accept ${asset}:asset:.`;
    }
    case 'Unbalanced':
      return $localize`:@@preview.problemUnbalanced:The postings do not balance.`;
  }
}

/** Why a field of a row could not be read. */
export function reasonText(reason: ProblemReason): string {
  switch (reason) {
    case 'NotText':
      return $localize`:@@preview.reasonNotText:not text`;
    case 'NotNumber':
      return $localize`:@@preview.reasonNotNumber:not a number`;
    case 'NotDateTime':
      return $localize`:@@preview.reasonNotDate:not a date`;
    case 'TooPrecise':
      return $localize`:@@preview.reasonTooPrecise:too many digits`;
  }
}
