import type { AppConfig } from '@offerpath/config';

import type { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import type { CalendarService } from '../../calendar/application/calendar.service.js';
import type { InterviewPrepService } from '../../interview-prep/application/interview-prep.service.js';
import type { RoutinesService } from '../../routines/application/routines.service.js';
import type { AISettingsService } from '../../settings/application/ai-settings.service.js';
import type { PrepAiRouter } from '../../interview-prep/application/prep-ai.router.js';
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
  const service = new AssistantService(
    {} as PrismaService,
    {} as AISettingsService,
    routines,
    calendar,
    preps,
    {} as HuntViewsService,
    {} as PrepAiRouter,
    null,
    config,
    learn,
  );
  return { service, added, events, questions, installed };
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
