import { TodayService } from './today.service.js';

const question = { id: 'q1', question: 'Notice period?' };

function listed(status: string, pendingQuestions: unknown[] = []) {
  return {
    application: { id: status, status, pendingQuestions },
    job: { company: 'Acme', title: 'Developer' },
  };
}

describe('TodayService.huntTodos', () => {
  const todosFor = (items: unknown[]) =>
    TodayService.prototype.huntTodos.call(
      { hunt: { applications: async () => items } } as unknown as TodayService,
      'user',
    );

  it('lists only what still waits for the user, questions first', async () => {
    const todos = await todosFor([
      listed('MANUAL_ACTION_REQUIRED'),
      listed('READY_FOR_REVIEW'),
      listed('WAITING_FOR_USER', [question]),
    ]);
    expect(todos.map((t) => [t.action, t.questions])).toEqual([
      ['ANSWER', 1],
      ['APPROVE', 0],
      ['ACT', 0],
    ]);
  });

  it.each(['APPLIED', 'REJECTED', 'INTERVIEW', 'OFFER', 'WITHDRAWN', 'APPLYING', 'APPROVED'])(
    'ignores questions left on an application that is %s',
    async (status) => {
      expect(await todosFor([listed(status, [question])])).toEqual([]);
    },
  );
});

describe('TodayService day plan ("Start my day")', () => {
  const day = new Date('2026-12-24T00:00:00.000Z');
  function service(stored: { startedAt: Date | null; progress: unknown }) {
    const writes: unknown[] = [];
    const prisma = {
      dailyPlan: {
        upsert: async (args: {
          create: Record<string, unknown>;
          update: Record<string, unknown>;
        }) => {
          writes.push(args.update);
          return { ...stored, ...args.update };
        },
        findUnique: async () => ({ startedAt: stored.startedAt }),
      },
      interviewPrep: {
        findFirst: async () => ({
          id: 'p1',
          company: 'Gravity',
          role: 'Developer',
          scheduledAt: new Date('2026-12-24T10:30:00Z'),
          questions: [
            { id: 'q1', topic: 'Caching', question: 'Cache?', score: 5, answeredAt: day },
          ],
        }),
      },
    };
    const svc = Object.assign(Object.create(TodayService.prototype) as object, {
      prisma,
      config: { env: { APP_TIMEZONE: 'Asia/Kolkata' } },
      hub: { isDesktopOnline: () => false },
      hunt: { applications: async () => [listed('READY_FOR_REVIEW')] },
      employers: { list: async () => [] },
      playgrounds: {
        today: async () => ({
          review: [{ pluginId: 'sql', lessonId: 'l', stepId: 's', title: 'SQL · Joins' }],
          routine: {
            items: [
              {
                kind: 'next',
                key: 'sql/x',
                title: 'SQL · Indexes, step 1 of 2',
                minutes: 6,
                target: { pluginId: 'sql', lessonId: 'i', stepId: 'x' },
              },
            ],
          },
        }),
      },
      learningToday: () => day,
    }) as unknown as TodayService;
    return { svc, writes };
  }

  it('plans the day from the hunt, review, the next interview and Learn', async () => {
    const { svc } = service({ startedAt: null, progress: {} });
    const view = await svc.dayPlan('user', 'Asia/Kolkata', new Date('2026-12-24T04:00:00Z'));
    expect(view.plan.heading).toBe('Interview today at 16:00');
    expect(view.plan.steps.map((s) => s.id)).toEqual(['needs-you', 'review', 'interview', 'learn']);
    expect(view.progress).toEqual({ done: [], skipped: [], current: null, finished: false });
    expect(view.startedAt).toBeNull();
  });

  it('starts the day only when the user plays a step', async () => {
    const { svc, writes } = service({ startedAt: null, progress: {} });
    await svc.saveDayProgress('user', { done: [], skipped: [], current: null, finished: false });
    expect((writes[0] as { startedAt: Date | null }).startedAt).toBeNull();
    await svc.saveDayProgress('user', {
      done: [],
      skipped: [],
      current: 'needs-you',
      finished: false,
    });
    expect((writes[2] as { startedAt: Date | null }).startedAt).toBeInstanceOf(Date);
  });
});
