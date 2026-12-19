/**
 * Decimal strings without floats: amounts travel as JSON strings and are added and compared with integers.
 * A value is `units / 10^scale`.
 */
interface Dec {
  readonly units: bigint;
  readonly scale: number;
}

const Minus = '−';

function parse(text: string): Dec | null {
  const m = /^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(text.trim());
  if (!m) return null;
  const fraction = m[3] ?? '';
  const exponent = Number(m[4] ?? 0);
  let units = BigInt((m[2] ?? '0') + fraction);
  let scale = fraction.length - exponent;
  if (scale < 0) {
    units *= 10n ** BigInt(-scale);
    scale = 0;
  }
  return { units: m[1] === '-' ? -units : units, scale };
}

const raise = (d: Dec, scale: number): bigint => d.units * 10n ** BigInt(scale - d.scale);

function plain(d: Dec): string {
  const negative = d.units < 0n;
  const digits = (negative ? -d.units : d.units).toString().padStart(d.scale + 1, '0');
  const whole = digits.slice(0, digits.length - d.scale);
  const fraction = digits.slice(digits.length - d.scale).replace(/0+$/, '');
  return `${negative ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}`;
}

function of(text: string): Dec {
  const d = parse(text);
  if (!d) throw new Error(`not a decimal: ${text}`);
  return d;
}

export function addAmounts(a: string, b: string): string {
  const x = of(a);
  const y = of(b);
  const scale = Math.max(x.scale, y.scale);
  return plain({ units: raise(x, scale) + raise(y, scale), scale });
}

/** The exact product of two decimal strings. */
export function multiplyAmounts(a: string, b: string): string {
  const x = of(a);
  const y = of(b);
  return plain({ units: x.units * y.units, scale: x.scale + y.scale });
}

export function negateAmount(a: string): string {
  const x = of(a);
  return plain({ units: -x.units, scale: x.scale });
}

export function sumAmounts(list: readonly string[]): string {
  return list.reduce(addAmounts, '0');
}

export function signOf(a: string): -1 | 0 | 1 {
  const { units } = of(a);
  return units < 0n ? -1 : units > 0n ? 1 : 0;
}

/** Whether two decimal strings are the same number: `810.7` and `810.70` are. */
export function sameAmount(a: string, b: string): boolean {
  return signOf(addAmounts(a, negateAmount(b))) === 0;
}

/** Whether a positive decimal string is at least one. */
export function atLeastOne(a: string): boolean {
  const x = of(a);
  return x.units >= 10n ** BigInt(x.scale);
}

/** A non-negative decimal string rounded half up to at most `digits` decimal places, without trailing zeros. */
export function roundAmount(a: string, digits = 8): string {
  const x = of(a);
  if (x.scale <= digits) return plain(x);
  const drop = 10n ** BigInt(x.scale - digits);
  return plain({ units: (x.units + drop / 2n) / drop, scale: digits });
}

/**
 * The change from `base` to `current` in whole percent, rounded half away from zero; null when `base` is zero or
 * negative (there is nothing to compare with). Exact: integers only.
 */
export function percentChange(current: string, base: string): number | null {
  const c = of(current);
  const b = of(base);
  if (b.units <= 0n) return null;
  const scale = Math.max(c.scale, b.scale);
  const den = raise(b, scale);
  const diff = raise(c, scale) - den;
  const magnitude = ((diff < 0n ? -diff : diff) * 100n * 2n + den) / (2n * den);
  return Number(diff < 0n ? -magnitude : magnitude);
}

/**
 * The part of the whole in percent, rounded half up to `digits` decimal places; null when the whole is not positive.
 * Exact: integers only.
 */
export function percentOf(part: string, whole: string, digits = 0): number | null {
  const w = of(whole);
  if (w.units <= 0n) return null;
  const p = of(part);
  const scale = Math.max(p.scale, w.scale);
  const den = raise(w, scale);
  const num = raise(p, scale) * 100n * 10n ** BigInt(digits);
  return Number((num * 2n + den) / (2n * den)) / 10 ** digits;
}

/** Whether a positive part is less than one percent of a positive whole (a share that rounds to 0 or 1 is still smaller). */
export function underOnePercent(part: string, whole: string): boolean {
  const p = of(part);
  const w = of(whole);
  const scale = Math.max(p.scale, w.scale);
  return raise(p, scale) * 100n < raise(w, scale);
}

/** One divided by a positive decimal string, rounded to `digits` decimal places, without trailing zeros. */
export function reciprocalAmount(a: string, digits = 8): string {
  const x = of(a);
  if (x.units <= 0n) throw new Error(`not positive: ${a}`);
  const scaled = (2n * 10n ** BigInt(x.scale + digits) + x.units) / (2n * x.units);
  return plain({ units: scaled, scale: digits });
}

export const MaxFractionDigits = 18;
const MaxSignificantDigits = 38;

export type AmountProblem = 'format' | 'zero' | 'negative' | 'scale' | 'assetScale';

export type CheckedAmount =
  | { readonly ok: true; readonly value: string }
  | { readonly ok: false; readonly problem: AmountProblem };

/**
 * Reads what the user typed (decimal comma or point, spaces between thousands, a typographic minus) as a decimal
 * string for the API. Without `signed` only positive amounts are accepted. With a `scale` (an asset's decimal places)
 * an amount with more significant decimal places is refused: trailing zeros do not count, 12,340 is 12,34.
 */
export function checkAmount(text: string, signed = false, scale?: number): CheckedAmount {
  const typed = text.replace(/\s/g, '').replace(',', '.').replace(Minus, '-');
  const m = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(typed);
  if (!m) return { ok: false, problem: 'format' };
  const whole = (m[2] ?? '').replace(/^0+(?=\d)/, '');
  const fraction = m[3] ?? '';
  if (fraction.length > MaxFractionDigits) return { ok: false, problem: 'scale' };
  if ((whole === '0' ? 0 : whole.length) + fraction.length > MaxSignificantDigits)
    return { ok: false, problem: 'format' };
  const value = `${m[1] === '-' ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}`;
  if (signOf(value) === 0) return { ok: false, problem: 'zero' };
  if (!signed && m[1] !== '') return { ok: false, problem: m[1] === '-' ? 'negative' : 'format' };
  if (scale !== undefined && fraction.replace(/0+$/, '').length > scale)
    return { ok: false, problem: 'assetScale' };
  return { ok: true, value };
}

/** An amount for an input: the decimal comma, as users type it. */
export function toInput(value: string): string {
  return value.replace('.', ',');
}
