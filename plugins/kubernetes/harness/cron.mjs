// Cron schedules as the CronJob controller reads them (robfig/cron, five
// fields and the @ words), and the next time one fires in a time zone.
const FIELDS = [
  ['minute', 0, 59],
  ['hour', 0, 23],
  ['day of month', 1, 31],
  ['month', 1, 12, 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'],
  ['day of week', 0, 6, 'SUN MON TUE WED THU FRI SAT'],
];
const WORDS = { '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *', '@monthly': '0 0 1 * *', '@weekly': '0 0 * * 0', '@daily': '0 0 * * *', '@midnight': '0 0 * * *', '@hourly': '0 * * * *' };

function field(text, [, min, max, names]) {
  const words = names?.split(' ');
  const num = (s) => {
    const i = words?.indexOf(s.toUpperCase()) ?? -1;
    if (i >= 0) return i + min;
    return /^\d+$/.test(s) ? Number(s) : null;
  };
  const values = new Set();
  for (const part of text.split(',')) {
    const [range, stepText, extra] = part.split('/');
    if (extra !== undefined) return { error: `too many slashes: ${part}` };
    const step = stepText === undefined ? 1 : num(stepText);
    if (step === null) return { error: `failed to parse int from ${stepText}` };
    if (!step) return { error: `step of range should be a positive number: ${part}` };
    let from = min;
    let to = max;
    if (range !== '*' && range !== '?') {
      const [a, b] = range.split('-');
      from = num(a);
      to = b === undefined ? (stepText === undefined ? from : max) : num(b);
      if (from === null || to === null) return { error: `failed to parse int from ${from === null ? a : b}` };
      if (from < min) return { error: `beginning of range (${from}) below minimum (${min}): ${part}` };
      if (to > max) return { error: `end of range (${to}) above maximum (${max}): ${part}` };
      if (from > to) return { error: `beginning of range (${from}) beyond end of range (${to}): ${part}` };
    }
    for (let v = from; v <= to; v += step) values.add(v);
  }
  return { values, any: /^[*?]/.test(text) };
}

/** `{ minute, hour, dom, month, dow }` as sets, or `{ error }`. */
export function parseSchedule(text) {
  const spec = WORDS[String(text).trim()] ?? String(text).trim();
  if (!spec) return { error: 'empty spec string' };
  if (spec.startsWith('@')) return { error: `unrecognized descriptor: ${spec}` };
  const parts = spec.split(/\s+/);
  if (parts.length !== 5) return { error: `expected exactly 5 fields, found ${parts.length}: [${parts.join(' ')}]` };
  const out = {};
  for (const [i, key] of ['minute', 'hour', 'dom', 'month', 'dow'].entries()) {
    const f = field(parts[i], FIELDS[i]);
    if (f.error) return { error: f.error };
    out[key] = f;
  }
  return out;
}

const formatters = new Map();
function partsIn(zone, ms) {
  if (!formatters.has(zone))
    formatters.set(zone, new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', weekday: 'short' }));
  const p = Object.fromEntries(formatters.get(zone).formatToParts(ms).map((x) => [x.type, x.value]));
  return { minute: Number(p.minute), hour: Number(p.hour), day: Number(p.day), month: Number(p.month), dow: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday) };
}

/** The first time after `ms` that the schedule fires, or null within two years. */
export function nextRun(schedule, ms, zone = 'UTC') {
  const s = typeof schedule === 'string' ? parseSchedule(schedule) : schedule;
  if (s.error) return null;
  let t = Math.floor(ms / 60_000) * 60_000 + 60_000;
  const end = ms + 2 * 366 * 86_400_000;
  while (t < end) {
    const p = partsIn(zone, t);
    // When both days are given, either one is enough (cron's own rule).
    const dom = s.dom.values.has(p.day);
    const dow = s.dow.values.has(p.dow);
    const day = s.dom.any || s.dow.any ? dom && dow : dom || dow;
    if (!s.month.values.has(p.month) || !day) {
      t += (60 - p.minute) * 60_000 + (p.hour < 22 ? (22 - p.hour) * 3_600_000 : 0); // most of the day at once
      continue;
    }
    if (!s.hour.values.has(p.hour)) t += (60 - p.minute) * 60_000;
    else if (!s.minute.values.has(p.minute)) t += 60_000;
    else return t;
  }
  return null;
}
