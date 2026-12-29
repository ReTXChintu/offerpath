import { CODE_REDACTED_NOTICE, INLINE_CODE_NOTICE } from '@offerpath/ai';

import type { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';

import {
  WeakAnswersService,
  type InterviewAnswer,
} from '../../interview-prep/application/weak-answers.service.js';

import type { PlaygroundsService } from './playgrounds.service.js';
import { ReviewQueueService, shortTitle } from './review-queue.service.js';

type Row = Record<string, unknown>;

const USER = 'user-1';
const NOW = new Date('2026-12-28T10:00:00.000Z');
const DAY = 86_400_000;

/** Just enough of Prisma for the queue, in memory. */
function fakePrisma(
  options: {
    schedules?: Row[];
    questions?: Row[];
    concepts?: Row[];
    preps?: Row[];
  } = {},
) {
  const items = new Map<string, Row>();
  let prefs: Row | null = null;
  let seq = 0;
  const key = (w: { userId: string; pluginId: string; stepId: string }) =>
    `${w.userId}|${w.pluginId}|${w.stepId}`;
  const byId = (id: string) => [...items.values()].find((r) => r.id === id);
  const match = (r: Row, where: Row) =>
    Object.entries(where).every(([k, v]) => {
      if (v && typeof v === 'object' && 'in' in (v as Row))
        return (v as { in: unknown[] }).in.includes(r[k]);
      if (v && typeof v === 'object' && 'lte' in (v as Row))
        return (r[k] as Date).getTime() <= ((v as { lte: Date }).lte as Date).getTime();
      return r[k] === v;
    });
  const prisma = {
    reviewItem: {
      findMany: async ({ where }: { where: Row }) =>
        [...items.values()]
          .filter((r) => match(r, where))
          .sort((a, b) => (a.dueAt as Date).getTime() - (b.dueAt as Date).getTime()),
      findUnique: async ({ where }: { where: { userId_pluginId_stepId: never } }) =>
        items.get(key(where.userId_pluginId_stepId)) ?? null,
      findFirst: async ({ where }: { where: { id: string; userId: string } }) => {
        const r = byId(where.id);
        return r && r.userId === where.userId ? r : null;
      },
      create: async ({ data }: { data: Row }) => {
        const row = {
          id: `card-${++seq}`,
          source: 'plugin',
          card: null,
          prepId: null,
          variant: null,
          lastReviewedAt: null,
          createdAt: NOW,
          ...data,
        };
        items.set(key(row as never), row);
        return row;
      },
      update: async ({ where, data }: { where: Row; data: Row }) => {
        const row =
          'id' in where
            ? byId(where.id as string)!
            : items.get(key((where as { userId_pluginId_stepId: never }).userId_pluginId_stepId))!;
        Object.assign(row, data);
        return row;
      },
      delete: async ({ where }: { where: { id: string } }) => {
        const r = byId(where.id)!;
        items.delete(key(r as never));
        return r;
      },
      deleteMany: async ({ where }: { where: { id: string; userId: string } }) => {
        const r = byId(where.id);
        if (!r || r.userId !== where.userId) return { count: 0 };
        items.delete(key(r as never));
        return { count: 1 };
      },
    },
    interviewPrep: {
      findMany: async () => (options.preps ?? []).map((p) => ({ id: p.id })),
    },
    userPreferences: {
      findUnique: async () => prefs,
      upsert: async ({ update }: { update: Row }) => {
        prefs = { ...(prefs ?? {}), ...update };
        return prefs;
      },
    },
    reviewSchedule: {
      findMany: async ({ where }: { where: { updatedAt?: { gt: Date } } }) =>
        (options.schedules ?? []).filter(
          (s) => !where.updatedAt || (s.updatedAt as Date) > where.updatedAt.gt,
        ),
    },
    conceptQuestion: {
      findMany: async ({ where }: { where: Row }) =>
        (options.questions ?? []).filter((q) =>
          match(q, { ...where, kind: q.kind, archivedAt: q.archivedAt }),
        ),
    },
    concept: {
      findMany: async ({ where }: { where: { id: { in: string[] } } }) =>
        (options.concepts ?? []).filter((c) => where.id.in.includes(c.id as string)),
    },
  };
  return { prisma: prisma as unknown as PrismaService, items };
}

const prep = { id: 'gravity', company: 'Gravity', role: 'Backend developer' };
const question = {
  id: 'q-cache',
  topic: 'Caching',
  question: 'A hot cache key expires and 1,000 requests miss at once. What goes wrong?',
  keyPoints: ['cache stampede', 'one request rebuilds behind a lock'],
};

describe('ReviewQueueService', () => {
  // Interview answers reach the queue through one path: WeakAnswersService.
  const weakPath = (prisma: PrismaService) => {
    const service = new ReviewQueueService(prisma);
    const playgrounds = {
      lessonFor: (topic: string) =>
        /cache/i.test(topic)
          ? { pluginId: 'sql', lessonId: 'indexes', name: 'SQL (PostgreSQL) · Indexes' }
          : null,
    } as unknown as PlaygroundsService;
    return { service, weak: new WeakAnswersService(service, playgrounds) };
  };
  const prepAnswer = (score: number, said: string): InterviewAnswer => ({
    source: 'prep',
    refId: question.id,
    topic: question.topic,
    question: question.question,
    score,
    said,
    better: 'They all hit the database.',
    note: 'You missed: cache stampede.',
    label: 'From the prep · Gravity',
    prepId: prep.id,
    link: { kind: 'prep-question', prepId: prep.id, questionId: question.id },
  });

  it('makes a card from a low prep answer, with where to retry it and the lesson that teaches it', async () => {
    const { prisma } = fakePrisma({ preps: [prep] });
    const { service, weak } = weakPath(prisma);
    await weak.send(USER, [prepAnswer(4, 'The cache always has the right data.')], NOW);
    const queue = await service.queue(USER, new Date(NOW.getTime() + DAY));
    expect(queue.due).toBe(1);
    expect(queue.bySource.prep).toBe(1);
    const card = queue.cards[0]!;
    expect(card.source).toBe('prep');
    expect(card.pluginId).toBe('@prep');
    expect(card.card).toMatchObject({
      prompt: question.question,
      answer: 'They all hit the database.',
      said: 'The cache always has the right data.',
      note: 'You missed: cache stampede.',
      sourceLabel: 'From the prep · Gravity · 4/10',
      prepId: 'gravity',
      link: { kind: 'prep-question', prepId: 'gravity', questionId: 'q-cache' },
      lesson: { pluginId: 'sql', lessonId: 'indexes', name: 'SQL (PostgreSQL) · Indexes' },
    });
    // Due tomorrow, the first step of SM-2.
    expect(card.dueAt).toBe(new Date(NOW.getTime() + DAY).toISOString());
  });

  it('a good prep answer adds nothing, a retry is the same card, and a good one reviews it', async () => {
    const { prisma, items } = fakePrisma();
    const { weak } = weakPath(prisma);
    await weak.send(USER, [prepAnswer(8, 'good')], NOW);
    expect(items.size).toBe(0);
    await weak.send(USER, [prepAnswer(3, 'bad')], NOW);
    await weak.send(USER, [prepAnswer(2, 'worse')], NOW);
    expect(items.size).toBe(1);
    const later = new Date(NOW.getTime() + 2 * DAY);
    await weak.send(USER, [prepAnswer(8, 'good')], later);
    const row = [...items.values()][0]!;
    expect(row.repetitions).toBe(2);
    expect((row.dueAt as Date).getTime()).toBe(later.getTime() + 6 * DAY);
  });

  it('mock reports, practice calls and rooms each make their own cards, once', async () => {
    const { prisma, items } = fakePrisma();
    const { service, weak } = weakPath(prisma);
    const mock: InterviewAnswer = {
      source: 'mock',
      refId: 'mock-1:2',
      topic: null,
      question: 'What is a cache stampede?',
      score: 3,
      said: 'Said the cache is always right.',
      better: 'Many requests rebuild one key at once; let one rebuild behind a lock.',
      note: 'Name the stampede and the lock.',
      label: 'From your mock · Gravity',
      prepId: 'gravity',
      link: { kind: 'mock', interviewId: 'mock-1' },
    };
    const call: InterviewAnswer = {
      ...mock,
      source: 'practice',
      refId: 'call:x1',
      question: 'Tell me about a hard bug.',
      label: 'From a practice call',
      link: { kind: 'path', path: '/practice-call/c1' },
    };
    const room: InterviewAnswer = { ...call, refId: 'room:y1', label: 'From a practice room' };
    const strong: InterviewAnswer = { ...mock, refId: 'mock-1:4', score: 8 };
    await weak.send(USER, [mock, strong, call, room], NOW);
    // The same report written again refreshes the cards instead of adding more.
    await weak.send(USER, [mock, strong, call, room], NOW);
    expect(items.size).toBe(3);
    const queue = await service.queue(USER, new Date(NOW.getTime() + DAY));
    expect(queue.cards.map((c) => c.stepId).sort()).toEqual(['call:x1', 'mock-1:2', 'room:y1']);
    expect(queue.bySource).toMatchObject({ mock: 1, practice: 2 });
    const m = queue.cards.find((c) => c.stepId === 'mock-1:2')!;
    expect(m.card).toMatchObject({
      sourceLabel: 'From your mock · Gravity · 3/10',
      link: { kind: 'mock', interviewId: 'mock-1' },
      lesson: { pluginId: 'sql' },
    });
    // No plugin lesson teaches "a hard bug": the card is there, without a lesson.
    expect(queue.cards.find((c) => c.stepId === 'call:x1')!.card?.lesson).toBeNull();
  });

  it('a weak "Practise saying it" makes an explain card that opens the step', async () => {
    const { prisma } = fakePrisma();
    const service = new ReviewQueueService(prisma);
    const added = await service.fromSayIt(
      USER,
      { pluginId: 'sql', stepId: 'windows/top-n', title: 'Top N per group' },
      { question: 'Say it', answer: 'umm' },
      { score: 3, missed: ['filter in an outer query'], strongerAnswer: 'Number rows per group.' },
      NOW,
    );
    expect(added).toBe(true);
    const [card] = (await service.queue(USER, NOW)).cards;
    expect(card!.source).toBe('explain');
    expect(card!.card?.link).toEqual({
      kind: 'step',
      pluginId: 'sql',
      lessonId: 'windows',
      stepId: 'top-n',
    });
  });

  it('a practice answer sent in is guarded: no code on the card', async () => {
    const { prisma } = fakePrisma();
    const service = new ReviewQueueService(prisma);
    const { card, added } = await service.add(
      USER,
      {
        source: 'practice',
        refId: 'room-1:3',
        prompt: 'How do you get the latest order per customer?',
        answer: 'Use ROW_NUMBER().\n```sql\nSELECT * FROM ranked WHERE rn = 1\n```',
        prepId: 'gravity',
      },
      NOW,
    );
    expect(added).toBe(true);
    expect(card.card!.answer).toContain('ROW_NUMBER');
    expect(card.card!.answer).not.toContain('WHERE rn = 1');
    expect(card.card!.sourceLabel).toBe('From practice');
  });

  it('spaces a card with SM-2 on Missed, Almost and Got it, and takes it out after clean reviews', async () => {
    const { prisma, items } = fakePrisma();
    const service = new ReviewQueueService(prisma);
    const { card } = await service.add(USER, { source: 'practice', refId: 'x', prompt: 'Q?' }, NOW);
    const missed = await service.grade(USER, card.id, { grade: 'missed' }, NOW);
    expect(missed.nextDueAt).toBe(new Date(NOW.getTime() + DAY).toISOString());
    expect(missed.card!.lapses).toBe(1);
    let reply = await service.grade(USER, card.id, { grade: 'got-it' }, NOW);
    expect(reply.card!.intervalDays).toBe(1);
    reply = await service.grade(USER, card.id, { grade: 'almost' }, NOW);
    expect(reply.card!.intervalDays).toBe(6);
    reply = await service.grade(USER, card.id, { grade: 'got-it' }, NOW);
    reply = await service.grade(USER, card.id, { grade: 'got-it' }, NOW);
    expect(reply.graduated).toBe(true);
    expect(items.size).toBe(0);
  });

  it('a plugin step is reviewed by passing it, not by a grade', async () => {
    const { prisma, items } = fakePrisma();
    items.set(`${USER}|sql|windows/top-n`, {
      id: 'p1',
      userId: USER,
      pluginId: 'sql',
      stepId: 'windows/top-n',
      source: 'plugin',
      reason: 'HINT',
      card: null,
      variant: null,
      easeFactor: 2.5,
      intervalDays: 1,
      repetitions: 1,
      lapses: 0,
      dueAt: NOW,
      createdAt: NOW,
    });
    const service = new ReviewQueueService(prisma);
    await expect(service.grade(USER, 'p1', { grade: 'got-it' }, NOW)).rejects.toMatchObject({
      status: 409,
    });
    await expect(service.grade('someone-else', 'p1', { grade: 'got-it' })).rejects.toThrow();
  });

  it('moves the old Recall flashcards in once, keeping their schedule', async () => {
    const due = new Date(NOW.getTime() - DAY);
    const { prisma, items } = fakePrisma({
      schedules: [
        {
          conceptId: 'c-closures',
          easeFactor: 2.3,
          intervalDays: 6,
          repetitions: 2,
          lapses: 1,
          dueAt: due,
          lastReviewedAt: new Date(NOW.getTime() - 7 * DAY),
          frozenAt: null,
          updatedAt: new Date(NOW.getTime() - 7 * DAY),
        },
        {
          conceptId: 'c-hoisting',
          easeFactor: 2.5,
          intervalDays: 1,
          repetitions: 1,
          lapses: 0,
          dueAt: new Date(NOW.getTime() + 3 * DAY),
          lastReviewedAt: null,
          frozenAt: null,
          updatedAt: new Date(NOW.getTime() - 7 * DAY),
        },
      ],
      questions: [
        {
          id: 'q1',
          conceptId: 'c-closures',
          prompt: 'What does a closure keep?',
          options: ['Nothing', 'Its outer variables'],
          correctIndex: 1,
          explanation: 'It keeps the variables of the scope it was made in.',
        },
      ],
      concepts: [
        { id: 'c-closures', name: 'Closures', technology: { name: 'JavaScript' } },
        { id: 'c-hoisting', name: 'Hoisting', technology: { name: 'JavaScript' } },
      ],
    });
    const service = new ReviewQueueService(prisma);
    const queue = await service.queue(USER, NOW);
    expect(queue.cards).toHaveLength(2);
    expect(queue.due).toBe(1);
    expect(queue.bySource.recall).toBe(1);
    const closures = queue.cards[0]!;
    expect(closures).toMatchObject({
      source: 'recall',
      pluginId: '@recall',
      stepId: 'c-closures',
      repetitions: 2,
      intervalDays: 6,
      lapses: 1,
      dueAt: due.toISOString(),
    });
    expect(closures.card).toMatchObject({
      title: 'Closures',
      prompt: 'What does a closure keep?',
      options: ['Nothing', 'Its outer variables'],
      correctIndex: 1,
      sourceLabel: 'From Recall · JavaScript',
    });
    // A concept with no question asks to explain it, graded by hand.
    expect(queue.cards[1]!.card).toMatchObject({ title: 'Hoisting', options: null });

    // Read again: nothing is moved twice.
    await service.queue(USER, NOW);
    expect(items.size).toBe(2);

    // The choice grades the card by itself.
    const wrong = await service.grade(USER, closures.id, { choice: 0 }, NOW);
    expect(wrong).toMatchObject({ correct: false, correctIndex: 1 });
    expect(wrong.nextDueAt).toBe(new Date(NOW.getTime() + DAY).toISOString());
  });

  it('a recall question keeps the code it asks about, and a card that lost it is mended', async () => {
    const prompt =
      'Look at this:\n\n```js\nlet s = "hello";\ns[0] = "H";\nconsole.log(s);\n```\n\nWhat is logged?';
    const explanation = "Strings can't change: build a new one, `s = 'H' + s.slice(1)`.";
    const { prisma, items } = fakePrisma({
      schedules: [
        {
          conceptId: 'c-strings',
          easeFactor: 2.5,
          intervalDays: 6,
          repetitions: 2,
          lapses: 0,
          dueAt: NOW,
          lastReviewedAt: null,
          frozenAt: null,
          updatedAt: new Date(NOW.getTime() - DAY),
        },
      ],
      questions: [
        {
          id: 'q-strings',
          conceptId: 'c-strings',
          prompt,
          options: ['Hello', 'hello'],
          correctIndex: 1,
          explanation,
        },
      ],
      concepts: [{ id: 'c-strings', name: 'Strings', technology: { name: 'JavaScript' } }],
    });
    const service = new ReviewQueueService(prisma);
    expect((await service.queue(USER, NOW)).cards[0]!.card).toMatchObject({ prompt, explanation });

    // As the cards were stored before: the guard's notices in place of the code.
    const row = [...items.values()][0]!;
    row.card = {
      ...(row.card as Row),
      prompt: `Look at this:\n\n${CODE_REDACTED_NOTICE}\n\nWhat is logged?`,
      explanation: `Strings can't change: build a new one, ${INLINE_CODE_NOTICE}.`,
    };
    const [mended] = await service.recallDue(USER, 5, NOW);
    expect(mended!.card).toMatchObject({ prompt, explanation, options: ['Hello', 'hello'] });
    expect(mended).toMatchObject({ repetitions: 2, intervalDays: 6, dueAt: NOW.toISOString() });
    expect(items.get(`${USER}|@recall|c-strings`)!.card).toMatchObject({ prompt, explanation });
  });

  it('a question with code keeps it, whatever its source; the answer is still guarded', async () => {
    const { prisma } = fakePrisma();
    const service = new ReviewQueueService(prisma);
    for (const source of ['prep', 'mock', 'practice', 'explain'] as const) {
      const { card } = await service.add(
        USER,
        {
          source,
          refId: 'q-loop',
          prompt: '```js\nfor (var i = 0; i < 3; i++) {}\n```\nWhat is `i` after this loop?',
          answer: 'Three.\n```js\nconst i = 3;\n```',
          note: 'Write `const i = 3` instead.',
        },
        NOW,
      );
      expect(card.card!.prompt).toContain('for (var i = 0; i < 3; i++) {}');
      expect(card.card!.title).toBe('What is `i` after this loop');
      expect(card.card!.answer).not.toContain('const i');
      expect(card.card!.note).not.toContain('const i');
    }
  });

  it('a removed card leaves the queue; only its owner can remove it', async () => {
    const { prisma } = fakePrisma();
    const service = new ReviewQueueService(prisma);
    const { card } = await service.add(USER, { source: 'practice', refId: 'x', prompt: 'Q?' }, NOW);
    await expect(service.remove('someone-else', card.id)).rejects.toThrow();
    await service.remove(USER, card.id);
    expect((await service.queue(USER, NOW)).cards).toHaveLength(0);
  });

  it('titles a card with the first sentence of its question', () => {
    expect(shortTitle('What is a cache stampede? Explain the fix.')).toBe(
      'What is a cache stampede',
    );
  });
});
