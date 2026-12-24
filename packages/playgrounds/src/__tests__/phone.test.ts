import { describe, expect, it } from 'vitest';

import type { Plugin, Step } from '../format';
import { buildLearnToday, type TodayPluginOutline } from '../loop/today';
import type { LearnSummary, StepProgressView } from '../loop/progress';
import {
  fillGapQuestion,
  parseInterviewQuestions,
  phoneContent,
  wrongLineQuestion,
} from '../phone';

const step = (key: string, starter: string, solution: string, lang = 'sql'): Step => ({
  id: key.split('/')[1]!,
  key,
  title: key,
  kind: 'code',
  lang,
  hints: ['Look at the join.'],
  keyPoints: [],
  choices: [],
  extra: {},
  formerIds: [],
  variants: [],
  contentHash: `h-${key}`,
  starter,
  solution,
});

const countJoin = step(
  'joins/count',
  'SELECT c.name, COUNT(*)\nFROM categories c\nLEFT JOIN products p\n  ON p.category_id = c.id\nGROUP BY c.name;',
  'SELECT c.name, COUNT(p.id)\nFROM categories c\nLEFT JOIN products p\n  ON p.category_id = c.id\nGROUP BY c.name;',
);
const topN = step(
  'windows/top',
  '-- TODO: one row per category\nSELECT * FROM products;',
  'SELECT category_id, name\nFROM (\n  SELECT *, ROW_NUMBER() OVER (PARTITION BY category_id ORDER BY price DESC) AS rn\n  FROM products\n) t\nWHERE rn <= 3;',
);
const others = [
  countJoin,
  topN,
  step('basics/a', '', "SELECT name FROM customers WHERE country = 'IN';"),
  step('basics/b', '', 'SELECT SUM(total) OVER (ORDER BY placed_at) AS running\nFROM orders;'),
  step('basics/c', '', 'SELECT id, RANK() OVER (ORDER BY salary DESC) AS rnk FROM employees;'),
  step('gql/a', '', 'query { users { name } }', 'graphql'),
];

describe('read-and-predict questions', () => {
  it('asks which line is wrong when the starter is one line away from the solution', () => {
    const q = wrongLineQuestion(countJoin)!;
    expect(q.kind).toBe('wrong-line');
    expect(q.choices[q.answer]).toBe('SELECT c.name, COUNT(*)');
    expect(q.choices.length).toBeLessThanOrEqual(4);
    expect(q.code).toContain('COUNT(*)');
    // The fix is in the explanation only (shown behind the gate on the phone).
    expect(q.explain).toContain('COUNT(p.id)');
    expect(q.code).not.toContain('COUNT(p.id)');
    expect(q.showsSolution).toBe(false);
  });

  it('makes no wrong-line question from a starter with TODOs or many changes', () => {
    expect(wrongLineQuestion(topN)).toBeNull();
    expect(
      wrongLineQuestion(step('x/y', 'SELECT 1;\nSELECT 2;', 'SELECT 3;\nSELECT 4;')),
    ).toBeNull();
  });

  it('blanks out the line the learner had to write and offers lines from other steps', () => {
    const q = fillGapQuestion(topN, others)!;
    expect(q.kind).toBe('fill-gap');
    expect(q.showsSolution).toBe(true);
    expect(q.code).toContain('____');
    const right = q.choices[q.answer]!;
    expect(right).toContain('ROW_NUMBER() OVER (PARTITION BY category_id');
    expect(q.code).not.toContain(right);
    expect(q.choices).toHaveLength(4);
    expect(new Set(q.choices).size).toBe(4);
    // Distractors come from the same language only.
    expect(q.choices.some((c) => c.includes('query {'))).toBe(false);
  });

  it('is the same every time (no randomness)', () => {
    expect(fillGapQuestion(topN, others)).toEqual(fillGapQuestion(topN, others));
  });

  it('reads questions.md into groups, questions and answers', () => {
    const md = [
      '# SQL interview questions',
      'Intro.',
      '## Joins',
      '### 1. What is a LEFT JOIN?',
      'All rows from the left.',
      '',
      '### Why COUNT(p.id)?',
      'It ignores NULLs.',
      '## Indexes',
      '### What is a B-tree?',
      'A balanced tree.',
    ].join('\n');
    expect(parseInterviewQuestions(md)).toEqual([
      { group: 'Joins', question: 'What is a LEFT JOIN?', answer: 'All rows from the left.' },
      { group: 'Joins', question: 'Why COUNT(p.id)?', answer: 'It ignores NULLs.' },
      { group: 'Indexes', question: 'What is a B-tree?', answer: 'A balanced tree.' },
    ]);
  });

  it('builds a plugin for the phone without its solutions', () => {
    const plugin: Plugin = {
      manifest: {
        id: 'sql',
        version: '1.0.0',
        format: 1,
        title: 'SQL',
        summary: 'Joins.',
        topics: ['sql'],
        runtime: { kind: 'wasm-sql' },
        offline: true,
        phone: 'read-and-predict',
        dependsOn: [],
        recommends: [],
        lessons: 'lessons/',
        questions: 'questions.md',
        license: 'personal',
      },
      lessons: [
        {
          id: 'joins',
          title: 'Joins',
          order: 1,
          interviewWeight: 3,
          topics: ['sql'],
          project: false,
          steps: [countJoin, topN],
        },
      ],
      files: { 'questions.md': '### What is SQL?\nA language.' },
    };
    const content = phoneContent(plugin);
    expect(content.pluginId).toBe('sql');
    expect(content.questions).toEqual([{ question: 'What is SQL?', answer: 'A language.' }]);
    const s = content.lessons[0]!.steps[0]!;
    expect(s.starter).toContain('COUNT(*)');
    expect(s.predict.map((q) => q.kind)).toContain('wrong-line');
    expect(JSON.stringify(content)).not.toContain('"solution"');
  });
});

describe("the phone's Learn today", () => {
  const catalogue: TodayPluginOutline[] = [
    {
      manifest: {
        id: 'sql',
        title: 'SQL',
        topics: ['sql', 'postgresql'],
        summary: 'Joins.',
        version: '1.0.0',
      },
      lessons: [
        {
          id: 'joins',
          title: 'Joins',
          order: 1,
          interviewWeight: 3,
          topics: ['sql'],
          project: false,
          steps: [
            { key: 'joins/inner', title: 'Inner', minutes: 5 },
            { key: 'joins/left', title: 'Left', minutes: 5 },
          ],
        },
        {
          id: 'windows',
          title: 'Window functions',
          order: 5,
          interviewWeight: 3,
          topics: ['sql'],
          project: false,
          steps: [{ key: 'windows/rank', title: 'Rank', minutes: 6 }],
        },
      ],
    },
    {
      manifest: {
        id: 'graphql',
        title: 'GraphQL',
        topics: ['graphql'],
        summary: 'Queries.',
        version: '1.0.0',
      },
      lessons: [
        {
          id: 'basics',
          title: 'Basics',
          order: 1,
          interviewWeight: 3,
          topics: ['graphql'],
          project: false,
          steps: [{ key: 'basics/what', title: 'What', minutes: 5 }],
        },
      ],
    },
  ];
  const row = (
    pluginId: string,
    stepId: string,
    status: 'PASSED' | 'STARTED',
    extra: Partial<StepProgressView> = {},
  ): StepProgressView => ({
    pluginId,
    stepId,
    status,
    contentHash: 'h',
    attempts: 0,
    hintsUsed: 0,
    solutionSeen: false,
    seconds: 60,
    firstPassedAt: status === 'PASSED' ? '2026-12-23T10:00:00.000Z' : null,
    lastAt: '2026-12-23T10:00:00.000Z',
    ...extra,
  });
  const summary = (over: Partial<LearnSummary> = {}): LearnSummary => ({
    goalMinutes: 20,
    today: { date: '2026-12-24', minutes: 5, steps: 1, goalMet: false },
    streak: { current: 3, freeDaysLeft: 1, metToday: false },
    days: [
      { date: '2026-12-21', minutes: 20, steps: 2, goalMet: true },
      { date: '2026-12-24', minutes: 5, steps: 1, goalMet: false },
    ],
    progress: [
      row('sql', 'joins/inner', 'PASSED'),
      row('sql', 'joins/left', 'STARTED', { lastAt: '2026-12-24T09:00:00.000Z' }),
      row('graphql', 'basics/what', 'PASSED', { hintsUsed: 1 }),
    ],
    installed: null,
    review: [
      {
        pluginId: 'graphql',
        stepId: 'basics/what',
        reason: 'HINT',
        dueAt: '2026-12-24T00:00:00.000Z',
        repetitions: 0,
        intervalDays: 1,
        hasVariant: false,
      },
      {
        pluginId: 'sql',
        stepId: 'joins/inner',
        reason: 'HINT',
        dueAt: '2026-12-30T00:00:00.000Z',
        repetitions: 0,
        intervalDays: 6,
        hasVariant: false,
      },
    ],
    ...over,
  });
  const NOW = new Date('2026-12-24T12:00:00.000Z');

  it('plans the unfinished step, then due review, then the next lessons', () => {
    const t = buildLearnToday({ summary: summary(), catalogue, now: NOW });
    // SQL's next step is the unfinished one, and GraphQL is done: nothing more to add.
    expect(t.routine.items.map((i) => i.kind)).toEqual(['continue', 'review']);
    expect(t.routine.items[0]!.target).toEqual({
      pluginId: 'sql',
      lessonId: 'joins',
      stepId: 'left',
    });
    expect(t.review).toHaveLength(1);
    expect(t.review[0]).toMatchObject({
      pluginId: 'graphql',
      lessonId: 'basics',
      stepId: 'what',
      title: 'GraphQL · What',
    });
  });

  it('counts plugins, first tries and this week', () => {
    const t = buildLearnToday({ summary: summary(), catalogue, now: NOW });
    expect(t.plugins.map((p) => [p.pluginId, p.done, p.total])).toEqual([
      ['sql', 1, 3],
      ['graphql', 1, 1],
    ]);
    expect(t.plugins[0]!.next).toEqual({ pluginId: 'sql', lessonId: 'joins', stepId: 'left' });
    expect(t.totals).toEqual({
      stepsDone: 2,
      stepsTotal: 4,
      firstTryPercent: 50,
      minutesThisWeek: 25,
    });
  });

  it('plans only installed plugins', () => {
    const t = buildLearnToday({
      summary: summary({ installed: [{ pluginId: 'sql', version: '1.0.0', installedAt: '' }] }),
      catalogue,
      now: NOW,
    });
    expect(t.plugins.map((p) => p.pluginId)).toEqual(['sql']);
    expect(t.review).toHaveLength(0);
  });

  it('adds the next lessons while minutes are left', () => {
    const t = buildLearnToday({
      summary: summary({ progress: [], review: [] }),
      catalogue,
      now: NOW,
    });
    expect(t.routine.items.map((i) => [i.kind, i.key])).toEqual([
      ['next', 'sql/joins/inner'],
      ['next', 'graphql/basics/what'],
    ]);
  });

  it('gives readiness for the next interview and plans its lessons', () => {
    const t = buildLearnToday({
      summary: summary({
        progress: [],
        review: [],
        today: { date: '2026-12-24', minutes: 0, steps: 0, goalMet: false },
      }),
      catalogue,
      goal: { label: 'Gravity interview · 28 Dec', skills: ['PostgreSQL', 'Kafka'] },
      now: NOW,
    });
    expect(t.goal.kind).toBe('interview');
    expect(t.goal.readiness).toEqual([
      { skill: 'PostgreSQL', percent: 0, covered: true },
      { skill: 'Kafka', percent: 0, covered: false },
    ]);
    expect(t.routine.items[0]!.kind).toBe('interview');
  });
});
