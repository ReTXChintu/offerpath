/**
 * Times as the user reads them, in their time zone: an RFC 3339 string with
 * the zone's offset for the model, and a short phrase for people.
 */

function parts(date: Date, timeZone: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'longOffset',
  }).formatToParts(date)) {
    out[p.type] = p.value;
  }
  return out;
}

/** "2026-12-22T16:05:00+05:30" for `date` in `timeZone`. */
export function localIso(date: Date, timeZone: string): string {
  const p = parts(date, timeZone);
  // "GMT+05:30", or "GMT" for UTC itself.
  const offset = (p.timeZoneName ?? 'GMT').replace('GMT', '') || '+00:00';
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${offset}`;
}

/** "Thu 24 Dec, 10:30 am" for `date` in `timeZone`. */
export function sayWhen(date: Date, timeZone: string): string {
  const day = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(date);
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })
    .format(date)
    .replace(/\s?(am|pm)$/i, (m) => ` ${m.trim().toLowerCase()}`);
  return `${day}, ${time}`;
}
