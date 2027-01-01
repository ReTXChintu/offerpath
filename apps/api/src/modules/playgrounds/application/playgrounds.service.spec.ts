import type { AppConfig } from '@offerpath/config';

import type { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import type { SyncService } from '../../sync/application/sync.service.js';

import type { PlaygroundRegistryService } from './playground-registry.service.js';
import { PlaygroundsService } from './playgrounds.service.js';

type Row = Record<string, unknown>;

/** Just enough of Prisma for Learn's service, in memory. */
function fakePrisma(goal = 20, preps: Row[] = []) {
  const steps = new Map<string, Row>();
  const days = new Map<string, Row>();
  const plugins = new Map<string, Row>();
  const reviews = new Map<string, Row>();
  const apply = (row: Row, data: Row) => {
    for (const [k, v] of Object.entries(data)) {
      if (v && typeof v === 'object' && 'increment' in (v as Row)) {
        row[k] = (row[k] as number) + ((v as { increment: number }).increment ?? 0);
      } else row[k] = v;
    }
    return row;
  };
  const stepKey = (w: { userId: string; pluginId: string; stepId: string }) =>
    `${w.userId}|${w.pluginId}|${w.stepId}`;
  const dayKey = (w: { userId: string; date: Date }) => `${w.userId}|${w.date.toISOString()}`;
  const prisma = {
    interviewPrep: {
      findFirst: async ({ where }: { where: { userId: string; scheduledAt: { gt: Date } } }) =>
        preps
          .filter(
            (p) => p.userId === where.userId && (p.scheduledAt as Date) > where.scheduledAt.gt,
          )
          .sort(
            (a, b) => (a.scheduledAt as Date).getTime() - (b.scheduledAt as Date).getTime(),
          )[0] ?? null,
      findMany: async ({ where }: { where: { userId: string; scheduledAt: { gt: Date } } }) =>
        preps.filter(
          (p) => p.userId === where.userId && (p.scheduledAt as Date) > where.scheduledAt.gt,
        ),
    },
    userPreferences: {
      findUnique: async () => ({ learnGoalMinutes: goal }),
      upsert: async () => ({}),
    },
    stepProgress: {
      findUnique: async ({ where }: { where: { userId_pluginId_stepId: never } }) =>
        steps.get(stepKey(where.userId_pluginId_stepId)) ?? null,
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: { userId_pluginId_stepId: never };
        create: Row;
        update: Row;
      }) => {
        const k = stepKey(where.userId_pluginId_stepId);
        const row = steps.get(k);
        if (row) return { ...apply(row, update) };
        steps.set(k, { ...create });
        return { ...create };
      },
      findMany: async ({ where }: { where: { userId: string; pluginId?: string } }) =>
        [...steps.values()].filter(
          (r) => r.userId === where.userId && (!where.pluginId || r.pluginId === where.pluginId),
        ),
      update: async ({ where, data }: { where: { userId_pluginId_stepId: never }; data: Row }) => {
        const k = stepKey(where.userId_pluginId_stepId);
        const row = steps.get(k)!;
        steps.delete(k);
        apply(row, data);
        steps.set(stepKey(row as never), row);
        return row;
      },
    },
    studyDay: {
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: { userId_date: never };
        create: Row;
        update: Row;
      }) => {
        const k = dayKey(where.userId_date);
        const row = days.get(k);
        if (row) return { ...apply(row, update) };
        const fresh = { goalMet: false, steps: 0, ...create };
        days.set(k, fresh);
        return { ...fresh };
      },
      update: async ({ where, data }: { where: { userId_date: never }; data: Row }) =>
        apply(days.get(dayKey(where.userId_date))!, data),
      findUnique: async ({ where }: { where: { userId_date: never } }) =>
        days.get(dayKey(where.userId_date)) ?? null,
      findMany: async ({ where }: { where: { userId: string; goalMet?: boolean } }) =>
        [...days.values()].filter(
          (r) =>
            r.userId === where.userId &&
            (where.goalMet === undefined || r.goalMet === where.goalMet),
        ),
    },
    userPlugin: {
      findMany: async ({ where }: { where: { userId: string } }) =>
        [...plugins.values()].filter((r) => r.userId === where.userId),
      count: async ({ where }: { where: { userId: string } }) =>
        [...plugins.values()].filter((r) => r.userId === where.userId).length,
      createMany: async ({ data }: { data: Row[] }) => {
        for (const d of data) {
          plugins.set(`${d.userId}|${d.pluginId}`, {
            installedAt: new Date(),
            removedAt: null,
            ...d,
          });
        }
      },
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: { userId_pluginId: { userId: string; pluginId: string } };
        create: Row;
        update: Row;
      }) => {
        const k = `${where.userId_pluginId.userId}|${where.userId_pluginId.pluginId}`;
        const row = plugins.get(k);
        if (row) apply(row, update);
        else plugins.set(k, { installedAt: new Date(), removedAt: null, ...create });
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { userId: string; pluginId: string };
        data: Row;
      }) => {
        const row = plugins.get(`${where.userId}|${where.pluginId}`);
        if (row) apply(row, data);
      },
    },
    reviewItem: {
      findMany: async ({ where }: { where: { userId: string } }) =>
        [...reviews.values()].filter((r) => r.userId === where.userId),
      findUnique: async ({ where }: { where: { userId_pluginId_stepId: never } }) =>
        reviews.get(stepKey(where.userId_pluginId_stepId)) ?? null,
      create: async ({ data }: { data: Row }) => {
        reviews.set(stepKey(data as never), { variant: null, ...data });
      },
      update: async ({ where, data }: { where: { userId_pluginId_stepId: never }; data: Row }) =>
        apply(reviews.get(stepKey(where.userId_pluginId_stepId))!, data),
      delete: async ({ where }: { where: { userId_pluginId_stepId: never } }) => {
        reviews.delete(stepKey(where.userId_pluginId_stepId));
      },
      updateMany: async ({ where, data }: { where: Row; data: Row }) => {
        for (const [k, r] of [...reviews]) {
          if (Object.entries(where).every(([f, v]) => r[f] === v)) {
            reviews.delete(k);
            apply(r, data);
            reviews.set(stepKey(r as never), r);
          }
        }
      },
    },
  };
  return { prisma: prisma as unknown as PrismaService, steps, days, plugins, reviews };
}

const config = { env: { APP_TIMEZONE: 'Asia/Kolkata' } } as unknown as AppConfig;
const base = { contentHash: 'h1', pluginVersion: '1.0.0', tz: 'Asia/Kolkata' };
// 23:30 in Kolkata on 24 Dec.
const NOW = new Date('2026-12-24T18:00:00.000Z');

describe('PlaygroundsService', () => {
  it('records a step from start to pass, once', async () => {
    const { prisma, days } = fakePrisma();
    const svc = new PlaygroundsService(prisma, config);
    await svc.recordEvent('u1', 'sql', 'windows/ranking', { ...base, type: 'START' }, NOW);
    await svc.recordEvent(
      'u1',
      'sql',
      'windows/ranking',
      { ...base, type: 'CHECK', ms: 60_000 },
      NOW,
    );
    await svc.recordEvent('u1', 'sql', 'windows/ranking', { ...base, type: 'HINT' }, NOW);
    const first = await svc.recordEvent(
      'u1',
      'sql',
      'windows/ranking',
      { ...base, type: 'PASS', ms: 30_000 },
      NOW,
    );
    const again = await svc.recordEvent(
      'u1',
      'sql',
      'windows/ranking',
      { ...base, type: 'PASS' },
      NOW,
    );
    expect(first.progress).toMatchObject({
      status: 'PASSED',
      attempts: 1,
      hintsUsed: 1,
      seconds: 90,
    });
    expect(again.today).toMatchObject({ date: '2026-12-24', steps: 1, minutes: 1 });
    expect([...days.values()]).toHaveLength(1);
  });

  it('puts a hard step in review for tomorrow, and reschedules it when reviewed', async () => {
    const { prisma, reviews } = fakePrisma();
    const svc = new PlaygroundsService(prisma, config);
    const pass = (attempt: { failedRuns: number; hints: number; solution: boolean }, at: Date) =>
      svc.recordEvent('u1', 'sql', 'joins/left-join', { ...base, type: 'PASS', attempt }, at);

    await pass({ failedRuns: 0, hints: 0, solution: false }, NOW);
    expect(reviews.size).toBe(0);

    await svc.recordEvent(
      'u1',
      'sql',
      'joins/anti-join',
      { ...base, type: 'PASS', attempt: { failedRuns: 0, hints: 1, solution: false } },
      NOW,
    );
    const item = [...reviews.values()][0]!;
    expect(item).toMatchObject({ stepId: 'joins/anti-join', reason: 'HINT', repetitions: 1 });
    expect((item.dueAt as Date).getTime() - NOW.getTime()).toBe(86_400_000);
    expect((await svc.summary('u1', 'Asia/Kolkata')).review).toHaveLength(1);

    // Not due yet: nothing changes. Due: rescheduled further out.
    await svc.recordEvent(
      'u1',
      'sql',
      'joins/anti-join',
      { ...base, type: 'PASS', attempt: { failedRuns: 0, hints: 0, solution: false } },
      NOW,
    );
    expect(item.repetitions).toBe(1);
    const later = new Date(NOW.getTime() + 2 * 86_400_000);
    await svc.recordEvent(
      'u1',
      'sql',
      'joins/anti-join',
      { ...base, type: 'PASS', attempt: { failedRuns: 0, hints: 0, solution: false } },
      later,
    );
    expect(item).toMatchObject({ repetitions: 2, intervalDays: 6 });
  });

  it('caps the time one event can add', async () => {
    const { prisma } = fakePrisma();
    const svc = new PlaygroundsService(prisma, config);
    const r = await svc.recordEvent(
      'u1',
      'sql',
      'a/b',
      { ...base, type: 'CHECK', ms: 3_600_000 },
      NOW,
    );
    expect(r.progress.seconds).toBe(300);
  });

  it('meets the goal and starts the streak', async () => {
    const { prisma } = fakePrisma(5);
    const svc = new PlaygroundsService(prisma, config);
    const r = await svc.recordEvent(
      'u1',
      'sql',
      'a/b',
      { ...base, type: 'CHECK', ms: 300_000 },
      NOW,
    );
    expect(r.today.goalMet).toBe(true);
    expect(r.streak).toMatchObject({ current: 1, metToday: true });
  });

  it('counts 01:00 as the evening before (06:00 boundary)', () => {
    const svc = new PlaygroundsService(fakePrisma().prisma, config);
    // 01:00 on 25 Dec in Kolkata.
    expect(svc.todayKey('Asia/Kolkata', new Date('2026-12-24T19:30:00.000Z'))).toBe('2026-12-24');
    expect(svc.zoneFor('Not/AZone')).toBe('Asia/Kolkata');
  });

  it('treats the built-ins as installed until the user chooses, and keeps the rest on removal', async () => {
    const { prisma } = fakePrisma();
    const svc = new PlaygroundsService(prisma, config);
    expect(await svc.installed('u1')).toBeNull();
    const after = await svc.uninstall('u1', 'graphql');
    expect(after.map((p) => p.pluginId)).toEqual(['missions', 'sql', 'javascript', 'typescript']);
    const back = await svc.install('u1', 'graphql');
    expect(back.map((p) => p.pluginId).sort()).toEqual([
      'graphql',
      'javascript',
      'missions',
      'sql',
      'typescript',
    ]);
    await expect(svc.install('u1', 'nope')).rejects.toThrow();
  });

  it('keeps the missions plugin installed: it cannot be removed, and comes back for older accounts', async () => {
    const { prisma, plugins } = fakePrisma();
    const svc = new PlaygroundsService(prisma, config);
    await expect(svc.uninstall('u1', 'missions')).rejects.toThrow();
    // An account that chose its plugins before missions were a plugin.
    plugins.set('u2|sql', {
      userId: 'u2',
      pluginId: 'sql',
      version: '1.0.0',
      removedAt: null,
      installedAt: new Date(),
    });
    const mine = await svc.installed('u2');
    expect(mine!.map((p) => p.pluginId).sort()).toEqual(['missions', 'sql']);
  });

  it('records medals on a mission step with the pass, and gold only days later', async () => {
    const { prisma } = fakePrisma();
    const svc = new PlaygroundsService(prisma, config);
    const step = 'spendlog-double-payment/mission';
    const pass = (medal: Record<string, unknown>, at: Date) =>
      svc.recordEvent(
        'u1',
        'missions',
        step,
        {
          ...base,
          type: 'PASS',
          medal: { stretch: true, helped: false, fromScratch: true, seconds: 300, ...medal },
        },
        at,
      );
    const bronze = await pass({ stretch: false }, NOW);
    expect(bronze).toMatchObject({
      won: 'BRONZE',
      progress: { medal: 'BRONZE', bronzeOn: '2026-12-24' },
    });
    const silver = await pass({}, NOW);
    expect(silver).toMatchObject({
      won: 'SILVER',
      progress: { medal: 'SILVER', silverOn: '2026-12-24', bestSeconds: 300 },
    });
    // A day later: no gold yet. Three days later, helped: no gold. Clean: gold, and a new best.
    expect((await pass({}, new Date(NOW.getTime() + 86_400_000))).won).toBeNull();
    const later = new Date(NOW.getTime() + 3 * 86_400_000);
    expect((await pass({ helped: true }, later)).won).toBeNull();
    const gold = await pass({ seconds: 200 }, later);
    expect(gold).toMatchObject({
      won: 'GOLD',
      newBest: true,
      progress: { medal: 'GOLD', goldOn: '2026-12-27', bestSeconds: 200 },
    });
    // The summary carries them, so every device shows the same medals.
    const s = await svc.summary('u1', 'Asia/Kolkata');
    expect(s.progress.find((p) => p.stepId === step)).toMatchObject({ medal: 'GOLD' });
    // A plain step has no medal fields.
    const plain = await svc.recordEvent('u1', 'sql', 'a/b', { ...base, type: 'PASS' }, NOW);
    expect(plain.progress.medal).toBeUndefined();
    expect(plain.won).toBeUndefined();
  });

  it('imports the old localStorage medals once, never lowering one', async () => {
    const { prisma } = fakePrisma();
    const svc = new PlaygroundsService(prisma, config);
    await svc.recordEvent(
      'u1',
      'missions',
      'campfire-wrong-episode/mission',
      {
        ...base,
        type: 'PASS',
        medal: { stretch: true, helped: false, fromScratch: true, seconds: 90 },
      },
      NOW,
    );
    const r = await svc.importMedals('u1', 'missions', [
      {
        stepId: 'spendlog-double-payment/mission',
        medal: 'SILVER',
        bronzeOn: '2026-12-20',
        silverOn: '2026-12-21',
        bestSeconds: 400,
      },
      { stepId: 'campfire-wrong-episode/mission', medal: 'BRONZE', bronzeOn: '2026-12-01' },
      { stepId: 'gone/mission', medal: 'GOLD' },
    ]);
    expect(r.imported).toBe(2);
    expect(r.progress.find((p) => p.stepId === 'spendlog-double-payment/mission')).toMatchObject({
      status: 'PASSED',
      medal: 'SILVER',
      silverOn: '2026-12-21',
      bestSeconds: 400,
    });
    expect(r.progress.find((p) => p.stepId === 'campfire-wrong-episode/mission')).toMatchObject({
      medal: 'SILVER',
      bronzeOn: '2026-12-01',
      bestSeconds: 90,
    });
  });

  it("keeps today's mission all day, on every device, and swaps it on request", async () => {
    const { prisma, days } = fakePrisma();
    const svc = new PlaygroundsService(prisma, config);
    const first = (await svc.summary('u1', 'Asia/Kolkata')).mission;
    expect(first).toBe('spendlog-double-payment/mission');
    expect([...days.values()].some((d) => d.mission === first)).toBe(true);
    // Solved: it stays today's mission until tomorrow.
    await svc.recordEvent(
      'u1',
      'missions',
      first!,
      {
        ...base,
        type: 'PASS',
        tz: undefined,
        medal: { stretch: true, helped: false, fromScratch: true, seconds: 60 },
      },
      new Date(),
    );
    expect((await svc.summary('u1', 'Asia/Kolkata')).mission).toBe(first);
    const swapped = await svc.swapMission('u1', 'Asia/Kolkata');
    expect(swapped.mission).not.toBe(first);
    expect((await svc.summary('u1', 'Asia/Kolkata')).mission).toBe(swapped.mission);
  });

  it("builds each upcoming interview's Learn track, which goes up when a lesson is passed", async () => {
    const prep = {
      id: 'gravity',
      userId: 'u1',
      company: 'Gravity',
      role: null,
      scheduledAt: new Date(NOW.getTime() + 2 * 86_400_000),
      technologies: [],
      lessons: [
        {
          id: 'l1',
          order: 0,
          topic: 'Window functions',
          area: null,
          status: 'PENDING',
          learnedAt: null,
        },
        {
          id: 'l2',
          order: 1,
          topic: 'Elasticsearch relevance',
          area: null,
          status: 'READY',
          learnedAt: null,
        },
      ],
    };
    const { prisma } = fakePrisma(20, [prep]);
    const svc = new PlaygroundsService(prisma, config);
    const [before] = await svc.tracks('u1', NOW);
    expect(before!.items.map((i) => i.key)).toEqual(['sql/windows', 'prep/l2']);
    expect(before).toMatchObject({ label: 'Gravity interview', done: 0, total: 2, percent: 0 });

    const lesson = svc.knownPlugin('sql').lessons.find((l) => l.id === 'windows')!;
    for (const step of lesson.steps)
      await svc.recordEvent('u1', 'sql', step.key, { ...base, type: 'PASS' }, NOW);
    const [after] = await svc.tracks('u1', NOW);
    expect(after).toMatchObject({ done: 1, percent: 50 });
    expect(after!.items[0]).toMatchObject({ state: 'done' });
  });

  it('finds the plugin lesson that teaches a topic', () => {
    const svc = new PlaygroundsService(fakePrisma().prisma, config);
    expect(svc.lessonFor('window functions')).toEqual({
      pluginId: 'sql',
      lessonId: 'windows',
      name: 'SQL (PostgreSQL) · Window functions',
    });
    expect(svc.lessonFor('PostgreSQL')).toEqual({
      pluginId: 'sql',
      lessonId: null,
      name: 'SQL (PostgreSQL)',
    });
    expect(svc.lessonFor('Terraform')).toBeNull();
  });

  it('builds the summary with 35 days, today last', async () => {
    const { prisma } = fakePrisma();
    const svc = new PlaygroundsService(prisma, config);
    await svc.recordEvent('u1', 'sql', 'a/b', { ...base, type: 'PASS', ms: 120_000 }, new Date());
    const s = await svc.summary('u1', 'Asia/Kolkata');
    expect(s.days).toHaveLength(35);
    expect(s.today.steps).toBe(1);
    expect(s.goalMinutes).toBe(20);
    expect(s.installed).toBeNull();
  });

  it('installs SQL, GraphQL, JavaScript and TypeScript for a new user; Node plugins are chosen', async () => {
    const { prisma } = fakePrisma();
    const svc = new PlaygroundsService(prisma, config);
    const after = await svc.install('u1', 'rest');
    expect(after.map((p) => p.pluginId).sort()).toEqual([
      'graphql',
      'javascript',
      'missions',
      'rest',
      'sql',
      'typescript',
    ]);
    const view = await svc.catalogue();
    const rest = view.plugins.find((p) => p.manifest.id === 'rest')!;
    expect(rest).toMatchObject({ builtIn: true, default: false });
    expect(rest.manifest.runtime.kind).toBe('node');
    expect(view.plugins.find((p) => p.manifest.id === 'sql')!.default).toBe(true);
  });

  it('keeps progress through an update: renamed steps move, changed ones go to review once', async () => {
    const { prisma, steps, reviews } = fakePrisma();
    let version = '1.0.0';
    const outline = () =>
      version === '1.0.0'
        ? [
            { key: 'basics/one', contentHash: 'a1' },
            { key: 'basics/two', contentHash: 'b1' },
            { key: 'basics/old-name', contentHash: 'c1' },
          ]
        : [
            { key: 'basics/one', contentHash: 'a1' },
            { key: 'basics/two', contentHash: 'b2' },
            { key: 'basics/new-name', contentHash: 'c1', formerIds: ['old-name'] },
          ];
    const plugin = () => ({
      manifest: { id: 'rest', version } as never,
      builtIn: false,
      default: false,
      steps: outline(),
    });
    const registry = {
      find: async (id: string) => (id === 'rest' ? plugin() : null),
      view: async () => ({ plugins: [plugin()], node: null }),
    } as unknown as PlaygroundRegistryService;
    const svc = new PlaygroundsService(prisma, config, registry);
    await svc.install('u1', 'rest');
    for (const [key, hash] of [
      ['basics/one', 'a1'],
      ['basics/two', 'b1'],
      ['basics/old-name', 'c1'],
    ] as const) {
      const [lessonId, stepId] = key.split('/');
      await svc.recordEvent(
        'u1',
        'rest',
        `${lessonId}/${stepId}`,
        { ...base, contentHash: hash, type: 'PASS' },
        NOW,
      );
    }
    version = '1.1.0';
    // The next summary notices the newer version by itself.
    const summary = await svc.summary('u1', 'Asia/Kolkata');
    expect(summary.installed?.find((p) => p.pluginId === 'rest')?.version).toBe('1.1.0');
    const keys = [...steps.values()].map((r) => r.stepId).sort();
    expect(keys).toEqual(['basics/new-name', 'basics/one', 'basics/two']);
    expect([...steps.values()].every((r) => r.status === 'PASSED')).toBe(true);
    expect([...reviews.values()].map((r) => [r.stepId, r.reason])).toEqual([
      ['basics/two', 'UPDATED'],
    ]);
    // Removing and installing again changes nothing: progress stays.
    await svc.uninstall('u1', 'rest');
    await svc.install('u1', 'rest');
    expect(steps.size).toBe(3);
    expect(reviews.size).toBe(1);
  });

  it("plans the phone's day from the summary and the next interview", async () => {
    const prep = {
      userId: 'u1',
      company: 'Gravity',
      role: null,
      scheduledAt: new Date('2026-12-28T05:00:00.000Z'),
      technologies: ['PostgreSQL', 'Kafka'],
      lessons: [{ topic: 'window functions' }],
    };
    const { prisma } = fakePrisma(20, [prep]);
    const svc = new PlaygroundsService(prisma, config);
    await svc.recordEvent('u1', 'sql', 'basics/select-basics', { ...base, type: 'START' }, NOW);
    const t = await svc.today('u1', 'Asia/Kolkata', NOW);
    expect(t.goal).toMatchObject({
      kind: 'interview',
      label: 'Gravity interview · 28 Dec',
      skills: ['PostgreSQL', 'Kafka', 'window functions'],
    });
    expect(t.goal.readiness.find((r) => r.skill === 'Kafka')).toMatchObject({ covered: false });
    // The daily mission first, then the step in progress.
    expect(t.routine.items[0]).toMatchObject({
      kind: 'mission',
      target: { pluginId: 'missions', lessonId: 'spendlog-double-payment', stepId: 'mission' },
    });
    expect(t.routine.items[1]).toMatchObject({
      kind: 'continue',
      target: { pluginId: 'sql', lessonId: 'basics', stepId: 'select-basics' },
    });
    expect(t.plugins.map((p) => p.pluginId)).toEqual([
      'missions',
      'sql',
      'graphql',
      'javascript',
      'typescript',
    ]);
    expect(t.totals.stepsTotal).toBeGreaterThan(70);
  });

  it("makes the day's session about a skill the best-match jobs ask for", async () => {
    // As the user's jobs asked on 30 December 2026.
    const asked: [string, number][] = [
      ['AWS', 74],
      ['MySQL', 57],
      ['Kubernetes', 50],
      ['Python', 46],
      ['GraphQL', 36],
    ];
    const analyses = asked.flatMap(([skill, jobs]) =>
      Array.from({ length: jobs }, (_, i) => ({
        jobId: `${skill}-${i}`,
        relevant: true,
        matchScore: 80,
        missingSkills: [skill],
      })),
    );
    let reads = 0;
    const sync = { fetchAll: async () => (reads++, analyses) } as unknown as SyncService;
    const svc = new PlaygroundsService(fakePrisma().prisma, config, undefined, sync);
    const days = [];
    for (const n of [0, 1, 2])
      days.push(await svc.today('u1', 'Asia/Kolkata', new Date(NOW.getTime() + n * 86_400_000)));
    const today = days[0]!;
    // The three most wanted take turns, a day each, whatever day it is.
    expect(days.map((d) => d.focus!.pluginId).sort()).toEqual(['aws', 'kubernetes', 'mysql']);
    expect(today.routine.items[0]).toMatchObject({
      kind: 'focus',
      target: { pluginId: today.focus!.pluginId },
    });
    expect(today.routine.items.at(-1)).toMatchObject({ kind: 'mission', extra: true });
    // The jobs are read once, not for every look at the day.
    expect(reads).toBe(1);
  });

  it('has no interview goal without an upcoming prep', async () => {
    const old = {
      userId: 'u1',
      company: 'Old',
      role: null,
      scheduledAt: new Date('2026-12-01'),
      technologies: ['SQL'],
      lessons: [],
    };
    const svc = new PlaygroundsService(fakePrisma(20, [old]).prisma, config);
    const t = await svc.today('u1', 'Asia/Kolkata', NOW);
    expect(t.goal).toMatchObject({ kind: 'none', skills: [] });
  });

  it("serves a plugin's phone content with hints under the tutor policy and no solutions", () => {
    const svc = new PlaygroundsService(fakePrisma().prisma, config);
    const content = svc.content('sql');
    expect(content.pluginId).toBe('sql');
    expect(content.lessons.length).toBeGreaterThan(5);
    expect(content.questions.length).toBeGreaterThan(5);
    const steps = content.lessons.flatMap((l) => l.steps);
    expect(steps.some((s) => s.predict.length > 0)).toBe(true);
    // Below SHOW_SOLUTION: no fenced code in any hint.
    for (const s of steps) for (const h of s.hints) expect(h).not.toMatch(/```/);
    expect(JSON.stringify(content)).not.toContain('"solution"');
    expect(() => svc.content('nope')).toThrow();
  });
});
