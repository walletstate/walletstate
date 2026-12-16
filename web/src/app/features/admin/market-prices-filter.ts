import { localToInstant } from '../../core/entries/entry-time';
import {
  MaxIds,
  type ParamValues,
  emptyLedgerFilter,
  isIsoDate,
  isLedgerId,
} from '../../core/ledger-filter/ledger-filter';
import { periodText } from '../../core/ledger-filter/ledger-chips';
import type { ActiveFilter } from '../../ui/tag-filter/active-filters';

/** What narrows the market prices: the assets on each side of the pair, and a range of dates (`YYYY-MM-DD`). */
export interface PriceFilter {
  /** «З активів»: the base of the price is one of these. */
  readonly bases: readonly string[];
  /** «В активи»: the quote of the price is one of these. */
  readonly quotes: readonly string[];
  readonly from: string | null;
  readonly to: string | null;
}

export const emptyPriceFilter: PriceFilter = { bases: [], quotes: [], from: null, to: null };

/** The parameters of the page address; each is dropped from it when it holds no valid value. */
export const PriceParams = ['base', 'quote', 'from', 'to'] as const;
export type PriceParam = (typeof PriceParams)[number];

export interface ParsedPriceFilter {
  readonly filter: PriceFilter;
  /** The parameters that were no valid value; they are left out of the filter and dropped from the address. */
  readonly invalid: readonly PriceParam[];
}

/** The filter of an address: `?base=1&base=2&quote=3&from=2026-12-01&to=2026-12-07`. */
export function parsePriceFilter(params: ParamValues): ParsedPriceFilter {
  const invalid = new Set<PriceParam>();
  const ids = (name: 'base' | 'quote'): string[] => {
    const values = [...new Set(params.getAll(name))];
    if (values.some((v) => !isLedgerId(v)) || values.length > MaxIds) {
      invalid.add(name);
      return [];
    }
    return values;
  };
  const date = (name: 'from' | 'to'): string | null => {
    const [value, ...rest] = params.getAll(name);
    if (value === undefined) return null;
    if (rest.length > 0 || !isIsoDate(value)) {
      invalid.add(name);
      return null;
    }
    return value;
  };
  let from = date('from');
  let to = date('to');
  if (from && to && from > to) {
    invalid.add('from');
    invalid.add('to');
    from = null;
    to = null;
  }
  const filter: PriceFilter = { bases: ids('base'), quotes: ids('quote'), from, to };
  return { filter, invalid: PriceParams.filter((p) => invalid.has(p)) };
}

/** The filter as the address holds it (`null` removes a parameter). */
export function priceFilterParams(
  filter: PriceFilter,
): Record<PriceParam, readonly string[] | string | null> {
  return {
    base: filter.bases.length ? filter.bases : null,
    quote: filter.quotes.length ? filter.quotes : null,
    from: filter.from,
    to: filter.to,
  };
}

/** How many values are set: the dates count as one. */
export const priceFilterCount = (filter: PriceFilter): number =>
  filter.bases.length + filter.quotes.length + (filter.from || filter.to ? 1 : 0);

export const isPriceFilterEmpty = (filter: PriceFilter): boolean => priceFilterCount(filter) === 0;

/** The date after `YYYY-MM-DD`. */
export function dayAfter(key: string): string {
  const [y, mo, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y ?? 0, (mo ?? 1) - 1, (d ?? 1) + 1)).toISOString().slice(0, 10);
}

/**
 * The half-open range `[from, to)` of instants the dates mean in a zone: from the start of «Дата з» to the start of
 * the day after «Дата по», which is what the server takes.
 */
export function priceRange(
  filter: PriceFilter,
  zone: string,
): { readonly from?: string; readonly to?: string } {
  return {
    ...(filter.from ? { from: localToInstant(filter.from, zone) } : {}),
    ...(filter.to ? { to: localToInstant(dayAfter(filter.to), zone) } : {}),
  };
}

/** The query of `listMarketPrices` for a filter (without paging). */
export function priceQuery(filter: PriceFilter, zone: string) {
  return {
    ...(filter.bases.length ? { base: filter.bases } : {}),
    ...(filter.quotes.length ? { quote: filter.quotes } : {}),
    ...priceRange(filter, zone),
  };
}

/** The ticker of an asset id, `undefined` when it is not a global asset. */
export type PriceNames = (id: string) => string | undefined;

/** One chip for the dates and one per picked asset; ids are `date`, `base:12`, `quote:12`. */
export function priceActiveFilters(
  filter: PriceFilter,
  ticker: PriceNames,
): readonly ActiveFilter[] {
  const unknown = $localize`:@@ledgerFilter.chip.unknown:unknown`;
  const chips: ActiveFilter[] = [];
  if (filter.from || filter.to)
    chips.push({
      id: 'date',
      name: $localize`:@@adminPrices.chip.date:Date`,
      text: periodText({ ...emptyLedgerFilter, from: filter.from, to: filter.to }),
    });
  for (const id of filter.bases)
    chips.push({
      id: `base:${id}`,
      name: $localize`:@@adminPrices.section.bases:From assets`,
      text: ticker(id) ?? unknown,
    });
  for (const id of filter.quotes)
    chips.push({
      id: `quote:${id}`,
      name: $localize`:@@adminPrices.section.quotes:To assets`,
      text: ticker(id) ?? unknown,
    });
  return chips;
}

/** The filter without the value a chip stands for. */
export function withoutPriceValue(filter: PriceFilter, chipId: string): PriceFilter {
  if (chipId === 'date') return { ...filter, from: null, to: null };
  const [kind, id] = chipId.split(':');
  if (kind === 'base') return { ...filter, bases: filter.bases.filter((b) => b !== id) };
  if (kind === 'quote') return { ...filter, quotes: filter.quotes.filter((q) => q !== id) };
  return filter;
}
