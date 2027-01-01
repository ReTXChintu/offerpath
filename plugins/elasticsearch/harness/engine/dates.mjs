// Dates: the formats the lessons meet, date math (`now-7d/d`), calendar
// rounding and time zones. Everything is milliseconds since 1970 in UTC.
import { illegal, notModelled } from './errors.mjs';

const pad = (n, w = 2) => String(n).padStart(w, '0');
const ISO = /^(\d{4})(?:-(\d{2})(?:-(\d{2})(?:T(?:(\d{2})(?::(\d{2})(?::(\d{2})(?:[.,](\d{1,9}))?)?)?)?(Z|[+-]\d{2}(?::?\d{2})?)?)?)?)?$/;

const zoneFormats = new Map();
/** The offset of a time zone at a moment, in ms. */
export function offsetOf(zone, ms) {
  if (!zone || zone === 'Z' || zone === 'UTC') return 0;
  const fixed = /^([+-])(\d{2}):?(\d{2})?$/.exec(zone);
  if (fixed) return (fixed[1] === '-' ? -1 : 1) * (Number(fixed[2]) * 60 + Number(fixed[3] ?? 0)) * 60_000;
  let f = zoneFormats.get(zone);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
    } catch {
      throw illegal(`Unknown time-zone ID: ${zone}`);
    }
    zoneFormats.set(zone, f);
  }
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}
/** A wall-clock time in a zone (given as if it were UTC) as a real moment. */
function fromLocal(local, zone) {
  let utc = local - offsetOf(zone, local);
  utc = local - offsetOf(zone, utc);
  return utc;
}

/**
 * Fills in what is missing. A missing month or day is always the first one; for `upper`
 * (`lte`, `gt`) the time becomes the end of that day: "2026-06" is 1 June, 23:59:59.999.
 */
function build([y, mo, d, h, mi, s, ms], upper, zone) {
  const local = upper
    ? Date.UTC(y, (mo ?? 1) - 1, d ?? 1, h ?? 23, mi ?? 59, s ?? 59, ms ?? 999)
    : Date.UTC(y, (mo ?? 1) - 1, d ?? 1, h ?? 0, mi ?? 0, s ?? 0, ms ?? 0);
  const check = new Date(Date.UTC(y, (mo ?? 1) - 1, d ?? 1));
  if ((mo !== undefined && (mo < 1 || mo > 12)) || (d !== undefined && (check.getUTCDate() !== d || check.getUTCMonth() !== (mo ?? 1) - 1)) || (h ?? 0) > 24 || (mi ?? 0) > 59 || (s ?? 0) > 59) return undefined;
  return fromLocal(local, zone);
}
function iso(text, upper, zone) {
  const m = ISO.exec(text);
  if (!m) return undefined;
  const n = m.slice(1, 7).map((x) => (x === undefined ? undefined : Number(x)));
  return build([...n, m[7] === undefined ? undefined : Number(`${m[7]}000`.slice(0, 3))], upper, m[8] ?? zone);
}
const LETTERS = { y: 0, u: 0, M: 1, d: 2, H: 3, m: 4, s: 5, S: 6 };
function pattern(p) {
  if (/[^yuMdHmsS\-/.:\sT'_]/.test(p)) throw notModelled(`the date format [${p}]`, 'It has the ISO formats, epoch_millis, epoch_second and patterns of yyyy, MM, dd, HH, mm, ss and SSS.');
  const order = [];
  const re = new RegExp(`^${p.replace(/'([^']*)'|([yuMdHmsS])\2*|[^a-zA-Z']/g, (m, quoted, letter) => {
    if (quoted !== undefined) return quoted;
    if (!letter) return m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    order.push(LETTERS[letter]);
    return `(\\d{${letter === 'y' || letter === 'u' ? 4 : m.length}})`;
  })}$`);
  return (text, upper, zone) => {
    const m = re.exec(text);
    if (!m) return undefined;
    const parts = Array(7).fill(undefined);
    order.forEach((at, i) => (parts[at] = Number(m[i + 1])));
    return build(parts, upper, zone);
  };
}
const NAMED = {
  strict_date_optional_time: iso,
  date_optional_time: iso,
  strict_date_time: (t, u, z) => (/T.*[.].*(Z|[+-]\d)/.test(t) ? iso(t, u, z) : undefined),
  date_time: iso,
  strict_date: (t, u, z) => (/^\d{4}-\d{2}-\d{2}$/.test(t) ? iso(t, u, z) : undefined),
  date: (t, u, z) => (/^\d{4}-\d{2}-\d{2}$/.test(t) ? iso(t, u, z) : undefined),
  epoch_millis: (t) => (/^-?\d+$/.test(t) ? Number(t) : undefined),
  epoch_second: (t) => (/^-?\d+$/.test(t) ? Number(t) * 1000 : undefined),
};
export const DEFAULT_FORMAT = 'strict_date_optional_time||epoch_millis';
const parsers = new Map();
export function parserFor(format = DEFAULT_FORMAT) {
  if (!parsers.has(format)) parsers.set(format, format.split('||').map((f) => NAMED[f] ?? pattern(f)));
  return parsers.get(format);
}
/** Milliseconds, or undefined when the text doesn't fit the format. */
export function parseDate(value, format = DEFAULT_FORMAT, { upper = false, zone } = {}) {
  const text = String(value);
  for (const p of parserFor(format)) {
    const ms = p(text, upper, zone);
    if (ms !== undefined && !Number.isNaN(ms)) return ms;
  }
  return undefined;
}

const iso8601 = (ms) => new Date(ms).toISOString();
export function formatDate(ms, format, zone) {
  const first = (format ?? 'strict_date_optional_time').split('||')[0];
  if (first === 'epoch_millis') return String(ms);
  if (first === 'epoch_second') return String(Math.floor(ms / 1000));
  const offset = offsetOf(zone, ms);
  const local = iso8601(ms + offset);
  if (NAMED[first]) {
    if (first === 'date' || first === 'strict_date') return local.slice(0, 10);
    if (!offset) return local;
    const o = Math.abs(offset) / 60_000;
    return `${local.slice(0, -1)}${offset < 0 ? '-' : '+'}${pad(Math.floor(o / 60))}:${pad(o % 60)}`;
  }
  const d = new Date(ms + offset);
  const parts = { y: d.getUTCFullYear(), u: d.getUTCFullYear(), M: d.getUTCMonth() + 1, d: d.getUTCDate(), H: d.getUTCHours(), m: d.getUTCMinutes(), s: d.getUTCSeconds(), S: d.getUTCMilliseconds() };
  pattern(first);
  return first.replace(/'([^']*)'|([yuMdHmsS])\2*/g, (m, quoted, letter) => quoted ?? pad(parts[letter], m.length));
}

const UNITS = { y: 'year', M: 'month', w: 'week', d: 'day', h: 'hour', H: 'hour', m: 'minute', s: 'second' };
const FIXED = { week: 604_800_000, day: 86_400_000, hour: 3_600_000, minute: 60_000, second: 1000 };

/** The start of the calendar unit a moment is in. */
export function floorTo(ms, unit, zone) {
  if (unit === 'hour' || unit === 'minute' || unit === 'second') {
    const o = offsetOf(zone, ms);
    return Math.floor((ms + o) / FIXED[unit]) * FIXED[unit] - o;
  }
  const d = new Date(ms + offsetOf(zone, ms));
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const day = d.getUTCDate();
  const local = {
    year: () => Date.UTC(y, 0, 1),
    quarter: () => Date.UTC(y, m - (m % 3), 1),
    month: () => Date.UTC(y, m, 1),
    week: () => Date.UTC(y, m, day - ((d.getUTCDay() + 6) % 7)),
    day: () => Date.UTC(y, m, day),
  }[unit]();
  return fromLocal(local, zone);
}
/** `n` units later on the calendar. */
export function addUnits(ms, unit, n, zone) {
  if (unit === 'hour' || unit === 'minute' || unit === 'second') return ms + n * FIXED[unit];
  const d = new Date(ms + offsetOf(zone, ms));
  if (unit === 'week' || unit === 'day') d.setUTCDate(d.getUTCDate() + n * (unit === 'week' ? 7 : 1));
  else {
    const months = n * { month: 1, quarter: 3, year: 12 }[unit];
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + months);
    d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  }
  return fromLocal(d.getTime(), zone);
}

/** `now-7d/d`, `2026-01-01||+1M/d` or a plain date. `upper`: round up to the last millisecond (`lte`, `gt`). */
export function dateMath(value, { format, zone, upper = false, now = Date.now() } = {}) {
  const text = String(value);
  let ms;
  let math;
  if (text.startsWith('now')) {
    ms = now;
    math = text.slice(3);
  } else {
    const at = text.indexOf('||');
    if (at < 0) return parseDate(text, format, { upper, zone });
    ms = parseDate(text.slice(0, at), format, { zone });
    math = text.slice(at + 2);
  }
  if (ms === undefined) return undefined;
  for (let rest = math; rest; ) {
    const m = /^(?:([+-])(\d*)|(\/))([yMwdhHms])/.exec(rest);
    if (!m) throw illegal(`failed to parse date math [${text}]`);
    const unit = UNITS[m[4]];
    if (m[3]) {
      ms = floorTo(ms, unit, zone);
      if (upper) ms = addUnits(ms, unit, 1, zone) - 1;
    } else ms = addUnits(ms, unit, (m[1] === '-' ? -1 : 1) * Number(m[2] || 1), zone);
    rest = rest.slice(m[0].length);
  }
  return ms;
}

/** `30s`, `500ms`, `1.5h` as milliseconds. */
export function duration(value, name = 'time') {
  if (value === -1 || value === '-1') return -1;
  const m = /^(\d+(?:\.\d+)?)(nanos|micros|ms|s|m|h|d)$/.exec(String(value).trim());
  if (!m) throw illegal(`failed to parse setting [${name}] with value [${value}] as a time value: unit is missing or unrecognized`);
  return Number(m[1]) * { nanos: 1e-6, micros: 1e-3, ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[m[2]];
}
