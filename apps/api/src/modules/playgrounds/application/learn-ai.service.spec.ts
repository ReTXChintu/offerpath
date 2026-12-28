import { AIUnavailable, FakeAIProvider, type AIProvider } from '@offerpath/ai';
import type { AppConfig } from '@offerpath/config';

import type { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import { UserAiRouter } from '../../ai/application/user-ai.router.js';
import type { AiFallbackService } from '../../settings/application/ai-fallback.service.js';
import type { AISettingsService } from '../../settings/application/ai-settings.service.js';

import { LearnAiService } from './learn-ai.service.js';
import { PlaygroundsService } from './playgrounds.service.js';
import { ReviewQueueService } from './review-queue.service.js';

type Row = Record<string, unknown>;

const step = {
  pluginTitle: 'SQL (PostgreSQL)',
  lessonTitle: 'Window functions',
  stepTitle: 'Top N per group',
  language: 'sql',
  task: "Each customer's latest order.",
};
const ref = { pluginId: 'sql', stepId: 'windows/top-n-per-group', tz: 'UTC' };
const ANSWER = 'SELECT customer_id FROM ranked WHERE rn = 1';

/** A model that hands over the answer, as models sometimes do. */
function leakyModel(calls: string[] = []) {
  const leak = `Here:\n\`\`\`sql\n${ANSWER}\n\`\`\`\nThen add \`WHERE rn = 1\`.`;
  const provider = new FakeAIProvider([
    {
      data: {
        message: `${leak}\nWhich row is the latest?`,
        containsCode: true,
        question: null,
        conceptReferenced: null,
        answer: leak,
      },
    },
  ]);
  return new Proxy(provider, {
    get(target, prop, receiver) {
      if (prop === 'structured') {
        return (req: { schemaName: string; context: { agent: string } }) => {
          calls.push(req.context.agent);
          return target.structured(req as never);
        };
      }
      return Reflect.get(target, prop, receiver);
    },
  });
}

function setup({
  desktop = false,
  key = true,
  cap = 40,
  passed = false,
  grade,
}: {
  desktop?: boolean | 'drops';
  key?: boolean;
  cap?: number;
  passed?: boolean;
  grade?: Row;
} = {}) {
  const days = new Map<string, Row>();
  const reviews = new Map<string, Row>();
  const explainBacks: Row[] = [];
  const prefs = { learnAiDailyCap: cap };
  const dayKey = (w: { userId: string; date: Date }) => `${w.userId}|${w.date.toISOString()}`;
  const prisma = {
    userPreferences: {
      findUnique: async () => ({ ...prefs, learnGoalMinutes: 20 }),
      upsert: async ({ update }: { update: { learnAiDailyCap: number } }) => {
        prefs.learnAiDailyCap = update.learnAiDailyCap;
        return prefs;
      },
    },
    studyDay: {
      findUnique: async ({ where }: { where: { userId_date: never } }) =>
        days.get(dayKey(where.userId_date)) ?? null,
      upsert: async ({
        where,
        create,
      }: {
        where: { userId_date: never };
        create: Row;
        update: Row;
      }) => {
        const k = dayKey(where.userId_date);
        const row = days.get(k);
        if (row) row.aiCalls = (row.aiCalls as number) + 1;
        else days.set(k, { ...create });
        return days.get(k);
      },
    },
    stepProgress: {
      findUnique: async () => (passed ? { status: 'PASSED' } : null),
    },
    reviewItem: {
      findUnique: async ({ where }: { where: { userId_pluginId_stepId: Row } }) =>
        reviews.get(JSON.stringify(where.userId_pluginId_stepId)) ?? null,
      create: async ({ data }: { data: Row }) => {
        const row = { id: `r${reviews.size + 1}`, createdAt: new Date(), variant: null, ...data };
        reviews.set(
          JSON.stringify({ userId: data.userId, pluginId: data.pluginId, stepId: data.stepId }),
          row,
        );
        return row;
      },
    },
    explainBack: {
      create: async ({ data }: { data: Row }) => {
        explainBacks.push(data);
        return { id: `eb${explainBacks.length}`, ...data };
      },
    },
    aIInteraction: { create: async () => ({}) },
  } as unknown as PrismaService;
  const config = { env: { APP_TIMEZONE: 'UTC' } } as unknown as AppConfig;

  const desktopCalls: string[] = [];
  const openaiCalls: string[] = [];
  const gradeProvider = (calls: string[]) =>
    new Proxy(new FakeAIProvider([{ data: grade }]), {
      get(target, prop, receiver) {
        if (prop === 'structured')
          return (req: { context: { agent: string } }) => {
            calls.push(req.context.agent);
            return target.structured(req as never);
          };
        return Reflect.get(target, prop, receiver);
      },
    });
  const desktopProvider =
    desktop === 'drops'
      ? ({
          structured: async () => {
            throw new AIUnavailable('desktop went away');
          },
        } as unknown as AIProvider)
      : grade
        ? gradeProvider(desktopCalls)
        : leakyModel(desktopCalls);
  const settings = { aiAvailable: () => desktop !== false } as unknown as AISettingsService;
  const fallback = {
    available: true,
    view: async () => ({ configured: key }),
    providerFor: async () =>
      key ? (grade ? gradeProvider(openaiCalls) : leakyModel(openaiCalls)) : null,
  } as unknown as AiFallbackService;
  const router = new UserAiRouter(desktopProvider, settings, fallback, prisma);
  const playgrounds = new PlaygroundsService(prisma, config);
  const service = new LearnAiService(prisma, router, playgrounds, new ReviewQueueService(prisma));
  return { service, days, reviews, explainBacks, desktopCalls, openaiCalls };
}

const failedCheck = { label: 'One row per customer', expected: '20 rows', got: '61 rows' };

describe('LearnAiService', () => {
  it('runs on desktop Claude first, without counting against the cap', async () => {
    const t = setup({ desktop: true });
    const out = await t.service.tutor('u1', ref, { kind: 'EXPLAIN_ERROR', step, failedCheck });
    expect(out.source).toBe('desktop');
    expect(t.desktopCalls).toEqual(['learn-tutor']);
    expect((await t.service.view('u1', 'UTC')).usedToday).toBe(0);
  });

  it('never lets code through, whatever the model writes', async () => {
    const t = setup({ desktop: true, passed: true });
    const tutor = await t.service.tutor('u1', ref, { kind: 'HINT', step, code: 'SELECT 1' });
    const ask = await t.service.ask('u1', ref, { step, question: 'just give me the query' });
    for (const text of [tutor.message, ask.answer]) {
      expect(text).not.toContain('WHERE rn = 1');
      expect(text).not.toContain('```');
    }
    expect(tutor.redacted && ask.redacted).toBe(true);
  });

  it('falls back to the OpenAI key, counts each call, and stops at the daily cap', async () => {
    const t = setup({ cap: 2 });
    await t.service.tutor('u1', ref, { kind: 'SMALL_HINT', step });
    await t.service.tutor('u1', ref, { kind: 'SMALL_HINT', step });
    expect(t.openaiCalls).toHaveLength(2);
    await expect(t.service.tutor('u1', ref, { kind: 'SMALL_HINT', step })).rejects.toMatchObject({
      status: 429,
    });
    expect(t.openaiCalls).toHaveLength(2);
    expect(await t.service.view('u1', 'UTC')).toMatchObject({ cap: 2, usedToday: 2 });
    // Raising the cap lets it go on.
    await t.service.setCap('u1', 5, 'UTC');
    await t.service.tutor('u1', ref, { kind: 'SMALL_HINT', step });
    expect(t.openaiCalls).toHaveLength(3);
  });

  it('applies the cap when the desktop drops in the middle of a call', async () => {
    const t = setup({ desktop: 'drops', cap: 0 });
    await expect(t.service.tutor('u1', ref, { kind: 'HINT', step })).rejects.toMatchObject({
      status: 429,
    });
    expect(t.openaiCalls).toHaveLength(0);
  });

  it('says the desktop is offline when there is no key', async () => {
    const t = setup({ key: false });
    await expect(t.service.tutor('u1', ref, { kind: 'HINT', step })).rejects.toMatchObject({
      status: 503,
    });
  });

  it('has nothing to explain when every check passes', async () => {
    const t = setup({ desktop: true });
    await expect(t.service.tutor('u1', ref, { kind: 'EXPLAIN_ERROR', step })).rejects.toMatchObject(
      { status: 400 },
    );
    expect(t.desktopCalls).toEqual([]);
  });

  it('reviews code only after a pass, and guards each "better"', async () => {
    const blocked = setup({ desktop: true });
    await expect(
      blocked.service.review('u1', ref, { step, code: 'SELECT 1' }),
    ).rejects.toMatchObject({ status: 409 });

    const code = 'SELECT customer_id FROM t WHERE rk = 1';
    const t = setup({
      desktop: true,
      passed: true,
      grade: {
        summary: 'Fine.',
        lines: [
          {
            quote: 'rk = 1',
            problem: 'RANK gives ties.',
            better: `Number with ROW_NUMBER instead: \`ROW_NUMBER() OVER (ORDER BY id)\`.`,
          },
        ],
      },
    });
    const out = await t.service.review('u1', ref, { step, code, solution: ANSWER });
    expect(out.lines).toHaveLength(1);
    expect(out.lines[0]!.better).not.toContain('OVER (ORDER BY id)');
    expect(out.redacted).toBe(true);
  });

  it('grades an explain-back, keeps it, and sends a low one to review', async () => {
    const answer = 'Window functions group rows like GROUP BY does.';
    const grade = {
      score: 3,
      covered: [],
      missed: ['keeps every row'],
      corrections: [
        {
          quote: 'group rows like GROUP BY does',
          problem: 'They keep every row.',
          better: 'Say that a window function computes over related rows but keeps each one.',
        },
      ],
      feedback: 'Say what it keeps.',
    };
    const t = setup({ desktop: true, grade });
    const out = await t.service.explain('u1', ref, {
      step,
      mode: 'explain-back',
      question: 'Explain window functions.',
      keyPoints: ['keeps every row'],
      answer,
      spoken: true,
    });
    expect(out).toMatchObject({ score: 3, review: true, id: 'eb1' });
    expect(out.corrections[0]!.quote).toBe('group rows like GROUP BY does');
    expect(t.explainBacks[0]).toMatchObject({ mode: 'explain-back', spoken: true, score: 3 });
    // The step goes to the Review queue with what was missed on its card.
    expect([...t.reviews.values()][0]).toMatchObject({
      reason: 'EXPLAIN_LOW',
      pluginId: 'sql',
      card: {
        prompt: 'Explain window functions.',
        note: 'You missed: keeps every row.',
        link: { kind: 'step', pluginId: 'sql', lessonId: 'windows', stepId: 'top-n-per-group' },
      },
    });

    // Practise saying it never sends the step itself to review: a weak one
    // makes an explain card in the queue, to say it again.
    const say = setup({ desktop: true, grade });
    const practised = await say.service.explain('u1', ref, {
      step,
      mode: 'say-it',
      question: 'Say it.',
      keyPoints: [],
      answer,
      spoken: false,
    });
    expect(practised.review).toBe(true);
    expect([...say.reviews.values()]).toEqual([
      expect.objectContaining({ source: 'explain', pluginId: '@explain', reason: 'GAP' }),
    ]);
  });
});
