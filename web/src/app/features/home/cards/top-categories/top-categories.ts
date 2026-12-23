import type { AccountId, AssetId, TopCategories } from '../../../../api/generated';
import { sumsQuery } from '../../../../core/analytics/sum-links';
import { leftItems } from '../../../../core/analytics/unpriced';
import type { Cell, Side, TreeRow } from '../../../../core/analytics/totals-view';
import {
  addAmounts,
  negateAmount,
  percentOf,
  signOf,
  sumAmounts,
  underOnePercent,
} from '../../../../core/entries/decimal';
import { MaxIds } from '../../../../core/ledger-filter/ledger-filter';
import type { CardData, Need } from '../../card-data';
import type { CardResult, TopBelow, TopGroup, TopRest, TopRow } from '../card-result';
import { filterHead, readTotals, totalsNeeds } from '../filter';

/** The totals «Топ категорій» asks for: the filter alone, without a comparison. */
export function topCategoriesNeeds(content: TopCategories): readonly Need[] {
  return totalsNeeds(content.filter, {}, content.currency);
}

const shareText = (part: string, whole: string): string =>
  underOnePercent(part, whole) ? '<1 %' : `${percentOf(part, whole)} %`;

const cellOf = (row: TreeRow, asset: AssetId): Cell | undefined =>
  row.cells.find((c) => c.asset === asset);

/** Rows ranked in a group: top-level folders and categories outside folders, or every category. */
function ranked(side: Side, byFolders: boolean): readonly TreeRow[] {
  return side.rows.filter((r) => (byFolders ? r.depth === 0 : !r.folder));
}

/** The categories a folder row sums in an asset: the leaf rows below it in tree order that have a sum there. */
function categoriesOf(side: Side, folder: TreeRow, asset: AssetId): readonly AccountId[] {
  const at = side.rows.indexOf(folder);
  const ids: AccountId[] = [];
  for (const row of side.rows.slice(at + 1)) {
    if (row.depth <= folder.depth) break;
    if (!row.folder && cellOf(row, asset)) ids.push(row.id as AccountId);
  }
  return ids;
}

/**
 * The groups of the card: per asset the rows by their sum, largest first (equal sums keep the order of the wallet),
 * their shares of the positive rows' sum, the rest as one row, and the rows below zero named apart.
 */
export function topGroups(
  side: Side,
  content: TopCategories,
  data: CardData,
  links: (ids: readonly AccountId[], asset: AssetId) => TopRow['link'],
): readonly TopGroup[] {
  const byFolders = content.groupBy === 'Folders';
  const rows = ranked(side, byFolders);
  return side.total.flatMap((total): TopGroup[] => {
    const asset = total.asset;
    const items = rows.flatMap((row) => {
      const amount = cellOf(row, asset)?.amount;
      return amount !== undefined && signOf(amount) !== 0 ? [{ row, amount }] : [];
    });
    const positive = items
      .filter((i) => signOf(i.amount) > 0)
      .sort((a, b) => signOf(addAmounts(b.amount, negateAmount(a.amount))));
    const negative = items.filter((i) => signOf(i.amount) < 0);
    if (items.length === 0) return [];
    const whole = sumAmounts(positive.map((i) => i.amount));
    const row = (i: (typeof items)[number]): TopRow => ({
      id: i.row.id,
      name: i.row.label,
      folder: i.row.folder,
      retired: i.row.retired,
      amount: i.amount,
      share: shareText(i.amount, whole),
      bar: percentOf(i.amount, whole, 1) ?? 0,
      link: links(i.row.folder ? categoriesOf(side, i.row, asset) : [i.row.id as AccountId], asset),
    });
    const shown = positive.slice(0, content.limit);
    const left = positive.slice(content.limit);
    const leftSum = sumAmounts(left.map((i) => i.amount));
    const rest: TopRest | null =
      left.length === 0
        ? null
        : {
            count: left.length,
            folders: byFolders,
            amount: leftSum,
            share: shareText(leftSum, whole),
            bar: percentOf(leftSum, whole, 1) ?? 0,
          };
    const below: TopBelow[] = negative.map((i) => ({
      id: i.row.id,
      name: i.row.label,
      amount: i.amount,
    }));
    return [{ asset: data.assetOf(asset), total: total.amount, rows: shown.map(row), rest, below }];
  });
}

/** «Топ категорій» as it can be shown now. */
export function presentTopCategories(content: TopCategories, data: CardData): CardResult {
  const currency = content.currency ?? null;
  const read = readTotals(content.filter, {}, data, currency);
  if (read.kind === 'result') return read.result;
  const head = filterHead(read.filter, data.ledger.names(), read.totals, 'None', currency);
  const side = content.side === 'Expenses' ? read.view.expenses : read.view.income;
  const groups = topGroups(side, content, data, (ids, asset) =>
    ids.length === 0 || ids.length > MaxIds
      ? null
      : sumsQuery(read.filter, read.folderKind, ids, asset, null, currency !== null),
  );
  const unpriced = leftItems(read.left, (id) => data.assetOf(id), [
    content.side === 'Expenses' ? 'expenses' : 'income',
  ]);
  if (groups.length === 0 && unpriced.length === 0)
    return { kind: 'noSums', head, side: read.view.empty ? 'both' : content.side };
  return {
    kind: 'top',
    head,
    side: content.side,
    view: content.view ?? 'Bars',
    groups,
    unpriced,
  };
}
