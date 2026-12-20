import type { FolderKind } from '../../api/generated';
import type { ActiveFilter } from '../../ui/tag-filter/active-filters';
import { kindName } from '../entries/entry-labels';
import { tagFilterText } from '../tags/tag-filter';
import type { IdDimension, LedgerFilter, PeriodPreset } from './ledger-filter';

/** What the chips call ids by: each returns a name, or `undefined` for an id the wallet does not have. */
export interface LedgerNames {
  account(id: string): string | undefined;
  category(id: string): string | undefined;
  asset(id: string): string | undefined;
  subject(id: string): string | undefined;
  folder(id: string): { readonly name: string; readonly kind: FolderKind } | undefined;
}

export const dimensionOfFolder = (kind: FolderKind): IdDimension =>
  kind === 'Accounts'
    ? 'accounts'
    : kind === 'Assets'
      ? 'assets'
      : kind === 'Subjects'
        ? 'subjects'
        : 'categories';

export function periodName(period: PeriodPreset): string {
  switch (period) {
    case 'today':
      return $localize`:@@ledgerFilter.period.today:Today`;
    case 'this-week':
      return $localize`:@@ledgerFilter.period.thisWeek:This week`;
    case 'this-month':
      return $localize`:@@ledgerFilter.period.thisMonth:This month`;
    case 'last-month':
      return $localize`:@@ledgerFilter.period.lastMonth:Last month`;
    case 'last-30-days':
      return $localize`:@@ledgerFilter.period.last30Days:30 days`;
    case 'last-12-months':
      return $localize`:@@ledgerFilter.period.last12Months:12 months`;
    case 'this-year':
      return $localize`:@@ledgerFilter.period.thisYear:This year`;
    case 'last-year':
      return $localize`:@@ledgerFilter.period.lastYear:Last year`;
  }
}

/** `2026-11-01` as `01.11.2026`. */
export const dottedDate = (iso: string): string => iso.split('-').reverse().join('.');

/** The text of the period chip: a preset's name, or the range («01.11.2026 – 30.11.2026», «з 01.01.2026», «до 30.11.2026»). */
export function periodText(filter: LedgerFilter): string {
  if (filter.period) return periodName(filter.period);
  const [from, to] = [filter.from, filter.to].map((d) => (d ? dottedDate(d) : null));
  if (from && to) return `${from} – ${to}`;
  if (from) return $localize`:@@ledgerFilter.chip.periodFrom:from ${from}:date:`;
  return $localize`:@@ledgerFilter.chip.periodTo:to ${to ?? ''}:date:`;
}

const group = (decimal: string): string => {
  const [whole = '0', fraction] = decimal.split('.');
  const grouped = new Intl.NumberFormat('uk-UA').format(BigInt(whole));
  return fraction ? `${grouped},${fraction}` : grouped;
};

/** The text of the amount chip: «від 1 000 до 5 000», «від 1 000», «до 5 000». */
export function amountText(filter: LedgerFilter): string {
  const { amountMin: min, amountMax: max } = filter;
  if (min !== null && max !== null)
    return $localize`:@@ledgerFilter.chip.amountBetween:from ${group(min)}:min: to ${group(max)}:max:`;
  if (min !== null) return $localize`:@@ledgerFilter.chip.amountFrom:from ${group(min)}:min:`;
  return $localize`:@@ledgerFilter.chip.amountTo:to ${group(max ?? '0')}:max:`;
}

const unknownText = (): string => $localize`:@@ledgerFilter.chip.unknown:unknown`;

function dimensionName(dimension: IdDimension, plural: boolean): string {
  switch (dimension) {
    case 'accounts':
      return plural
        ? $localize`:@@ledgerFilter.chip.accounts:Accounts`
        : $localize`:@@ledgerFilter.chip.account:Account`;
    case 'categories':
      return plural
        ? $localize`:@@ledgerFilter.chip.categories:Categories`
        : $localize`:@@ledgerFilter.chip.category:Category`;
    case 'assets':
      return plural
        ? $localize`:@@ledgerFilter.chip.assets:Assets`
        : $localize`:@@ledgerFilter.chip.asset:Asset`;
    case 'subjects':
      return plural
        ? $localize`:@@ledgerFilter.chip.subjects:Subjects`
        : $localize`:@@ledgerFilter.chip.subject:Subject`;
  }
}

const nameOf = (names: LedgerNames, dimension: IdDimension, id: string): string | undefined =>
  dimension === 'accounts'
    ? names.account(id)
    : dimension === 'categories'
      ? names.category(id)
      : dimension === 'assets'
        ? names.asset(id)
        : names.subject(id);

const dimensionPrefix: Readonly<Record<IdDimension, string>> = {
  accounts: 'account',
  categories: 'category',
  assets: 'asset',
  subjects: 'subject',
};

const dimensions: readonly IdDimension[] = ['accounts', 'categories', 'assets', 'subjects'];

/**
 * One chip per value of the filter, under the toolbar. Ids are `account:123`, `folder:5`, `tag:trip=lviv`, `period`,
 * so removing a chip removes exactly that value (`withoutValue`).
 */
export function ledgerActiveFilters(
  filter: LedgerFilter,
  names: LedgerNames,
): readonly ActiveFilter[] {
  const chips: ActiveFilter[] = [];
  if (filter.q)
    chips.push({ id: 'q', name: $localize`:@@ledgerFilter.chip.search:Search`, text: filter.q });
  if (filter.period || filter.from || filter.to)
    chips.push({
      id: 'period',
      name: $localize`:@@ledgerFilter.chip.period:Period`,
      text: periodText(filter),
    });
  for (const kind of filter.kinds)
    chips.push({
      id: `kind:${kind}`,
      name: $localize`:@@ledgerFilter.chip.kind:Type`,
      text: kindName(kind),
    });
  const folders = filter.folders.map((id) => ({ id, folder: names.folder(id) }));
  for (const dimension of dimensions) {
    for (const id of filter[dimension])
      chips.push({
        id: `${dimensionPrefix[dimension]}:${id}`,
        name: dimensionName(dimension, false),
        text: nameOf(names, dimension, id) ?? unknownText(),
      });
    for (const { id, folder } of folders)
      if (folder && dimensionOfFolder(folder.kind) === dimension)
        chips.push({ id: `folder:${id}`, name: dimensionName(dimension, true), text: folder.name });
  }
  for (const { id, folder } of folders)
    if (!folder)
      chips.push({
        id: `folder:${id}`,
        name: $localize`:@@ledgerFilter.chip.folder:Folder`,
        text: $localize`:@@ledgerFilter.chip.folderUnknown:unknown`,
      });
  for (const tag of filter.tags)
    chips.push({
      id: `tag:${tagFilterText(tag)}`,
      name: $localize`:@@ledgerFilter.chip.tag:Tag`,
      text: tagFilterText(tag),
    });
  if (filter.amountMin !== null || filter.amountMax !== null)
    chips.push({
      id: 'amount',
      name: $localize`:@@ledgerFilter.chip.amount:Amount`,
      text: amountText(filter),
    });
  return chips;
}

/** The filter without the value a chip stands for. */
export function withoutValue(filter: LedgerFilter, chipId: string): LedgerFilter {
  const at = chipId.indexOf(':');
  const name = at < 0 ? chipId : chipId.slice(0, at);
  const value = at < 0 ? '' : chipId.slice(at + 1);
  switch (name) {
    case 'q':
      return { ...filter, q: null };
    case 'period':
      return { ...filter, period: null, from: null, to: null };
    case 'amount':
      return { ...filter, amountMin: null, amountMax: null };
    case 'kind':
      return { ...filter, kinds: filter.kinds.filter((k) => k !== value) };
    case 'account':
      return { ...filter, accounts: filter.accounts.filter((v) => v !== value) };
    case 'category':
      return { ...filter, categories: filter.categories.filter((v) => v !== value) };
    case 'asset':
      return { ...filter, assets: filter.assets.filter((v) => v !== value) };
    case 'subject':
      return { ...filter, subjects: filter.subjects.filter((v) => v !== value) };
    case 'folder':
      return { ...filter, folders: filter.folders.filter((v) => v !== value) };
    case 'tag':
      return { ...filter, tags: filter.tags.filter((t) => tagFilterText(t) !== value) };
    default:
      return filter;
  }
}

/** The chips of the values of the filter that the wallet no longer has: ids without a name, and folders that are gone. */
export function missingValues(filter: LedgerFilter, names: LedgerNames): readonly ActiveFilter[] {
  const gone = new Set<string>();
  for (const dimension of dimensions)
    for (const id of filter[dimension])
      if (nameOf(names, dimension, id) === undefined)
        gone.add(`${dimensionPrefix[dimension]}:${id}`);
  for (const id of filter.folders) if (!names.folder(id)) gone.add(`folder:${id}`);
  return ledgerActiveFilters(filter, names).filter((chip) => gone.has(chip.id));
}
