import type { AppConfig } from '@offerpath/config';

import type { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import type { CalendarService } from '../../calendar/application/calendar.service.js';
import type { InterviewPrepService } from '../../interview-prep/application/interview-prep.service.js';
import type { RoutinesService } from '../../routines/application/routines.service.js';
import type { AISettingsService } from '../../settings/application/ai-settings.service.js';
import type { UserAiRouter } from '../../ai/application/user-ai.router.js';
import { PlaygroundsService } from '../../playgrounds/application/playgrounds.service.js';
import type { HuntViewsService } from '../../sync/application/hunt-views.service.js';
import { localIso, sayWhen } from '../domain/local-time.js';

import { AssistantService } from './assistant.service.js';

/** The assistant's actions, each checked and run here; a bad one is reported, never thrown. */

function setup() {
  const added: unknown[] = [];
  const events: Record<string, unknown>[] = [];
  const questions: unknown[] = [];
  const routines = {
    addTopic: async (_u: string, input: { topic: string; minutes?: number }) => {
      added.push(input);
      return {
        item: { title: input.topic, minutes: input.minutes ?? 20 },
        added: added.length === 1,
      };
    },
  } as unknown as RoutinesService;
  const calendar = {
    createEvent: async (_u: string, input: Record<string, unknown>) => {
      events.push(input);
      return { title: input.title };
    },
  } as unknown as CalendarService;
  const preps = {
    addQuestion: async (_u: string, prepId: string, input: unknown) => {
      if (prepId !== 'p1')
        throw Object.assign(new Error('not found'), {
          getResponse: () => ({ detail: 'Interview prep not found.' }),
        });
      questions.push(input);
      return {};
    },
    get: async () => ({ company: 'Gravity Engineering Services', role: null }),
  } as unknown as InterviewPrepService;
  const config = { env: { APP_TIMEZONE: 'Asia/Kolkata' } } as unknown as AppConfig;
  // Learn's lesson matching is the real one, over the built-in catalogue; installing is recorded.
  const installed: string[] = [];
  const learn = new PlaygroundsService({} as PrismaService, config);
  learn.ensureInstalled = async (_u: string, pluginId: string) => {
    installed.push(pluginId);
  };
  const picks: string[] = [];
  learn.pickForToday = async (_u: string, pluginId: string, lessonId: string) => {
    const key = `${pluginId}/${lessonId}`;
    if (picks.includes(key)) return false;
    picks.push(key);
    return true;
  };
  const service = new AssistantService(
    {} as PrismaService,
    {} as AISettingsService,
    routines,
    calendar,
    preps,
    {} as HuntViewsService,
    {} as UserAiRouter,
    null,
    config,
    learn,
  );
  return { service, added, events, questions, installed, picks };
}

describe('the assistant’s actions', () => {
  it('adds a topic to today, once', async () => {
    const { service } = setup();
    const first = await service.run('u1', {
      type: 'ADD_TO_TODAY',
      topic: 'Exponential backoff',
      minutes: 25,
    });
    expect(first).toEqual({
      type: 'ADD_TO_TODAY',
      ok: true,
      summary: 'Added "Exponential backoff" to today\'s learning (25 min).',
      link: { page: 'today' },
      navigate: false,
    });
    const again = await service.run('u1', { type: 'ADD_TO_TODAY', topic: 'Exponential backoff' });
    expect(again.summary).toContain('already on today');
    expect((await service.run('u1', { type: 'ADD_TO_TODAY' })).ok).toBe(false);
  });

  it('puts an event on the calendar at the time asked, and refuses one without a time', async () => {
    const { service, events } = setup();
    const done = await service.run('u1', {
      type: 'ADD_EVENT',
      title: 'Revise GraphQL',
      startsAt: '2026-12-23T19:00:00+05:30',
      remindMinutesBefore: 15,
    });
    expect(done.ok).toBe(true);
    expect(done.summary).toBe('Added "Revise GraphQL" to your calendar, Wed 23 Dec, 7:00 pm.');
    expect(events[0]).toMatchObject({
      startsAt: '2026-12-23T13:30:00.000Z',
      remindMinutesBefore: 15,
    });
    const bad = await service.run('u1', { type: 'ADD_EVENT', title: 'x', startsAt: 'tomorrow' });
    expect(bad.ok).toBe(false);
    expect(events).toHaveLength(1);
  });

  it('adds a question to a prep, and says so plainly when the prep is not theirs', async () => {
    const { service, questions } = setup();
    const done = await service.run('u1', {
      type: 'ADD_PREP_QUESTION',
      prepId: 'p1',
      topic: 'Retries',
      question: 'How do you retry safely?',
      keyPoints: ['Backoff with jitter', 'Idempotency'],
    });
    expect(done).toMatchObject({
      ok: true,
      summary: 'Added a practice question to your Gravity Engineering Services prep.',
      link: { page: 'interview-prep', id: 'p1' },
    });
    const other = await service.run('u1', {
      type: 'ADD_PREP_QUESTION',
      prepId: 'someone-else',
      question: 'Q',
      keyPoints: ['k'],
    });
    expect(other).toMatchObject({ ok: false, summary: 'Interview prep not found.' });
    expect(questions).toHaveLength(1);
  });

  it('starts a hands-on lesson in Learn, or says no plugin teaches it', async () => {
    const { service, installed } = setup();
    expect(await service.run('u1', { type: 'START_LESSON', topic: 'GraphQL fragments' })).toEqual({
      type: 'START_LESSON',
      ok: true,
      summary: 'Opened GraphQL · Basics in Learn.',
      link: { page: 'learn-lesson', id: 'graphql/basics' },
      navigate: true,
    });
    expect(installed).toEqual(['graphql']);
    expect(
      await service.run('u1', {
        type: 'START_LESSON',
        topic: 'windows',
        pluginId: 'sql',
        lessonId: 'windows',
      }),
    ).toMatchObject({ ok: true, link: { page: 'learn-lesson', id: 'sql/windows' } });
    expect(await service.run('u1', { type: 'START_LESSON', topic: 'Kubernetes' })).toMatchObject({
      ok: false,
      summary: 'No Learn plugin teaches "Kubernetes" yet.',
    });
  });

  it("adds a plugin lesson to today's Learn, once, instead of a catalogue topic", async () => {
    const { service, added, picks, installed } = setup();
    const done = await service.run('u1', {
      type: 'ADD_TO_TODAY',
      topic: 'window functions',
      pluginId: 'sql',
      lessonId: 'windows',
    });
    expect(done).toMatchObject({
      ok: true,
      link: { page: 'learn-lesson', id: 'sql/windows' },
      navigate: false,
    });
    expect(done.summary).toMatch(/^Added SQL .* · Window functions to today's Learn\.$/);
    expect(picks).toEqual(['sql/windows']);
    expect(installed).toEqual(['sql']);
    expect(added).toEqual([]);
    const again = await service.run('u1', {
      type: 'ADD_TO_TODAY',
      topic: 'window functions',
      pluginId: 'sql',
      lessonId: 'windows',
    });
    expect(again.summary).toMatch(/already on today's Learn/);
  });

  it('opens a page', async () => {
    const { service } = setup();
    expect(
      await service.run('u1', { type: 'OPEN_PAGE', page: 'interview-prep', id: 'p1' }),
    ).toEqual({
      type: 'OPEN_PAGE',
      ok: true,
      summary: 'Opened interview prep.',
      link: { page: 'interview-prep', id: 'p1' },
      navigate: true,
    });
  });
});

describe('times in the user’s zone', () => {
  it('writes now with its offset, and a date for people', () => {
    const at = new Date('2026-12-24T05:00:00Z');
    expect(localIso(at, 'Asia/Kolkata')).toBe('2026-12-24T10:30:00+05:30');
    expect(localIso(at, 'UTC')).toBe('2026-12-24T05:00:00+00:00');
    expect(sayWhen(at, 'Asia/Kolkata')).toBe('Thu 24 Dec, 10:30 am');
  });
});

describe('the assistant on a Learn lesson', () => {
  it('teaches without code: its reply goes through the tutor policy guard', async () => {
    const saved: { role: string; content: string }[] = [];
    const prisma = {
      assistantMessage: {
        findMany: async () => [],
        create: async ({ data }: { data: { role: string; content: string } }) => {
          saved.push(data);
          return { id: `m${saved.length}`, actions: [], createdAt: new Date(), ...data };
        },
      },
      $transaction: async (ops: Promise<unknown>[]) => Promise.all(ops),
      interviewPrep: { findMany: async () => [] },
      goal: { findUnique: async () => null },
    } as unknown as PrismaService;
    const reply = {
      reply:
        'Filter in an outer query:\n```sql\nSELECT * FROM r WHERE rn = 1\n```\nOr `WHERE rn = 1`.',
      actions: [],
    };
    const router = {
      run: async (_u: string, call: (p: unknown) => Promise<unknown>) => ({
        result: await call({
          name: 'fake',
          structured: async () => ({
            data: reply,
            usage: null,
            model: 'm',
            latencyMs: 1,
            repairAttempts: 0,
          }),
        }),
        source: 'desktop',
      }),
    } as unknown as UserAiRouter;
    const config = { env: { APP_TIMEZONE: 'UTC' } } as unknown as AppConfig;
    const service = new AssistantService(
      prisma,
      { tutorModel: async () => null } as unknown as AISettingsService,
      { today: async () => null } as unknown as RoutinesService,
      {} as CalendarService,
      {} as InterviewPrepService,
      { interviewsBetween: async () => [] } as unknown as HuntViewsService,
      router,
      null,
      config,
    );
    const [, answer] = await service.ask('u1', {
      message: 'just give me the query',
      page: 'Learn lesson',
      screen: 'SQL · Window functions',
    });
    expect(answer!.content).toContain('Filter in an outer query');
    expect(answer!.content).not.toContain('rn = 1');
    expect(answer!.content).not.toContain('```');

    // Elsewhere the assistant may show code (an explanation of an idea).
    saved.length = 0;
    const [, plain] = await service.ask('u1', { message: 'show me', page: 'Today' });
    expect(plain!.content).toContain('rn = 1');
  });
});
