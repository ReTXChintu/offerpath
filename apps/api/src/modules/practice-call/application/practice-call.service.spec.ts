import type { AppConfig } from '@offerpath/config';

import type { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import type { CvService } from '../../interview-prep/application/cv.service.js';
import type { InterviewPrepService } from '../../interview-prep/application/interview-prep.service.js';
import {
  NoPrepAiError,
  type PrepAiRouter,
} from '../../interview-prep/application/prep-ai.router.js';
import type { AiFallbackService } from '../../settings/application/ai-fallback.service.js';
import {
  gradableDuringCall,
  summarize,
  transcriptionModel,
  transcriptionSession,
} from '../domain/practice-call-rules.js';

import { PracticeCallService } from './practice-call.service.js';

type Row = Record<string, unknown> & { id: string };

/** Just enough of Prisma, in memory, for the practice-call service. */
function fakePrisma() {
  let n = 0;
  const id = (p: string) => `${p}${++n}`;
  const calls: Row[] = [];
  const exchanges: Row[] = [];
  const preps: Row[] = [
    {
      id: 'p1',
      userId: 'u1',
      role: 'Frontend Developer',
      company: 'Acme',
      jobDescription: 'React and TypeScript.',
      technologies: ['React'],
      resumeText: 'Built a React dashboard.',
    },
  ];
  const prepQuestions: Row[] = [];
  const matches = (row: Row, where: Record<string, unknown> = {}) =>
    Object.entries(where).every(([k, v]) => row[k] === v);
  const withExchanges = (c: Row) => ({
    ...c,
    exchanges: exchanges
      .filter((e) => e.callId === c.id)
      .sort((a, b) => (a.order as number) - (b.order as number)),
    prep: preps.find((p) => p.id === c.prepId) ?? null,
  });
  const prisma = {
    interviewPrep: {
      findFirst: async ({ where }: { where: Record<string, unknown> }) =>
        preps.find((p) => matches(p, where)) ?? null,
    },
    interviewPrepQuestion: {
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const q = prepQuestions.find((x) => x.id === where.id)!;
        Object.assign(q, data);
        return q;
      },
    },
    practiceCall: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: id('c'),
          status: 'ACTIVE',
          startedAt: new Date(),
          endedAt: null,
          createdAt: new Date(),
          ...data,
        } as Row;
        calls.push(row);
        return row;
      },
      findFirst: async ({ where }: { where: Record<string, unknown> }) => {
        const c = calls.find((x) => matches(x, where));
        return c ? withExchanges(c) : null;
      },
      findMany: async ({ where }: { where: Record<string, unknown> }) =>
        calls.filter((c) => matches(c, where)).map(withExchanges),
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const c = calls.find((x) => x.id === where.id)!;
        Object.assign(c, data);
        return c;
      },
      deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
        const i = calls.findIndex((c) => matches(c, where));
        if (i < 0) return { count: 0 };
        calls.splice(i, 1);
        return { count: 1 };
      },
    },
    practiceCallExchange: {
      findFirst: async ({ where }: { where: Record<string, unknown> }) =>
        exchanges
          .filter((e) => matches(e, where))
          .sort((a, b) => (b.order as number) - (a.order as number))[0] ?? null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: id('x'),
          createdAt: new Date(),
          updatedAt: new Date(),
          prepQuestionId: null,
          ...data,
        } as Row;
        for (const k of ['corrections', 'feedback']) {
          if (typeof row[k] === 'object' && row[k] !== null && !Array.isArray(row[k])) {
            if (Object.keys(row[k] as object).length === 0) row[k] = null;
          }
        }
        exchanges.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const e = exchanges.find((x) => x.id === where.id)!;
        Object.assign(e, data);
        return e;
      },
    },
  };
  return { prisma: prisma as unknown as PrismaService, calls, exchanges, prepQuestions };
}

const goodGrade = {
  score: 6,
  topic: 'React hooks',
  covered: ['cleanup timing'],
  missed: ['dependency array'],
  mistakes: [],
  corrections: [
    { quote: 'runs once', problem: 'Not always.', better: 'It runs before re-running.' },
  ],
  improvedAnswer: 'The cleanup runs before the effect runs again, and on unmount.',
  feedback: 'Mention the dependency array.',
};

const LONG_ANSWER =
  'The cleanup function runs before the effect runs again and when the component unmounts, so you use it to remove listeners, cancel timers and abort requests that the effect started earlier on.';

function setup({ ai = 'ok' as 'ok' | 'offline', key = true } = {}) {
  const db = fakePrisma();
  const agentCalls: string[] = [];
  const router = {
    run: async (_u: string, call: (p: unknown) => Promise<unknown>) => {
      if (ai === 'offline') throw new NoPrepAiError();
      const provider = {
        structured: async (req: { schemaName: string }) => {
          agentCalls.push(req.schemaName);
          return {
            data:
              req.schemaName === 'PracticeCallGrade'
                ? goodGrade
                : {
                    topic: 'Kafka',
                    keyPoints: ['partitions', 'consumer groups'],
                    improvedAnswer: "I haven't used Kafka yet; here is how I would...",
                  },
          };
        },
      };
      return { result: await call(provider), source: 'desktop' };
    },
  } as unknown as PrepAiRouter;
  const secrets: Record<string, unknown>[] = [];
  const fallback = {
    available: true,
    view: async () => ({ configured: key }),
    providerFor: async () =>
      key
        ? {
            createRealtimeSecret: async (req: { session: Record<string, unknown> }) => {
              secrets.push(req.session);
              return { value: `ek_${secrets.length}`, expiresAt: 1_900_000_000 };
            },
          }
        : null,
  } as unknown as AiFallbackService;
  const cv = { fromProfile: async () => 'CV from profile' } as unknown as CvService;
  const added: Record<string, unknown>[] = [];
  const preps = {
    addQuestion: async (_u: string, prepId: string, input: Record<string, unknown>) => {
      const q = { id: `q${added.length + 1}`, prepId, ...input };
      added.push(q);
      db.prepQuestions.push(q as Row);
      return q;
    },
  } as unknown as InterviewPrepService;
  const config = { env: { OPENAI_TRANSCRIBE_MODEL: 'gpt-transcribe' } } as unknown as AppConfig;
  const service = new PracticeCallService(db.prisma, router, fallback, cv, preps, config);
  return { service, db, agentCalls, secrets, added };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('practice call rules', () => {
  it('grades during the call only after ~25 words or ~10 s of real speech', () => {
    expect(gradableDuringCall('', 20_000)).toBe(false);
    expect(gradableDuringCall('Hmm okay yeah right um', 20_000)).toBe(false);
    expect(gradableDuringCall('It is a hash map.', 3_000)).toBe(false);
    expect(gradableDuringCall('It is a hash map.', 10_000)).toBe(true);
    expect(gradableDuringCall(LONG_ANSWER, null)).toBe(true);
  });

  it('sums the review up, weakest topics first', () => {
    const s = summarize([
      { answer: 'a', score: 4, topic: 'SQL' },
      { answer: 'a', score: 6, topic: 'sql' },
      { answer: 'a', score: 9, topic: 'React' },
      { answer: 'a', score: 3, topic: 'Kafka' },
      { answer: '', score: null, topic: 'Docker' },
    ]);
    expect(s).toEqual({
      answered: 4,
      unanswered: 1,
      averageScore: 5.5,
      weakestTopics: [
        { topic: 'Kafka', averageScore: 3, questions: 1 },
        { topic: 'SQL', averageScore: 5, questions: 2 },
      ],
    });
  });

  it('asks OpenAI for a transcription-only session with server VAD per side', () => {
    const you = transcriptionSession({
      side: 'you',
      model: 'gpt-transcribe',
      prompt: 'p',
      keywords: ['React'],
    });
    expect(you).toMatchObject({
      type: 'transcription',
      audio: {
        input: {
          format: { type: 'audio/pcm', rate: 24_000 },
          transcription: { model: 'gpt-transcribe', prompt: 'p', keywords: ['React'] },
          turn_detection: { type: 'server_vad', silence_duration_ms: 900 },
          noise_reduction: { type: 'near_field' },
        },
      },
    });
    const friend = transcriptionSession({
      side: 'friend',
      model: 'gpt-4o-transcribe',
      prompt: 'p',
      keywords: ['React'],
    });
    expect(friend).toMatchObject({ audio: { input: { noise_reduction: null } } });
    expect(JSON.stringify(friend)).not.toContain('keywords');
    expect(transcriptionModel('gpt-live-transcribe')).toBe('gpt-transcribe');
    expect(transcriptionModel('gpt-4o-mini-transcribe')).toBe('gpt-4o-mini-transcribe');
  });
});

describe('PracticeCallService', () => {
  it('needs an OpenAI key to start', async () => {
    const { service } = setup({ key: false });
    expect((await service.ready('u1')).ready).toBe(false);
    await expect(service.create('u1', {})).rejects.toMatchObject({ status: 400 });
  });

  it('names a call after its prep, and mints two passes on the transcription URL', async () => {
    const { service, secrets } = setup();
    const call = await service.create('u1', { prepId: 'p1' });
    expect(call.title).toBe('Frontend Developer at Acme');
    const passes = await service.transcription('u1', call.id);
    expect(passes.friend.clientSecret).toBe('ek_1');
    expect(passes.you.clientSecret).toBe('ek_2');
    expect(passes.you.url).toBe('wss://api.openai.com/v1/realtime?intent=transcription');
    expect(secrets.map((s) => s.type)).toEqual(['transcription', 'transcription']);
  });

  it("grades a full answer with the prep's context and saves it", async () => {
    const { service, agentCalls } = setup();
    const call = await service.create('u1', { prepId: 'p1' });
    const out = await service.grade('u1', call.id, {
      question: 'How does useEffect cleanup work?',
      answer: LONG_ANSWER,
      speechMs: 12_000,
    });
    expect(agentCalls).toEqual(['PracticeCallGrade']);
    expect(out.gradeError).toBeNull();
    expect(out.exchange).toMatchObject({
      order: 0,
      answer: LONG_ANSWER,
      score: 6,
      topic: 'React hooks',
      improvedAnswer: goodGrade.improvedAnswer,
    });
    expect(out.exchange.corrections).toHaveLength(1);
  });

  it('never grades or writes a stronger answer during the call for a short or empty answer', async () => {
    const { service, agentCalls } = setup();
    const call = await service.create('u1', {});
    const empty = await service.grade('u1', call.id, { question: 'What is Kafka?', answer: '' });
    const filler = await service.grade('u1', call.id, {
      question: 'And Docker?',
      answer: 'umm okay yeah',
      speechMs: 15_000,
    });
    const short = await service.grade('u1', call.id, {
      question: 'Big O of search?',
      answer: 'Log n.',
      speechMs: 1_000,
    });
    expect(agentCalls).toEqual([]);
    for (const e of [empty.exchange, filler.exchange, short.exchange]) {
      expect(e.score).toBeNull();
      expect(e.improvedAnswer).toBeNull();
    }
    expect(filler.exchange.answer).toBe('');
    const view = await service.get('u1', call.id);
    expect(view.summary.unanswered).toBe(2);
  });

  it('writes the review only after the call ends: grades the short ones, strong answers for the rest', async () => {
    const { service, agentCalls } = setup();
    const call = await service.create('u1', {});
    await service.grade('u1', call.id, { question: 'What is Kafka?', answer: '' });
    await service.grade('u1', call.id, { question: 'Big O?', answer: 'Log n.' });
    expect(agentCalls).toEqual([]);
    const ended = await service.end('u1', call.id);
    expect(ended.status).toBe('ENDED');
    await flush();
    await flush();
    expect(agentCalls.sort()).toEqual(['PracticeCallGrade', 'PracticeCallStrongAnswer']);
    const view = await service.get('u1', call.id);
    expect(view.exchanges[0]).toMatchObject({
      answer: '',
      score: null,
      improvedAnswer: "I haven't used Kafka yet; here is how I would...",
    });
    expect(view.exchanges[0]!.feedback?.keyPoints).toEqual(['partitions', 'consumer groups']);
    expect(view.exchanges[1]!.score).toBe(6);
    expect(view.reviewIncomplete).toBe(false);
    await expect(
      service.grade('u1', call.id, { question: 'q', answer: LONG_ANSWER }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(service.transcription('u1', call.id)).rejects.toMatchObject({ status: 409 });
  });

  it('saves the answer when grading fails, and says why', async () => {
    const { service } = setup({ ai: 'offline' });
    const call = await service.create('u1', {});
    const out = await service.grade('u1', call.id, { question: 'q', answer: LONG_ANSWER });
    expect(out.gradeError).toContain('offline');
    expect(out.exchange.answer).toBe(LONG_ANSWER);
    expect(out.exchange.score).toBeNull();
    const ended = await service.end('u1', call.id);
    await flush();
    expect(ended.status).toBe('ENDED');
    expect((await service.get('u1', call.id)).reviewIncomplete).toBe(true);
  });

  it('replaces an exchange when the user goes on answering the same question', async () => {
    const { service } = setup();
    const call = await service.create('u1', {});
    const first = await service.grade('u1', call.id, { question: 'q', answer: LONG_ANSWER });
    const again = await service.grade('u1', call.id, {
      question: 'q',
      answer: `${LONG_ANSWER} And more.`,
      exchangeId: first.exchange.id,
    });
    expect(again.exchange.id).toBe(first.exchange.id);
    expect((await service.get('u1', call.id)).exchanges).toHaveLength(1);
  });

  it("adds a graded exchange to the linked prep with the user's answer, once", async () => {
    const { service, added, db } = setup();
    const call = await service.create('u1', { prepId: 'p1' });
    const { exchange } = await service.grade('u1', call.id, { question: 'q', answer: LONG_ANSWER });
    const out = await service.addToPrep('u1', call.id, exchange.id);
    expect(out.prepQuestionId).toBe('q1');
    expect(added[0]).toMatchObject({
      question: 'q',
      topic: 'React hooks',
      keyPoints: ['cleanup timing', 'dependency array'],
    });
    expect(db.prepQuestions[0]).toMatchObject({ answer: LONG_ANSWER, score: 6 });
    await service.addToPrep('u1', call.id, exchange.id);
    expect(added).toHaveLength(1);
  });

  it('refuses to add to a prep when the call has none, and keeps users apart', async () => {
    const { service } = setup();
    const call = await service.create('u1', {});
    const { exchange } = await service.grade('u1', call.id, { question: 'q', answer: LONG_ANSWER });
    await expect(service.addToPrep('u1', call.id, exchange.id)).rejects.toMatchObject({
      status: 400,
    });
    await expect(service.get('u2', call.id)).rejects.toMatchObject({ status: 404 });
    await expect(service.remove('u2', call.id)).rejects.toMatchObject({ status: 404 });
    await service.remove('u1', call.id);
    expect(await service.list('u1')).toEqual([]);
  });
});
