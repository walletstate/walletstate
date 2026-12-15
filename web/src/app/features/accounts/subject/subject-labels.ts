import type {
  AccountId,
  AssetId,
  AssetType,
  SubjectLink,
  SubjectView,
} from '../../../api/generated';

/** What a subject is linked to, as the tree and the subject page show it. */
export function linkLabel(
  link: SubjectLink | null | undefined,
  ticker: (asset: AssetId) => string,
  account: (id: AccountId) => string,
): string {
  if (!link) return $localize`:@@subject.noLink:no link`;
  return link.type === 'Asset' ? ticker(link.asset) : account(link.account);
}

/** Whether a subject is linked to an asset that pays income (a `Bond`, `Fund` or `Stock`): the one that can have payout settings. */
export function paysOut(
  subject: Pick<SubjectView, 'link'>,
  typeOf: (asset: AssetId) => AssetType | undefined,
): boolean {
  const link = subject.link;
  const type = link?.type === 'Asset' ? typeOf(link.asset) : undefined;
  return type === 'Bond' || type === 'Fund' || type === 'Stock';
}
