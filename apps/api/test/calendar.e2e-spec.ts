import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@offerpath/database';
import request from 'supertest';

import { AppModule } from '../src/app.module.js';
import { ProblemDetailsFilter } from '../src/common/filters/problem-details.filter.js';
import { IcsFetcher } from '../src/modules/calendar/application/ics-fetcher.js';

/**
 * The calendar (docs/calendar.md): a Google Calendar linked by its secret
 * iCal address, the interviews a desktop synced, interview preps and the
 * user's own events, in one list, and the reminders shown when the app opens.
 * Google is never called: the fetcher answers from here.
 */

jest.setTimeout(240_000);

// The iCal address is stored encrypted; the config is read when the app starts below.
process.env.ENCRYPTION_KEY ||= 'e2e-encryption-key-not-a-secret';

const prisma = new PrismaClient();

let app: INestApplication;
let http: ReturnType<typeof request>;
let token: string;
let otherToken: string;

const stamp = Date.now();
const users = {
  owner: {
    email: `cal-${stamp}@offerpath.test`,
    password: 'a-long-enough-password',
    displayName: 'Ada',
  },
  other: {
    email: `cal2-${stamp}@offerpath.test`,
    password: 'a-long-enough-password',
    displayName: 'Bob',
  },
};
const auth = (t = token) => ({ Authorization: `Bearer ${t}` });

const day = 86_400_000;
const inDays = (days: number) => new Date(Date.now() + days * day);
const icsTime = (date: Date) =>
  date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');

const SECRET_URL =
  'https://calendar.google.com/calendar/ical/ada%40gmail.com/private-0123456789abcdef/basic.ics';
const fetched: string[] = [];
const googleEvent = inDays(1);
const ics = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'BEGIN:VEVENT',
  'UID:dentist@google.com',
  `DTSTART:${icsTime(googleEvent)}`,
  `DTEND:${icsTime(new Date(googleEvent.getTime() + 3_600_000))}`,
  'SUMMARY:Dentist',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(IcsFetcher)
    .useValue({
      fetch: async (url: string) => {
        fetched.push(url);
        return ics;
      },
    })
    .compile();
  app = moduleRef.createNestApplication();
  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new ProblemDetailsFilter());
  await app.init();
  http = request(app.getHttpServer());
  token = (await http.post('/api/v1/auth/register').send(users.owner).expect(201)).body.accessToken;
  otherToken = (await http.post('/api/v1/auth/register').send(users.other).expect(201)).body
    .accessToken;

  // What a desktop syncs: an application with an interview two days out.
  const put = (collection: string, id: string, doc: object) =>
    http
      .put(`/api/v1/data/${collection}/${id}`)
      .set(auth())
      .send({ id, ...doc })
      .expect(200);
  await put('jobs', 'j1', { title: 'Senior Full Stack Developer', company: 'Gravity' });
  await put('applications', 'app1', {
    jobId: 'j1',
    status: 'INTERVIEW',
    interviews: [
      {
        id: 'i1',
        scheduledAt: inDays(2).toISOString(),
        mode: 'VIDEO',
        round: 'Technical R1',
        contact: 'Aarushi',
        notes: '',
        recordedAt: new Date().toISOString(),
      },
    ],
  });
});

afterAll(async () => {
  await prisma.user
    .deleteMany({ where: { email: { in: [users.owner.email, users.other.email] } } })
    .catch(() => undefined);
  await prisma.$disconnect();
  await app?.close();
});

describe('linking Google Calendar', () => {
  it('refuses anything but a Google iCal address', async () => {
    const res = await http
      .put('/api/v1/calendar/google')
      .set(auth())
      .send({ icsUrl: 'https://example.com/calendar.ics' })
      .expect(400);
    expect(res.body.detail).toMatch(/Secret address in iCal format/);
    expect(fetched).toEqual([]);
  });

  it('reads the calendar once, saves the address encrypted and never returns it', async () => {
    const linked = await http
      .put('/api/v1/calendar/google')
      .set(auth())
      .send({ icsUrl: SECRET_URL })
      .expect(200);
    expect(linked.body).toMatchObject({ linked: true, lastError: null, available: true });
    expect(fetched).toEqual([SECRET_URL]);
    expect(JSON.stringify(linked.body)).not.toContain('private-');

    const stored = await prisma.calendarLink.findFirstOrThrow({
      where: { user: { email: users.owner.email } },
    });
    expect(stored.icsCipher).not.toContain('private-0123456789abcdef');

    const view = await http.get('/api/v1/calendar/google').set(auth()).expect(200);
    expect(JSON.stringify(view.body)).not.toContain('calendar.google.com');
  });
});

describe('the calendar', () => {
  const range = () => ({ from: inDays(-1).toISOString(), to: inDays(10).toISOString() });

  it('lists Google events, interviews and own events together, soonest first', async () => {
    const created = await http
      .post('/api/v1/calendar/events')
      .set(auth())
      .send({
        title: 'Follow up with Gravity',
        startsAt: inDays(4).toISOString(),
        kind: 'FOLLOW_UP',
        remindMinutesBefore: 60,
      })
      .expect(201);
    expect(created.body).toMatchObject({ source: 'EVENT', kind: 'FOLLOW_UP' });

    const res = await http.get('/api/v1/calendar/events').query(range()).set(auth()).expect(200);
    expect(
      res.body.items.map((i: { source: string; title: string }) => [i.source, i.title]),
    ).toEqual([
      ['GOOGLE', 'Dentist'],
      ['INTERVIEW', 'Technical R1 · Gravity'],
      ['EVENT', 'Follow up with Gravity'],
    ]);
    expect(res.body.items[1]).toMatchObject({ applicationId: 'app1', contact: 'Aarushi' });
    expect(res.body.google).toEqual({ linked: true, error: null });
  });

  it('changes and deletes own events, and only the owner can', async () => {
    const list = await http.get('/api/v1/calendar/events').query(range()).set(auth()).expect(200);
    const own = list.body.items.find((i: { source: string }) => i.source === 'EVENT');
    await http
      .patch(`/api/v1/calendar/events/${own.eventId}`)
      .set(auth(otherToken))
      .send({ title: 'Mine now' })
      .expect(404);
    const changed = await http
      .patch(`/api/v1/calendar/events/${own.eventId}`)
      .set(auth())
      .send({ title: 'Email Gravity' })
      .expect(200);
    expect(changed.body.title).toBe('Email Gravity');
    await http.delete(`/api/v1/calendar/events/${own.eventId}`).set(auth(otherToken)).expect(404);
    await http.delete(`/api/v1/calendar/events/${own.eventId}`).set(auth()).expect(204);

    const others = await http
      .get('/api/v1/calendar/events')
      .query(range())
      .set(auth(otherToken))
      .expect(200);
    expect(others.body).toEqual({ items: [], google: { linked: false, error: null } });
  });

  it('refuses a range longer than 120 days', async () => {
    await http
      .get('/api/v1/calendar/events')
      .query({ from: inDays(0).toISOString(), to: inDays(200).toISOString() })
      .set(auth())
      .expect(400);
  });

  it('reminds about the interview first when the app opens', async () => {
    const res = await http
      .get('/api/v1/calendar/reminders')
      .query({ tzOffset: -330 })
      .set(auth())
      .expect(200);
    expect(res.body.items[0]).toMatchObject({
      source: 'INTERVIEW',
      title: 'Technical R1 · Gravity',
    });
  });

  it('forgets the address when unlinked', async () => {
    const res = await http.delete('/api/v1/calendar/google').set(auth()).expect(200);
    expect(res.body.linked).toBe(false);
    expect(await prisma.calendarLink.count({ where: { user: { email: users.owner.email } } })).toBe(
      0,
    );
  });
});
