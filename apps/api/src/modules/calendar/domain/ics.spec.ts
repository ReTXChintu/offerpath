import { IcsParseError, eventsBetween, isGoogleIcsUrl, parseCalendar } from './ics.js';

/** What Google exports, trimmed to the parts that matter. */
const ICS = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//Google Inc//Google Calendar 70.9054//EN',
  'BEGIN:VTIMEZONE',
  'TZID:Asia/Kolkata',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0530',
  'TZOFFSETTO:+0530',
  'TZNAME:IST',
  'DTSTART:19700101T000000',
  'END:STANDARD',
  'END:VTIMEZONE',
  // A one-off event, 10:30 IST = 05:00 UTC.
  'BEGIN:VEVENT',
  'UID:once@google.com',
  'DTSTART;TZID=Asia/Kolkata:20261224T103000',
  'DTEND;TZID=Asia/Kolkata:20261224T113000',
  'SUMMARY:Dentist',
  'LOCATION:Thaltej',
  'END:VEVENT',
  // Every Monday 09:00 IST, except 2027-01-04; 2027-01-11 moved to 10:00.
  'BEGIN:VEVENT',
  'UID:weekly@google.com',
  'DTSTART;TZID=Asia/Kolkata:20261221T090000',
  'DTEND;TZID=Asia/Kolkata:20261221T093000',
  'RRULE:FREQ=WEEKLY;BYDAY=MO',
  'EXDATE;TZID=Asia/Kolkata:20270104T090000',
  'SUMMARY:Standup',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:weekly@google.com',
  'RECURRENCE-ID;TZID=Asia/Kolkata:20270111T090000',
  'DTSTART;TZID=Asia/Kolkata:20270111T100000',
  'DTEND;TZID=Asia/Kolkata:20270111T103000',
  'SUMMARY:Standup (moved)',
  'END:VEVENT',
  // All day.
  'BEGIN:VEVENT',
  'UID:holiday@google.com',
  'DTSTART;VALUE=DATE:20261225',
  'DTEND;VALUE=DATE:20261226',
  'SUMMARY:Christmas',
  'END:VEVENT',
  // Cancelled.
  'BEGIN:VEVENT',
  'UID:gone@google.com',
  'DTSTART:20261226T050000Z',
  'DTEND:20261226T060000Z',
  'STATUS:CANCELLED',
  'SUMMARY:Called off',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

describe('isGoogleIcsUrl', () => {
  it('takes Google secret and public iCal addresses only', () => {
    expect(
      isGoogleIcsUrl(
        'https://calendar.google.com/calendar/ical/someone%40gmail.com/private-0123abcd/basic.ics',
      ),
    ).toBe(true);
    expect(
      isGoogleIcsUrl(
        'https://calendar.google.com/calendar/ical/someone@gmail.com/public/basic.ics',
      ),
    ).toBe(true);
    expect(isGoogleIcsUrl('http://calendar.google.com/calendar/ical/x/public/basic.ics')).toBe(
      false,
    );
    expect(isGoogleIcsUrl('https://evil.example/calendar/ical/x/public/basic.ics')).toBe(false);
    expect(
      isGoogleIcsUrl('https://calendar.google.com/calendar/embed?src=someone%40gmail.com'),
    ).toBe(false);
    expect(
      isGoogleIcsUrl('https://calendar.google.com/calendar/ical/x/../private-1/basic.ics'),
    ).toBe(false);
  });
});

describe('eventsBetween', () => {
  const calendar = parseCalendar(ICS);
  const between = (from: string, to: string) =>
    eventsBetween(calendar, new Date(from), new Date(to));

  it('reads one-off events in their time zone', () => {
    const [dentist] = between('2026-12-24T00:00:00Z', '2026-12-25T00:00:00Z').filter(
      (e) => e.title === 'Dentist',
    );
    expect(dentist).toMatchObject({
      startsAt: new Date('2026-12-24T05:00:00Z'),
      endsAt: new Date('2026-12-24T06:00:00Z'),
      allDay: false,
      location: 'Thaltej',
    });
  });

  it('expands repeating events, skipping excluded dates and using moved ones', () => {
    const standups = between('2026-12-21T00:00:00Z', '2027-01-13T00:00:00Z').filter((e) =>
      e.title.startsWith('Standup'),
    );
    expect(standups.map((e) => [e.title, e.startsAt.toISOString()])).toEqual([
      ['Standup', '2026-12-21T03:30:00.000Z'],
      ['Standup', '2026-12-28T03:30:00.000Z'],
      // 2027-01-04 is excluded.
      ['Standup (moved)', '2027-01-11T04:30:00.000Z'],
    ]);
    expect(new Set(standups.map((e) => e.id)).size).toBe(3);
  });

  it('keeps all-day events on their date and leaves out cancelled ones', () => {
    const items = between('2026-12-25T00:00:00Z', '2026-12-27T00:00:00Z');
    const christmas = items.find((e) => e.title === 'Christmas');
    expect(christmas).toMatchObject({
      allDay: true,
      startsAt: new Date('2026-12-25T00:00:00Z'),
      endsAt: new Date('2026-12-26T00:00:00Z'),
    });
    expect(items.some((e) => e.title === 'Called off')).toBe(false);
  });

  it('returns events soonest first and nothing outside the range', () => {
    const items = between('2026-12-24T00:00:00Z', '2026-12-29T00:00:00Z');
    const times = items.map((e) => e.startsAt.getTime());
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(between('2030-01-01T00:00:00Z', '2030-01-02T00:00:00Z')).toEqual([
      // Standup still repeats every Monday; 2030-01-01 is a Tuesday.
    ]);
  });

  it('reaches today for a daily event that started years ago', () => {
    const old = parseCalendar(
      [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'BEGIN:VEVENT',
        'UID:daily@google.com',
        'DTSTART:20150101T060000Z',
        'DTEND:20150101T061500Z',
        'RRULE:FREQ=DAILY',
        'SUMMARY:Pills',
        'END:VEVENT',
        'END:VCALENDAR',
      ].join('\r\n'),
    );
    const items = eventsBetween(
      old,
      new Date('2026-12-22T00:00:00Z'),
      new Date('2026-12-24T00:00:00Z'),
    );
    expect(items.map((e) => e.startsAt.toISOString())).toEqual([
      '2026-12-22T06:00:00.000Z',
      '2026-12-23T06:00:00.000Z',
    ]);
  });

  it('rejects text that is not a calendar', () => {
    expect(() => parseCalendar('<html>Sign in</html>')).toThrow(IcsParseError);
    expect(() => parseCalendar('BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Someone\r\nEND:VCARD')).toThrow(
      IcsParseError,
    );
  });
});
