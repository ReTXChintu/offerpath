import ICAL from 'ical.js';

/**
 * Reading a Google Calendar from its iCal address: which addresses are
 * accepted, and the events of one date range, with repeating events expanded.
 *
 * Pure: no network, no logging. Event contents are the user's own data and
 * never go to a log.
 */

/**
 * Google's "Secret address in iCal format" (private) and "Public address in
 * iCal format": https://calendar.google.com/calendar/ical/<calendar id>/<private-…|public>/basic.ics
 */
const GOOGLE_ICS =
  /^https:\/\/calendar\.google\.com\/calendar\/ical\/[A-Za-z0-9%@._+-]+\/(private-[A-Za-z0-9]+|public)\/basic\.ics$/;

export function isGoogleIcsUrl(url: string): boolean {
  return GOOGLE_ICS.test(url.trim());
}

export interface IcsEvent {
  /** Stable for one occurrence: the event's UID plus its start. */
  id: string;
  title: string;
  startsAt: Date;
  endsAt: Date | null;
  allDay: boolean;
  location: string | null;
  notes: string | null;
}

/** At most this many occurrences of one repeating event in a range. */
const MAX_OCCURRENCES = 1000;
/**
 * Steps through a repeating event before giving up, a guard against runaway
 * rules. High enough for a daily event that started decades ago.
 */
const MAX_STEPS = 50_000;

export class IcsParseError extends Error {
  constructor() {
    super('That address did not return a calendar.');
    this.name = 'IcsParseError';
  }
}

/** Parses iCal text; throws IcsParseError when it is not a calendar. */
export function parseCalendar(text: string): ICAL.Component {
  let calendar: ICAL.Component;
  try {
    calendar = new ICAL.Component(ICAL.parse(text) as unknown[]);
  } catch {
    throw new IcsParseError();
  }
  if (calendar.name !== 'vcalendar') throw new IcsParseError();
  // Events name their time zone (TZID); the zones are defined in the file.
  for (const zone of calendar.getAllSubcomponents('vtimezone')) {
    const tzid = zone.getFirstPropertyValue('tzid');
    if (typeof tzid === 'string' && !ICAL.TimezoneService.has(tzid)) {
      ICAL.TimezoneService.register(new ICAL.Timezone(zone));
    }
  }
  return calendar;
}

/** The events of `calendar` that overlap `[from, to)`, soonest first. */
export function eventsBetween(calendar: ICAL.Component, from: Date, to: Date): IcsEvent[] {
  const components = calendar.getAllSubcomponents('vevent');
  // Changed or cancelled single occurrences of a repeating event come as
  // extra VEVENTs with a RECURRENCE-ID; they are attached to their event.
  const masters = new Map<string, ICAL.Event>();
  const exceptions: ICAL.Component[] = [];
  for (const component of components) {
    if (component.hasProperty('recurrence-id')) exceptions.push(component);
    else {
      const event = new ICAL.Event(component);
      masters.set(event.uid, event);
    }
  }
  for (const component of exceptions) {
    const master = masters.get(String(component.getFirstPropertyValue('uid') ?? ''));
    if (master) master.relateException(component);
  }

  const out: IcsEvent[] = [];
  for (const event of masters.values()) {
    if (cancelled(event.component)) continue;
    if (!event.isRecurring()) {
      const item = toItem(event, event.startDate, event.endDate);
      if (item && overlaps(item, from, to)) out.push(item);
      continue;
    }
    const expansion = event.iterator();
    let found = 0;
    for (let step = 0; step < MAX_STEPS && found < MAX_OCCURRENCES; step += 1) {
      const next = expansion.next();
      if (!next) break;
      const details = event.getOccurrenceDetails(next);
      const start = details.startDate.toJSDate();
      if (start.getTime() >= to.getTime()) break;
      if (cancelled(details.item.component)) continue;
      const item = toItem(details.item, details.startDate, details.endDate, event.uid);
      if (item && overlaps(item, from, to)) {
        out.push(item);
        found += 1;
      }
    }
  }
  return out.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

function cancelled(component: ICAL.Component): boolean {
  return String(component.getFirstPropertyValue('status') ?? '').toUpperCase() === 'CANCELLED';
}

function overlaps(item: IcsEvent, from: Date, to: Date): boolean {
  const end = item.endsAt ?? item.startsAt;
  return item.startsAt.getTime() < to.getTime() && end.getTime() >= from.getTime();
}

function toItem(
  event: ICAL.Event,
  start: ICAL.Time,
  end: ICAL.Time | null,
  uid = event.uid,
): IcsEvent | null {
  if (!start) return null;
  const allDay = start.isDate;
  const startsAt = allDay ? dateOnly(start) : start.toJSDate();
  const endsAt = end ? (allDay ? dateOnly(end) : end.toJSDate()) : null;
  return {
    id: `${uid}:${startsAt.toISOString()}`,
    title: event.summary?.trim() || '(No title)',
    startsAt,
    endsAt,
    allDay,
    location: event.location?.trim() || null,
    notes: event.description?.trim() || null,
  };
}

/** An all-day date as midnight UTC, so it reads as the same date everywhere. */
function dateOnly(time: ICAL.Time): Date {
  return new Date(Date.UTC(time.year, time.month - 1, time.day));
}
