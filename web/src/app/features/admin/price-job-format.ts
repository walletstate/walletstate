import type { PriceJobKey, RunStatus } from '../../api/generated';
import { browserZone, dateOf, dayKey, timeOf } from '../../core/entries/entry-time';

/** A job key from the router: the server answers an unknown one with `PriceJobNotFound`. */
export function toJobKey(value: string): PriceJobKey {
  return value as PriceJobKey;
}

/** What the page says about a job; the key decides, so the texts are not part of the contract. */
export interface JobText {
  readonly name: string;
  /** One line under the name on the list. */
  readonly listSub: string;
  /** The card's subtitle on the job page. */
  readonly summary: string;
  readonly source: string;
  readonly loads: string;
  /** What «Ключ у джерелі» is, for jobs that have keys. */
  readonly keyNote: string;
  readonly keyHint: string;
  readonly addText: string;
}

export function jobText(job: PriceJobKey): JobText {
  switch (job) {
    case 'NbuRates':
      return {
        name: $localize`:@@priceJob.nbu.name:NBU rates`,
        listSub: $localize`:@@priceJob.nbu.listSub:Every catalogue currency with an ISO 4217 code → UAH`,
        summary: $localize`:@@priceJob.nbu.summary:The rate of each currency for a day, set by the NBU`,
        source: 'bank.gov.ua',
        loads: $localize`:@@priceJob.nbu.loads:Every active global currency with an ISO 4217 code, its rate to UAH`,
        keyNote: '',
        keyHint: '',
        addText: '',
      };
    case 'CoinGecko':
      return {
        name: $localize`:@@priceJob.coingecko.name:Cryptocurrencies (CoinGecko)`,
        listSub: $localize`:@@priceJob.coingecko.listSub:Chosen coins → USD`,
        summary: $localize`:@@priceJob.coingecko.summary:The daily price of coins in US dollars`,
        source: $localize`:@@priceJob.coingecko.source:api.coingecko.com, free access`,
        loads: $localize`:@@priceJob.coingecko.loads:Chosen assets, the price in USD`,
        keyNote: $localize`:@@priceJob.coingecko.keyNote:the key is the coin id on CoinGecko`,
        keyHint: $localize`:@@priceJob.coingecko.keyHint:The coin id from its CoinGecko address, for example bitcoin.`,
        addText: $localize`:@@priceJob.coingecko.addText:Add the global cryptocurrencies whose price to load every day.`,
      };
    case 'Inzhur':
      return {
        name: $localize`:@@priceJob.inzhur.name:Inzhur funds`,
        listSub: $localize`:@@priceJob.inzhur.listSub:Chosen funds, NAV → UAH`,
        summary: $localize`:@@priceJob.inzhur.summary:The net asset value (NAV) of a fund unit in hryvnias`,
        source: $localize`:@@priceJob.inzhur.source:inzhur.reit (unofficial API)`,
        loads: $localize`:@@priceJob.inzhur.loads:Chosen funds, the NAV in UAH`,
        keyNote: $localize`:@@priceJob.inzhur.keyNote:the key is the fund slug from the inzhur.reit address`,
        keyHint: $localize`:@@priceJob.inzhur.keyHint:The fund slug from the inzhur.reit address, for example inzhur-reit.`,
        addText: $localize`:@@priceJob.inzhur.addText:Add the global funds whose NAV to load every day.`,
      };
    case 'BondAccrual':
      return {
        name: $localize`:@@priceJob.bond.name:Bonds: accrued coupon`,
        listSub: $localize`:@@priceJob.bond.listSub:Chosen bonds → the face value currency`,
        summary: $localize`:@@priceJob.bond.summary:The face value plus the coupon accrued since the last payment`,
        source: $localize`:@@priceJob.bond.source:Bond terms in the catalogue`,
        loads: $localize`:@@priceJob.bond.loads:Chosen bonds, in the face value currency`,
        keyNote: '',
        keyHint: '',
        addText: $localize`:@@priceJob.bond.addText:Add the global bonds with terms whose price to count every day.`,
      };
  }
}

/** A job name for text that has only the key (a job the server knows and this page does not). */
export const knownJobs: readonly PriceJobKey[] = ['NbuRates', 'CoinGecko', 'Inzhur', 'BondAccrual'];

export function jobName(job: PriceJobKey): string {
  return knownJobs.includes(job) ? jobText(job).name : job;
}

export interface StatusLook {
  readonly label: string;
  readonly tone: 'pos' | 'warn' | 'neg' | 'accent';
  readonly dot: boolean;
}

export function statusLook(status: RunStatus): StatusLook {
  switch (status) {
    case 'Succeeded':
      return { label: $localize`:@@priceRun.succeeded:Succeeded`, tone: 'pos', dot: false };
    case 'PartlyFailed':
      return { label: $localize`:@@priceRun.partlyFailed:With problems`, tone: 'warn', dot: false };
    case 'Failed':
      return { label: $localize`:@@priceRun.failed:Failed`, tone: 'neg', dot: false };
    case 'Running':
      return { label: $localize`:@@priceRun.running:Running`, tone: 'accent', dot: true };
  }
}

const two = (n: number): string => String(n).padStart(2, '0');

/** `01.11.2026` for a date `2026-11-01`. */
export function dateText(date: string): string {
  const [y, m, d] = date.split('-');
  return `${d}.${m}.${y}`;
}

/** One date, or a range written once with the year: `01.11–30.11.2026` (`16.12.2025–14.12.2026` across years). */
export function rangeText(from: string, to: string): string {
  if (from === to) return dateText(from);
  if (from.slice(0, 4) !== to.slice(0, 4)) return `${dateText(from)}–${dateText(to)}`;
  return `${dateText(from).slice(0, 5)}–${dateText(to)}`;
}

function dayDiff(key: string, today: string): number {
  return Math.round(
    (Date.parse(`${key}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000,
  );
}

/** «Сьогодні, 03:00», «Вчора, 21:10», «13.12.2026, 03:00» in the browser's zone. */
export function whenText(instant: string, zone: string = browserZone()): string {
  const diff = dayDiff(dayKey(instant, zone), dayKey(Date.now(), zone));
  const time = timeOf(instant, zone);
  if (diff === 0) return $localize`:@@priceRun.today:Today, ${time}:time:`;
  if (diff === -1) return $localize`:@@priceRun.yesterday:Yesterday, ${time}:time:`;
  return `${dateOf(instant, zone)}, ${time}`;
}

/** «Завтра о 03:00», «Сьогодні о 03:00», else the date and time. */
export function nextText(instant: string | null | undefined, zone: string = browserZone()): string {
  if (!instant) return '—';
  const diff = dayDiff(dayKey(instant, zone), dayKey(Date.now(), zone));
  const time = timeOf(instant, zone);
  if (diff === 0) return $localize`:@@priceRun.nextToday:Today at ${time}:time:`;
  if (diff === 1) return $localize`:@@priceRun.nextTomorrow:Tomorrow at ${time}:time:`;
  return `${dateOf(instant, zone)}, ${time}`;
}

/** `2 с`, `2 хв 31 с`, `1 год 5 хв`; a dash while the run has not finished. */
export function durationText(startedAt: string, finishedAt: string | null | undefined): string {
  if (!finishedAt) return '—';
  const seconds = Math.max(0, Math.round((Date.parse(finishedAt) - Date.parse(startedAt)) / 1000));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return $localize`:@@priceRun.hours:${h}:h: h ${m}:m: min`;
  if (m > 0) return $localize`:@@priceRun.minutes:${m}:m: min ${s}:s: s`;
  return $localize`:@@priceRun.seconds:${s}:s: s`;
}

/** Today in the browser's zone as `2026-12-15`. */
export function todayKey(zone: string = browserZone()): string {
  return dayKey(Date.now(), zone);
}

/** The date `days` before a date `2026-12-15`. */
export function daysBefore(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const moved = new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, (d ?? 1) - days));
  return `${moved.getUTCFullYear()}-${two(moved.getUTCMonth() + 1)}-${two(moved.getUTCDate())}`;
}

/** Days from one date to another, both included. */
export function daysBetween(from: string, to: string): number {
  return dayDiff(to, from) + 1;
}
