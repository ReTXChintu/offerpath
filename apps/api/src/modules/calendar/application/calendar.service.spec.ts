import type { AppConfig } from '@offerpath/config';

import type { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import type { HuntViewsService } from '../../sync/application/hunt-views.service.js';

import { CalendarService } from './calendar.service.js';
import { IcsFetchError, type IcsFetcher } from './ics-fetcher.js';

const URL_OK =
  'https://calendar.google.com/calendar/ical/someone%40gmail.com/private-abc123/basic.ics';

const ics = (summary: string, start: string) =>
  [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    `UID:${summary}@google.com`,
    `DTSTART:${start}`,
    'SUMMARY:' + summary,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

/** Just enough of Prisma for the calendar, in memory. */
function fakePrisma() {
  const links = new Map<string, Record<string, unknown>>();
  const events: Record<string, unknown>[] = [];
  const preps: {
    id: string;
    userId: string;
    company: string | null;
    role: string | null;
    scheduledAt: Date;
  }[] = [];
  const prisma = {
    calendarLink: {
      findUnique: async ({ where }: { where: { userId: string } }) =>
        links.get(where.userId) ?? null,
      upsert: async ({
        where,
        create,
      }: {
        where: { userId: string };
        create: Record<string, unknown>;
      }) => {
        links.set(where.userId, { ...create });
      },
      update: async ({
        where,
        data,
      }: {
        where: { userId: string };
        data: Record<string, unknown>;
      }) => {
        links.set(where.userId, { ...links.get(where.userId), ...data });
      },
      deleteMany: async ({ where }: { where: { userId: string } }) => {
        links.delete(where.userId);
        return { count: 1 };
      },
    },
    interviewPrep: {
      findMany: async ({
        where,
      }: {
        where: { userId: string; scheduledAt: { gte: Date; lt: Date } };
      }) =>
        preps.filter(
          (p) =>
            p.userId === where.userId &&
            p.scheduledAt >= where.scheduledAt.gte &&
            p.scheduledAt < where.scheduledAt.lt,
        ),
    },
    calendarEvent: {
      findMany: async ({ where }: { where: { userId: string } }) =>
        events.filter((e) => e.userId === where.userId),
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `e${events.length + 1}`, ...data };
        events.push(row);
        return row;
      },
      findFirst: async ({ where }: { where: { id: string; userId: string } }) =>
        events.find((e) => e.id === where.id && e.userId === where.userId) ?? null,
      deleteMany: async ({ where }: { where: { id: string; userId: string } }) => {
        const i = events.findIndex((e) => e.id === where.id && e.userId === where.userId);
        if (i >= 0) events.splice(i, 1);
        return { count: i >= 0 ? 1 : 0 };
      },
    },
  };
  return { prisma: prisma as unknown as PrismaService, links, events, preps };
}

function setup(options: { interviews?: object[]; fetch?: (url: string) => Promise<string> } = {}) {
  const db = fakePrisma();
  const hunt = {
    interviewsBetween: async () => options.interviews ?? [],
  } as unknown as HuntViewsService;
  const fetches: string[] = [];
  const fetcher = {
    fetch: async (url: string) => {
      fetches.push(url);
      return (options.fetch ?? (async () => ics('Dentist', '20261223T050000Z')))(url);
    },
  } as unknown as IcsFetcher;
  const config = { env: { ENCRYPTION_KEY: 'a-test-key-that-is-long-enough' } } as AppConfig;
  return { service: new CalendarService(db.prisma, hunt, fetcher, config), db, fetches };
}

const NOW = new Date('2026-12-22T06:00:00Z');
const interview = {
  interview: {
    id: 'i1',
    scheduledAt: '2026-12-24T05:00:00Z',
    round: 'Technical R1',
    mode: 'VIDEO',
  },
  applicationId: 'app1',
  company: 'Gravity Engineering Services',
  title: 'Senior Full Stack Developer',
};

describe('CalendarService', () => {
  it('links a Google calendar after reading it once, and stores the address encrypted', async () => {
    const { service, db, fetches } = setup();
    const view = await service.linkGoogle('u1', URL_OK);
    expect(view).toMatchObject({ linked: true, lastError: null });
    expect(fetches).toEqual([URL_OK]);
    const stored = JSON.stringify(db.links.get('u1'));
    expect(stored).not.toContain('private-abc123');
    expect(JSON.stringify(view)).not.toContain('calendar.google.com');
  });

  it('refuses addresses that are not Google iCal ones, and calendars that do not read', async () => {
    const { service, db } = setup();
    await expect(service.linkGoogle('u1', 'https://example.com/cal.ics')).rejects.toThrow();
    const broken = setup({ fetch: async () => '<html>Sign in</html>' });
    await expect(broken.service.linkGoogle('u1', URL_OK)).rejects.toThrow();
    const refused = setup({
      fetch: async () => {
        throw new IcsFetchError('Google refused that address.');
      },
    });
    await expect(refused.service.linkGoogle('u1', URL_OK)).rejects.toMatchObject({
      response: { detail: expect.stringMatching(/refused/) },
    });
    expect(db.links.size).toBe(0);
  });

  it('merges Google events, interviews, preps and own events, soonest first', async () => {
    const { service, db } = setup({ interviews: [interview] });
    await service.linkGoogle('u1', URL_OK);
    // A prep for the same interview joins it; a prep for another one stands alone.
    db.preps.push(
      {
        id: 'p1',
        userId: 'u1',
        company: 'Gravity Engineering Services',
        role: null,
        scheduledAt: new Date('2026-12-24T05:00:00Z'),
      },
      {
        id: 'p2',
        userId: 'u1',
        company: 'Acme',
        role: 'Backend',
        scheduledAt: new Date('2026-12-26T09:00:00Z'),
      },
    );
    await service.createEvent('u1', { title: 'Call Mom', startsAt: '2026-12-25T12:00:00Z' });

    const view = await service.events(
      'u1',
      new Date('2026-12-22T00:00:00Z'),
      new Date('2026-12-31T00:00:00Z'),
    );
    expect(view.items.map((i) => [i.source, i.title])).toEqual([
      ['GOOGLE', 'Dentist'],
      ['INTERVIEW', 'Technical R1 · Gravity Engineering Services'],
      ['EVENT', 'Call Mom'],
      ['PREP', 'Interview · Acme'],
    ]);
    const merged = view.items.find((i) => i.source === 'INTERVIEW');
    expect(merged).toMatchObject({ applicationId: 'app1', prepId: 'p1', mode: 'VIDEO' });
    expect(view.google).toEqual({ linked: true, error: null });
  });

  it("shows an interview that is also in Google Calendar once, with Google's details", async () => {
    const invite = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:invite@google.com',
      'DTSTART:20261224T050000Z',
      'DTEND:20261224T053000Z',
      'SUMMARY:Biswajit Panda -Technical R1 Interview MERNSTACK Remote Gravity Company',
      'LOCATION:https://meet.google.com/abc-defg-hij',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:other@google.com',
      'DTSTART:20261224T050000Z',
      'SUMMARY:Engineering services sync',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const { service } = setup({ interviews: [interview], fetch: async () => invite });
    await service.linkGoogle('u1', URL_OK);
    const view = await service.events(
      'u1',
      new Date('2026-12-22T00:00:00Z'),
      new Date('2026-12-31T00:00:00Z'),
    );
    // "Engineering services" is generic: that event is someone else's meeting.
    expect(view.items.map((i) => [i.source, i.title])).toEqual([
      ['INTERVIEW', 'Technical R1 · Gravity Engineering Services'],
      ['GOOGLE', 'Engineering services sync'],
    ]);
    expect(view.items[0]).toMatchObject({
      inGoogle: true,
      endsAt: '2026-12-24T05:30:00.000Z',
      location: 'https://meet.google.com/abc-defg-hij',
    });
  });

  it('reads Google again only after ten minutes', async () => {
    const { service, fetches } = setup();
    await service.linkGoogle('u1', URL_OK);
    const range = [new Date('2026-12-22T00:00:00Z'), new Date('2026-12-24T00:00:00Z')] as const;
    await service.events('u1', ...range);
    await service.events('u1', ...range);
    expect(fetches).toHaveLength(1);
  });

  it('still shows everything else when Google cannot be read, and says why', async () => {
    const { service: linker, db } = setup({ interviews: [interview] });
    await linker.linkGoogle('u1', URL_OK);
    // Another service instance has no cached copy, and Google is down.
    const service = new CalendarService(
      db.prisma,
      { interviewsBetween: async () => [interview] } as unknown as HuntViewsService,
      {
        fetch: async () => {
          throw new IcsFetchError('Google Calendar did not answer. Try again in a minute.');
        },
      } as unknown as IcsFetcher,
      { env: { ENCRYPTION_KEY: 'a-test-key-that-is-long-enough' } } as AppConfig,
    );
    const view = await service.events(
      'u1',
      new Date('2026-12-22T00:00:00Z'),
      new Date('2026-12-31T00:00:00Z'),
    );
    expect(view.items.map((i) => i.source)).toEqual(['INTERVIEW']);
    expect(view.google.error).toMatch(/did not answer/);
    expect(db.links.get('u1')?.lastError).toMatch(/did not answer/);
  });

  it('reminds about interviews in the next three days first, then today', async () => {
    const { service } = setup({
      interviews: [interview],
      fetch: async () => ics('Dentist', '20261222T120000Z'),
    });
    await service.linkGoogle('u1', URL_OK);
    await service.createEvent('u1', {
      title: 'Tomorrow, no reminder',
      startsAt: '2026-12-23T12:00:00Z',
    });
    await service.createEvent('u1', {
      title: 'Tomorrow, remind a day before',
      startsAt: '2026-12-23T05:00:00Z',
      remindMinutesBefore: 24 * 60,
    });
    // India: UTC+5:30, getTimezoneOffset() = -330.
    const view = await service.reminders('u1', -330, NOW);
    expect(view.items.map((i) => i.title)).toEqual([
      'Technical R1 · Gravity Engineering Services',
      'Dentist',
      'Tomorrow, remind a day before',
    ]);
  });

  it('leaves out what is over today, also an interview that is only in Google', async () => {
    // 22 Dec, 23:38 in India; the interview was at 16:30.
    const night = new Date('2026-12-22T18:08:00Z');
    const { service } = setup({
      fetch: async () => ics('Technical R2 Interview', '20261222T110000Z'),
    });
    await service.linkGoogle('u1', URL_OK);
    const add = (title: string, startsAt: string, more = {}) =>
      service.createEvent('u1', { title, startsAt, ...more });
    await add('Over', '2026-12-22T14:00:00Z', { endsAt: '2026-12-22T15:00:00Z' });
    await add('Going on', '2026-12-22T17:30:00Z', { endsAt: '2026-12-22T18:20:00Z' });
    await add('All day today', '2026-12-22T00:00:00Z', { allDay: true });
    const titles = async (now: Date) =>
      (await service.reminders('u1', -330, now)).items.map((i) => i.title);
    expect(await titles(night)).toEqual(['All day today', 'Going on']);
    // The next local day, before UTC midnight: yesterday's all-day item is gone.
    expect(await titles(new Date('2026-12-22T19:30:00Z'))).toEqual([]);
    // In the morning the interview is still ahead.
    expect(await titles(NOW)).toContain('Technical R2 Interview');
  });

  it('keeps each user to their own events', async () => {
    const { service } = setup();
    const mine = await service.createEvent('u1', {
      title: 'Mine',
      startsAt: '2026-12-23T12:00:00Z',
    });
    await expect(service.deleteEvent('u2', mine.eventId!)).rejects.toThrow();
    await service.deleteEvent('u1', mine.eventId!);
  });

  it('refuses a range that is backwards or too long', async () => {
    const { service } = setup();
    await expect(
      service.events('u1', new Date('2026-12-24T00:00:00Z'), new Date('2026-12-22T00:00:00Z')),
    ).rejects.toThrow();
    await expect(
      service.events('u1', new Date('2026-01-01T00:00:00Z'), new Date('2026-12-31T00:00:00Z')),
    ).rejects.toThrow();
  });
});
