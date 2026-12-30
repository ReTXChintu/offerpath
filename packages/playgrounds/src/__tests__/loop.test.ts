import { describe, expect, it } from 'vitest';

import {
  buildGoalPath,
  matchSkill,
  normalizeSkill,
  skillReadiness,
  type PathPlugin,
} from '../loop/path';
import { firstReview, nextReview, reviewReason } from '../loop/review';
import { buildRoutine } from '../loop/routine';

const NOW = new Date('2026-12-24T18:00:00.000Z');
const DAY = 86_400_000;
const clean = { failedRuns: 0, hints: 0, solution: false };

describe('review', () => {
  it('takes a step that was hard', () => {
    expect(reviewReason(clean)).toBeNull();
    expect(reviewReason({ ...clean, failedRuns: 2 })).toBeNull();
    expect(reviewReason({ ...clean, failedRuns: 3 })).toBe('FAILED');
    expect(reviewReason({ ...clean, hints: 1 })).toBe('HINT');
    expect(reviewReason({ ...clean, hints: 1, solution: true })).toBe('SOLUTION');
  });

  it('comes back tomorrow, then further apart, and leaves after clean reviews', () => {
    let s = firstReview(NOW);
    expect(s.dueAt.getTime() - NOW.getTime()).toBe(DAY);
    const gaps: number[] = [];
    let at = s.dueAt;
    while (!s.graduated) {
      s = nextReview(s, clean, true, at);
      gaps.push(s.intervalDays);
      at = s.dueAt;
    }
    expect(gaps[0]).toBe(6);
    expect(gaps[1]).toBeGreaterThan(gaps[0]!);
    expect(gaps.length).toBe(3);
  });

  it('starts again when a review needs the solution', () => {
    const s = nextReview(firstReview(NOW), { ...clean, solution: true }, true, NOW);
    expect(s).toMatchObject({ repetitions: 0, intervalDays: 1, graduated: false });
  });
});

describe('routine', () => {
  const c = (key: string, minutes: number) => ({ key, title: key, minutes, target: key });

  it('fills the goal in order and stops when the minutes are used', () => {
    const { items, minutes } = buildRoutine({
      goalMinutes: 20,
      mission: c('mission', 5),
      unfinished: c('sql/windows/ranking', 4),
      reviews: [c('graphql/basics/fragments', 2), c('sql/joins/left-join', 2)],
      interview: [c('sql/indexes/explain-basics', 5), c('sql/indexes/composite-index', 5)],
      next: [c('graphql/errors/graphql-error', 5)],
    });
    expect(items.map((i) => i.kind)).toEqual([
      'mission',
      'continue',
      'review',
      'interview',
      'interview',
    ]);
    expect(items[2]).toMatchObject({ minutes: 4, detail: '2 weak spots due today' });
    expect(minutes).toBe(23);
  });

  it('plans only what is left of today', () => {
    const { items } = buildRoutine({
      goalMinutes: 20,
      doneMinutes: 18,
      next: [c('a', 5), c('b', 5)],
    });
    expect(items.map((i) => i.key)).toEqual(['a']);
  });

  it('always lists lessons the user added, after due review and before the rest', () => {
    const { items } = buildRoutine({
      goalMinutes: 10,
      doneMinutes: 10,
      reviews: [c('r', 2)],
      added: [c('sql/windows/latest', 5)],
      interview: [c('i', 5)],
    });
    expect(items.map((i) => i.kind)).toEqual(['review', 'added']);
  });

  it('does not repeat a step', () => {
    const { items } = buildRoutine({
      goalMinutes: 60,
      unfinished: c('x', 4),
      next: [c('x', 4), c('y', 4)],
    });
    expect(items.map((i) => i.key)).toEqual(['x', 'y']);
  });
});

/** Two plugins shaped like the built-ins (lesson weights as the converters set them). */
const lesson = (
  id: string,
  title: string,
  order: number,
  weight: number,
  steps: string[],
  project = false,
) => ({
  id,
  title,
  order,
  interviewWeight: weight,
  topics: [],
  project,
  steps: steps.map((s) => ({ key: `${id}/${s}`, title: s.replace(/-/g, ' '), minutes: 4 })),
});
const plugins: PathPlugin[] = [
  {
    manifest: { id: 'sql', title: 'SQL (PostgreSQL)', topics: ['sql', 'postgresql', 'postgres'] },
    lessons: [
      lesson('basics', 'Basics', 1, 2, ['select-basics', 'null-logic']),
      lesson('joins', 'Joins', 2, 3, ['inner-join', 'left-join']),
      lesson('windows', 'Window functions', 5, 3, ['window-basics', 'ranking', 'lag-lead']),
      lesson('indexes', 'Indexes and performance', 9, 3, ['explain-basics']),
      lesson('transactions', 'Transactions', 10, 3, ['transactions']),
      lesson('compare', 'Compare', 12, 1, ['postgres-vs-mysql']),
      lesson('interview-round', 'Interview round', 13, 2, ['round-duplicates'], true),
    ],
  },
  {
    manifest: { id: 'graphql', title: 'GraphQL', topics: ['graphql', 'apollo'] },
    lessons: [
      lesson('basics', 'Basics', 1, 3, ['first-query', 'fragments']),
      lesson('final-project', 'Final project', 8, 2, ['final-jobs-board'], true),
    ],
  },
];

describe('path by goal', () => {
  const none = () => false;

  it('normalizes skill names', () => {
    expect(normalizeSkill('Next.js')).toBe('nextjs');
    expect(normalizeSkill('Postgres')).toBe('postgresql');
    expect(normalizeSkill('GraphQL (Apollo)')).toBe('graphql');
  });

  it('matches a whole plugin by topic, or single lessons by title', () => {
    expect(matchSkill('PostgreSQL', plugins)[0]).toMatchObject({ pluginId: 'sql' });
    expect(matchSkill('PostgreSQL', plugins)[0]!.lessonIds.length).toBe(7);
    const windows = matchSkill('window functions', plugins);
    expect(windows).toEqual([
      { skill: 'window functions', pluginId: 'sql', lessonIds: ['windows'] },
    ]);
    expect(matchSkill('Kubernetes', plugins)).toEqual([]);
    // A plugin topic plus more words: the lessons those words name.
    expect(matchSkill('GraphQL fragments', plugins)).toEqual([
      { skill: 'GraphQL fragments', pluginId: 'graphql', lessonIds: ['basics'] },
    ]);
    expect(matchSkill('GraphQL', plugins)[0]!.lessonIds).toEqual(['basics', 'final-project']);
  });

  it('leaves a skill alone when it names a topic but is about something else (notFor)', () => {
    const css = {
      manifest: { id: 'css', title: 'CSS', topics: ['css', 'flexbox'], notFor: ['tailwind'] },
      lessons: [{ id: 'flexbox', title: 'Flexbox', order: 1, minutes: 10, topics: [], steps: [] }],
    } as unknown as (typeof plugins)[number];
    expect(matchSkill('CSS', [css])).toMatchObject([{ pluginId: 'css' }]);
    expect(matchSkill('HTML/CSS', [css])).toMatchObject([{ pluginId: 'css' }]);
    expect(matchSkill('Flexbox', [css])).toMatchObject([{ pluginId: 'css' }]);
    // Tailwind CSS is its own subject: an interview prep keeps its own lesson for it.
    expect(matchSkill('Tailwind CSS', [css])).toEqual([]);
  });

  it('groups the goal into stages and names what no plugin covers', () => {
    const passed = (pluginId: string, key: string) =>
      pluginId === 'sql' && key.startsWith('basics/');
    const path = buildGoalPath(
      ['SQL', 'GraphQL', 'AWS'],
      plugins,
      new Set(['sql', 'graphql']),
      passed,
    );
    const stage = (id: string) => path.stages.find((s) => s.id === id)!;
    expect(stage('foundations').items.map((i) => i.lessonId)).toEqual(['basics']);
    expect(stage('core').items).toHaveLength(3);
    expect(stage('core').items.every((i) => i.state !== 'done')).toBe(true);
    expect(stage('stretch').items.map((i) => i.lessonId)).toEqual(
      expect.arrayContaining(['interview-round', 'final-project']),
    );
    expect(path.uncovered).toEqual(['AWS']);
  });

  it('measures readiness by the steps passed', () => {
    const r = skillReadiness('window functions', plugins, (_p, key) => key === 'windows/ranking');
    expect(r).toEqual({ skill: 'window functions', percent: 33, covered: true });
    expect(skillReadiness('AWS', plugins, none)).toEqual({
      skill: 'AWS',
      percent: 0,
      covered: false,
    });
  });
});
