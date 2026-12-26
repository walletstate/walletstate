export interface AmountAsset {
  readonly type?: string;
  readonly ticker: string;
  readonly symbol?: string | null;
  readonly scale?: number | null;
}

export interface FormattedAmount {
  readonly shown: string;
  /** The full stored precision; equals `shown` when nothing is hidden. */
  readonly full: string;
  readonly negative: boolean;
}

const Minus = '−';
const NoBreakSpace = ' ';
const DefaultScale: Readonly<Record<string, number>> = { fiat: 2, crypto: 8 };

const typeOf = (asset: AmountAsset): string | undefined => asset.type?.toLowerCase();

export function scaleFor(asset: AmountAsset): number {
  const type = typeOf(asset);
  return asset.scale ?? (type ? DefaultScale[type] : undefined) ?? 2;
}

/** Formats a decimal string by the design system's amount rules (`design/components/amount.js`). */
export function formatAmount(
  value: string,
  asset: AmountAsset,
  options: { readonly perUnit?: boolean } = {},
): FormattedAmount {
  const scale = scaleFor(asset);
  const unit = asset.symbol ?? asset.ticker;
  const stored = storedDigits(value);
  const trimmed = typeOf(asset) !== undefined && typeOf(asset) !== 'fiat';
  if (options.perUnit) {
    // A rate: every stored digit, never fewer than a fiat scale, nothing hidden.
    const text = `${format(value, trimmed ? 0 : scale, trimmed ? stored : Math.max(scale, stored))}${NoBreakSpace}${unit}`;
    return { shown: text, full: text, negative: value.trim().startsWith('-') };
  }
  const shown = format(value, trimmed ? 0 : scale, scale);
  const full = trimmed ? format(value, 0, stored) : format(value, scale, Math.max(scale, stored));
  return {
    shown: `${shown}${NoBreakSpace}${unit}`,
    full: `${full}${NoBreakSpace}${unit}`,
    negative: value.trim().startsWith('-'),
  };
}

const shortFormat = new Intl.NumberFormat('uk-UA', {
  notation: 'compact',
  maximumSignificantDigits: 3,
});

/** A sum as a few characters, «477 тис. ₴», where an exact one does not fit. */
export function shortAmount(value: string, asset: AmountAsset): string {
  const abs = value.trim().replace(/^[-+]/, '');
  const sign = value.trim().startsWith('-') && Number(abs) !== 0 ? Minus : '';
  const text = shortFormat.format(abs as Intl.StringNumericLiteral);
  return `${sign}${text}${NoBreakSpace}${asset.symbol ?? asset.ticker}`;
}

function format(value: string, minDigits: number, maxDigits: number): string {
  const trimmed = value.trim();
  const negative = trimmed.startsWith('-');
  const abs = trimmed.replace(/^[-+]/, '');
  const text = new Intl.NumberFormat('uk-UA', {
    minimumFractionDigits: minDigits,
    maximumFractionDigits: maxDigits,
  }).format(abs as Intl.StringNumericLiteral);
  return (negative && Number(abs) !== 0 ? Minus : '') + text;
}

function storedDigits(value: string): number {
  const fraction = value.split('.')[1] ?? '';
  return fraction.replace(/0+$/, '').length;
}
