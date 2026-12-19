/** Times of wallet data: an instant shown in a zone (the wallet's). */

/** The browser's own zone: for wallet creation and pages without a wallet; wallet screens use the wallet's. */
export const browserZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

const two = (n: number): string => String(n).padStart(2, '0');

interface Parts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
}

function partsIn(ms: number, zone: string): Parts {
  const found = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(new Date(ms));
  const n = (type: string): number => Number(found.find((p) => p.type === type)?.value ?? 0);
  return {
    year: n('year'),
    month: n('month'),
    day: n('day'),
    hour: n('hour'),
    minute: n('minute'),
    second: n('second'),
  };
}

const asUtc = (p: Parts): number =>
  Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);

/** The zone's offset from UTC at an instant, in milliseconds. */
function offsetAt(ms: number, zone: string): number {
  return asUtc(partsIn(ms, zone)) - Math.floor(ms / 1000) * 1000;
}

/** The instant (ISO) of a local date and time (`2026-11-26T14:32`, seconds optional) in a zone. */
export function localToInstant(local: string, zone: string, millis = 0): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(local);
  if (!m) throw new Error(`not a local time: ${local}`);
  const guess = Date.UTC(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
    Number(m[4] ?? 0),
    Number(m[5] ?? 0),
    Number(m[6] ?? 0),
    millis,
  );
  const first = guess - offsetAt(guess, zone);
  const second = guess - offsetAt(first, zone);
  return new Date(second).toISOString();
}

/** The local date and time (`2026-11-26T14:32`) of an instant in a zone. */
export function instantToLocal(instant: string, zone: string): string {
  const p = partsIn(Date.parse(instant), zone);
  return `${p.year}-${two(p.month)}-${two(p.day)}T${two(p.hour)}:${two(p.minute)}`;
}

/** The date (`2026-11-26`) an instant falls on in a zone. */
export function dayKey(instant: string | number, zone: string): string {
  const p = partsIn(typeof instant === 'number' ? instant : Date.parse(instant), zone);
  return `${p.year}-${two(p.month)}-${two(p.day)}`;
}

/** The last millisecond of a date (`2026-11-26`) in a zone, as an instant. */
export function endOfDay(date: string, zone: string): string {
  return localToInstant(`${date}T23:59:59`, zone, 999);
}

export function timeOf(instant: string, zone: string): string {
  const p = partsIn(Date.parse(instant), zone);
  return `${two(p.hour)}:${two(p.minute)}`;
}

/** `26.11.2026` in a zone. */
export function dateOf(instant: string, zone: string): string {
  const p = partsIn(Date.parse(instant), zone);
  return `${two(p.day)}.${two(p.month)}.${p.year}`;
}

/** `26.11.2026, 14:32` in a zone. */
export function dateTimeOf(instant: string, zone: string): string {
  const p = partsIn(Date.parse(instant), zone);
  return `${two(p.day)}.${two(p.month)}.${p.year}, ${two(p.hour)}:${two(p.minute)}`;
}

/** `26.11 14:32` in a zone; `26.11.2025 14:32` when the year is not `currentYear` (by default this year in the zone). */
export function shortDateTimeOf(
  instant: string,
  zone: string,
  currentYear: number = partsIn(Date.now(), zone).year,
): string {
  const p = partsIn(Date.parse(instant), zone);
  const year = p.year === currentYear ? '' : `.${p.year}`;
  return `${two(p.day)}.${two(p.month)}${year} ${two(p.hour)}:${two(p.minute)}`;
}

/** `26 листопада` (with the year when it is not the current one) for a date `2026-11-26`. */
export function dayText(key: string, currentYear: number): string {
  const [y, mo, d] = key.split('-').map(Number);
  return new Intl.DateTimeFormat('uk-UA', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    ...(y === currentYear ? {} : { year: 'numeric' as const }),
  }).format(Date.UTC(y ?? 0, (mo ?? 1) - 1, d ?? 1));
}

/** `26 листопада` like `dayText`, and the year as `2025` (without «р.») when it is not the current one. */
export function dayLabel(key: string, currentYear: number): string {
  const [y, mo, d] = key.split('-').map(Number);
  const parts = new Intl.DateTimeFormat('uk-UA', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    ...(y === currentYear ? {} : { year: 'numeric' as const }),
  }).formatToParts(Date.UTC(y ?? 0, (mo ?? 1) - 1, d ?? 1));
  return parts
    .filter((p, i) => !(p.type === 'literal' && i === parts.length - 1 && /р/.test(p.value)))
    .map((p) => p.value)
    .join('')
    .trim();
}

/** The date before a date `2026-11-26`. */
export function dayBefore(key: string): string {
  const [y, mo, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y ?? 0, (mo ?? 1) - 1, (d ?? 1) - 1)).toISOString().slice(0, 10);
}

/** `14 груд.` (with the year when it is not the current one) for a date `2026-12-14`. */
export function shortDayText(key: string, currentYear: number): string {
  const [y, mo, d] = key.split('-').map(Number);
  return new Intl.DateTimeFormat('uk-UA', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    ...(y === currentYear ? {} : { year: 'numeric' as const }),
  }).format(Date.UTC(y ?? 0, (mo ?? 1) - 1, d ?? 1));
}

/** `Неділя` for a date `2026-12-13`, in Ukrainian with a capital and the app's apostrophe. */
export function weekdayText(key: string): string {
  const [y, mo, d] = key.split('-').map(Number);
  const name = new Intl.DateTimeFormat('uk-UA', { timeZone: 'UTC', weekday: 'long' })
    .format(Date.UTC(y ?? 0, (mo ?? 1) - 1, d ?? 1))
    .replace('ʼ', "'");
  return name.charAt(0).toLocaleUpperCase('uk-UA') + name.slice(1);
}
