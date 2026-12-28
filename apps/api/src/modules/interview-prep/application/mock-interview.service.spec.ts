import type { AppConfig } from '@offerpath/config';

import type { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import type { HubService } from '../../hub/application/hub.service.js';
import type { AiFallbackService } from '../../settings/application/ai-fallback.service.js';
import type { PushService } from '../../sync/application/push.service.js';
import type { AnswerDelivery } from '../domain/delivery.js';

import { MockInterviewService, READER_INSTRUCTIONS } from './mock-interview.service.js';
import type { UserAiRouter } from '../../ai/application/user-ai.router.js';

type Row = Record<string, unknown> & { id: string };

/** Just enough of Prisma, in memory, for mock interviews. */
function fakePrisma() {
  let n = 0;
  const id = (p: string) => `${p}${++n}`;
  const interviews: Row[] = [];
  const turns: Row[] = [];
  const preps: Row[] = [
    {
      id: 'p1',
      userId: 'u1',
      role: 'Frontend Developer',
      company: 'Acme',
      jobDescription: 'React and TypeScript.',
      technologies: ['React'],
      resumeText: 'Built a React dashboard.',
      includeDsa: false,
    },
  ];
  const matches = (row: Row, where: Record<string, unknown> = {}) =>
    Object.entries(where).every(([k, v]) => row[k] === v);
  const withTurns = (i: Row) => ({
    ...i,
    turns: turns
      .filter((t) => t.interviewId === i.id)
      .sort((a, b) => (a.order as number) - (b.order as number)),
    prep: preps.find((p) => p.id === i.prepId)!,
  });
  const addTurn = (data: Record<string, unknown>) => {
    const row = {
      id: id('t'),
      code: null,
      codeLanguage: null,
      problem: null,
      language: null,
      assessment: null,
      delivery: null,
      createdAt: new Date(),
      ...data,
    } as Row;
    turns.push(row);
    return row;
  };
  const prisma = {
    interviewPrep: {
      findFirst: async ({ where }: { where: Record<string, unknown> }) =>
        preps.find((p) => matches(p, where)) ?? null,
      findUniqueOrThrow: async ({ where }: { where: { id: string } }) =>
        preps.find((p) => p.id === where.id)!,
    },
    mockInterview: {
      create: async ({ data }: { data: Record<string, unknown> & { turns?: { create: Row } } }) => {
        const { turns: nested, ...rest } = data;
        const row = {
          id: id('m'),
          status: 'IN_PROGRESS',
          stage: 'INTRO',
          mode: 'TEXT',
          options: null,
          delivery: null,
          aiSource: null,
          report: null,
          overallScore: null,
          error: null,
          startedAt: new Date(),
          endedAt: null,
          ...rest,
        } as Row;
        interviews.push(row);
        if (nested) addTurn({ interviewId: row.id, ...nested.create });
        return row;
      },
      findFirst: async ({ where }: { where: Record<string, unknown> }) => {
        const i = interviews.find((x) => matches(x, where));
        return i ? withTurns(i) : null;
      },
      findMany: async ({ where }: { where: Record<string, unknown> }) =>
        interviews
          .filter((x) => matches(x, where))
          .map((i) => ({
            ...withTurns(i),
            _count: {
              turns: turns.filter((t) => t.interviewId === i.id && t.speaker === 'CANDIDATE')
                .length,
            },
          })),
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const i = interviews.find((x) => x.id === where.id)!;
        Object.assign(i, data);
        return i;
      },
    },
    mockInterviewTurn: {
      create: async ({ data }: { data: Record<string, unknown> }) => addTurn(data),
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const t = turns.find((x) => x.id === where.id)!;
        Object.assign(t, data);
        return t;
      },
    },
    $transaction: async (ops: Promise<unknown>[]) => Promise.all(ops),
  };
  return { prisma: prisma as unknown as PrismaService, interviews, turns };
}

const turnOutput = {
  language: { ok: true, corrections: [] },
  assessment: { verdict: 'CORRECT', note: 'Clear and right.' },
  next: { kind: 'FOLLOW_UP', stage: 'INTRO', message: 'Tell me more about that.', problem: null },
};

const reportOutput = {
  overallScore: 7,
  verdict: 'HIRE',
  summary: 'Solid.',
  dimensions: [{ name: 'COMMUNICATION', score: 7, comment: 'Clear.' }],
  questions: [],
  language: { score: 7, patterns: [], note: 'Fine.' },
  strengths: [],
  improvements: [],
  nextSteps: [],
  communication: {
    clarity: 'Clear.',
    structure: 'Good STAR.',
    confidence: 'Steady.',
    enthusiasm: 'Warm.',
    note: 'Keep it up.',
  },
};

const delivery: AnswerDelivery = {
  atMs: 1_000,
  durationMs: 31_000,
  speechMs: 30_000,
  pauseBeforeMs: 900,
  longestPauseMs: 800,
  words: 70,
  wpm: 140,
  fillers: { um: 1 },
  fillerCount: 1,
  camera: {
    samples: 120,
    faceVisiblePct: 100,
    eyeContactPct: 75,
    uprightPct: 90,
    smilePct: 20,
    fidgetMoments: 0,
    faceTouches: 0,
    longestFlatMs: 10_000,
    framing: 'GOOD',
    light: 'GOOD',
    timeline: [],
  },
};

function setup({ key = true }: { key?: boolean } = {}) {
  const db = fakePrisma();
  const prompts: { schemaName: string; user: string }[] = [];
  const router = {
    run: async (_u: string, call: (p: unknown) => Promise<unknown>) => {
      const provider = {
        structured: async (req: {
          schemaName: string;
          prompt: { messages: { content: string }[] };
        }) => {
          prompts.push({ schemaName: req.schemaName, user: req.prompt.messages[1]!.content });
          return { data: req.schemaName === 'MockInterviewReport' ? reportOutput : turnOutput };
        },
      };
      return { result: await call(provider), source: 'desktop' };
    },
  } as unknown as UserAiRouter;
  const hub = {
    pushToMobiles: () => undefined,
    onDesktopPresence: () => () => undefined,
  } as unknown as HubService;
  const push = { sendToUser: async () => undefined } as unknown as PushService;
  const secrets: Record<string, unknown>[] = [];
  const fallback = {
    providerFor: async () =>
      key
        ? {
            createRealtimeSecret: async (req: { session: Record<string, unknown> }) => {
              secrets.push(req.session);
              return { value: 'ek_1', expiresAt: 1_900_000_000 };
            },
          }
        : null,
  } as unknown as AiFallbackService;
  const config = {
    env: { OPENAI_VOICE_MODEL: 'gpt-realtime-2.1-mini', OPENAI_VOICE: 'marin' },
  } as unknown as AppConfig;
  const service = new MockInterviewService(db.prisma, router, hub, push, fallback, config);
  return { service, db, prompts, secrets };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('MockInterviewService, voice mode', () => {
  it('starts a voice interview with its options, apart from a typed one in progress', async () => {
    const { service } = setup();
    const typed = await service.start('u1', 'p1');
    const voice = await service.start('u1', 'p1', false, 'VOICE', { feedbackAfterEach: true });
    expect(typed.mode).toBe('TEXT');
    expect(typed.options).toBeNull();
    expect(voice.id).not.toBe(typed.id);
    expect(voice.mode).toBe('VOICE');
    expect(voice.options).toEqual({
      feedbackAfterEach: true,
      nudges: false,
      naturalVoice: false,
      camera: true,
      recording: false,
      minutes: null,
    });
    expect(voice.stages).toEqual(['INTRO', 'TECHNICAL', 'CODING', 'WRAP_UP']);
    // Starting again returns the one in progress, with the new choices.
    const again = await service.start('u1', 'p1', false, 'VOICE', { nudges: true });
    expect(again.id).toBe(voice.id);
    expect(again.options?.nudges).toBe(true);
  });

  it("keeps the Practice hub's length: a 5-minute interview has no coding stage", async () => {
    const { service } = setup();
    const short = await service.start('u1', 'p1', false, 'VOICE', { minutes: 5 });
    expect(short.options?.minutes).toBe(5);
    expect(short.stages).toEqual(['INTRO', 'TECHNICAL', 'WRAP_UP']);
  });

  it('tells the interviewer it is spoken, keeps the delivery, and shows feedback when asked', async () => {
    const { service, prompts } = setup();
    const view = await service.start('u1', 'p1', false, 'VOICE', { feedbackAfterEach: true });
    const after = await service.answer('u1', view.id, { text: 'um I build React apps', delivery });
    expect(prompts[0]!.user).toContain('This interview is spoken');
    const answer = after.turns.find((t) => t.speaker === 'CANDIDATE')!;
    expect(answer.delivery).toEqual(delivery);
    expect(answer.assessment).toEqual({ verdict: 'CORRECT', note: 'Clear and right.' });
  });

  it('keeps the judgement hidden in a voice interview without that option', async () => {
    const { service } = setup();
    const view = await service.start('u1', 'p1', false, 'VOICE', {});
    const after = await service.answer('u1', view.id, { text: 'Hello', delivery });
    expect(after.turns.find((t) => t.speaker === 'CANDIDATE')!.assessment).toBeNull();
  });

  it('ignores delivery on a typed interview', async () => {
    const { service, prompts } = setup();
    const view = await service.start('u1', 'p1');
    const after = await service.answer('u1', view.id, { text: 'Hello', delivery });
    expect(after.turns.find((t) => t.speaker === 'CANDIDATE')!.delivery).toBeNull();
    expect(prompts[0]!.user).not.toContain('This interview is spoken');
  });

  it('adds up the delivery and asks the grader for communication in the report', async () => {
    const { service, prompts } = setup();
    const view = await service.start('u1', 'p1', false, 'VOICE', {});
    await service.answer('u1', view.id, { text: 'I build React apps', delivery });
    await service.finish('u1', view.id);
    await flush();
    const done = await service.get('u1', view.id);
    expect(done.status).toBe('COMPLETED');
    expect(done.delivery?.wpm).toBe(140);
    expect(done.delivery?.camera?.eyeContactPct).toBe(75);
    expect(done.delivery?.tips).toHaveLength(3);
    expect(done.report?.communication?.structure).toBe('Good STAR.');
    const report = prompts.find((p) => p.schemaName === 'MockInterviewReport')!;
    expect(report.user).toContain('Delivery measures:');
    expect(report.user).toContain('eye contact 75%');
  });

  it('drops communication from a typed interview’s report', async () => {
    const { service } = setup();
    const view = await service.start('u1', 'p1');
    await service.answer('u1', view.id, { text: 'Hello' });
    await service.finish('u1', view.id);
    await flush();
    const done = await service.get('u1', view.id);
    expect(done.report?.communication).toBeNull();
    expect(done.delivery).toBeNull();
  });

  it('lists every interview with its mode and prep', async () => {
    const { service } = setup();
    await service.start('u1', 'p1');
    await service.start('u1', 'p1', false, 'VOICE');
    const list = await service.list('u1');
    expect(list.map((i) => i.mode).sort()).toEqual(['TEXT', 'VOICE']);
    expect(list[0]!.prepTitle).toBe('Frontend Developer at Acme');
    expect(await service.list('u2')).toEqual([]);
  });
});

describe('MockInterviewService, natural voice', () => {
  it('mints a speak-only Realtime pass on the user’s key', async () => {
    const { service, secrets } = setup();
    const view = await service.start('u1', 'p1', false, 'VOICE', { naturalVoice: true });
    const pass = await service.voicePass('u1', view.id);
    expect(pass).toMatchObject({
      clientSecret: 'ek_1',
      model: 'gpt-realtime-2.1-mini',
      voice: 'marin',
      url: 'wss://api.openai.com/v1/realtime?model=gpt-realtime-2.1-mini',
    });
    expect(secrets[0]).toEqual({
      type: 'realtime',
      model: 'gpt-realtime-2.1-mini',
      instructions: READER_INSTRUCTIONS,
      output_modalities: ['audio'],
      audio: {
        input: { turn_detection: null },
        output: { format: { type: 'audio/pcm', rate: 24_000 }, voice: 'marin' },
      },
    });
  });

  it('refuses without a key, for a typed interview, and for another user', async () => {
    const noKey = setup({ key: false });
    const v = await noKey.service.start('u1', 'p1', false, 'VOICE');
    await expect(noKey.service.voicePass('u1', v.id)).rejects.toMatchObject({ status: 503 });

    const { service } = setup();
    const typed = await service.start('u1', 'p1');
    await expect(service.voicePass('u1', typed.id)).rejects.toMatchObject({ status: 409 });
    await expect(service.voicePass('u2', typed.id)).rejects.toMatchObject({ status: 404 });
  });
});
