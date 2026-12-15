/** `UTC+02:00` for a zone at an instant (`UTC+00:00` for zero), from the browser's own time zone data. */
export function utcOffset(zone: string, at: Date = new Date()): string {
  let name = 'GMT';
  try {
    name =
      new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' })
        .formatToParts(at)
        .find((p) => p.type === 'timeZoneName')?.value ?? 'GMT';
  } catch {
    // An id the browser does not know shows as UTC.
  }
  const match = /([+\-−])(\d{1,2})(?::(\d{2}))?/.exec(name);
  if (!match) return 'UTC+00:00';
  const sign = match[1] === '+' ? '+' : '-';
  return `UTC${sign}${(match[2] ?? '0').padStart(2, '0')}:${match[3] ?? '00'}`;
}

const plain = (text: string): string => text.toLowerCase().replaceAll('_', ' ');

/** The zones whose id (underscores read as spaces) or offset contains the typed text, in the given order. */
export function filterZones(
  zones: readonly string[],
  offsets: ReadonlyMap<string, string>,
  query: string,
): readonly string[] {
  const text = plain(query.trim());
  if (!text) return zones;
  return zones.filter(
    (z) => plain(z).includes(text) || (offsets.get(z) ?? '').toLowerCase().includes(text),
  );
}
