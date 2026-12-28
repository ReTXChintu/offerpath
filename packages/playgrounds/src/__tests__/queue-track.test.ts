import { INITIAL_REVIEW_STATE } from '@offerpath/shared';
import { describe, expect, it } from 'vitest';

import type { PathPlugin } from '../loop/path';
import {
  gradeCard,
  gradeChoice,
  gradePreview,
  inDays,
  orderQueue,
  queueView,
  sourceOf,
  type ReviewCardView,
} from '../loop/queue';
import { firstReview } from '../loop/review';
import {
  buildTrack,
  nextTrackItem,
  trackIndex,
  trackReadiness,
  type TrackPrep,
} from '../loop/track';

const NOW = new Date('2026-12-28T10:00:00.000Z');
const DAY = 86_400_000;

const card = (
  id: string,
  dueInDays: number,
  extra: Partial<ReviewCardView> & { prepId?: string } = {},
): ReviewCardView => ({
  id,
  source: extra.source ?? 'prep',
  pluginId: '@prep',
  stepId: id,
  reason: 'LOW_SCORE',
  dueAt: new Date(NOW.getTime() + dueInDays * DAY).toISOString(),
  easeFactor: 2.5,
  repetitions: 1,
  intervalDays: 1,
  lapses: 0,
  hasVariant: false,
  card: {
    title: id,
    prompt: `Q ${id}`,
    sourceLabel: 'From the prep',
    prepId: extra.prepId ?? null,
  },
  createdAt: NOW.toISOString(),
});

describe('the review queue', () => {
  it('reads a source from the row, or from the pluginId of older rows', () => {
    expect(sourceOf('sql')).toBe('plugin');
    expect(sourceOf('@mock')).toBe('mock');
    expect(sourceOf('@recall', 'recall')).toBe('recall');
    expect(sourceOf('@nope')).toBe('plugin');
  });

  it('spaces a card with SM-2: missed tomorrow, almost and got it further out', () => {
    const start = firstReview(NOW);
    expect(start.intervalDays).toBe(1);
    const missed = gradeCard(start, 'missed', NOW);
    expect(missed.intervalDays).toBe(1);
    expect(missed.lapses).toBe(1);
    expect(missed.repetitions).toBe(0);
    const got = gradeCard(start, 'got-it', NOW);
    expect(got.intervalDays).toBe(6);
    expect(got.dueAt.getTime()).toBe(NOW.getTime() + 6 * DAY);
    const almost = gradeCard(start, 'almost', NOW);
    expect(almost.intervalDays).toBe(6);
    expect(almost.easeFactor).toBeLessThan(got.easeFactor);
    // Clean reviews take it out of the queue.
    let s = { ...start, graduated: false };
    for (let i = 0; i < 3; i++) s = gradeCard(s, 'got-it', NOW);
    expect(s.graduated).toBe(true);
  });

  it('shows on each button when the card comes back', () => {
    expect(gradePreview(INITIAL_REVIEW_STATE, NOW)).toEqual({
      missed: 1,
      almost: 1,
      'got-it': 1,
    });
    expect(gradePreview(firstReview(NOW), NOW)['got-it']).toBe(6);
    expect(inDays(1)).toBe('tomorrow');
    expect(inDays(6)).toBe('in 6 days');
  });

  it('grades a recall card with choices by itself', () => {
    const c = { title: 't', prompt: 'p', sourceLabel: 's', options: ['a', 'b'], correctIndex: 1 };
    expect(gradeChoice(c, 1)).toBe('got-it');
    expect(gradeChoice(c, 0)).toBe('missed');
    expect(gradeChoice(null, 0)).toBe('missed');
  });

  it("puts due cards first, an upcoming interview's first among them", () => {
    const cards = [
      card('later', 3),
      card('due-old', -2),
      card('due-interview', -1, { prepId: 'gravity' }),
      card('due-now', 0),
    ];
    expect(orderQueue(cards, ['gravity'], NOW).map((c) => c.id)).toEqual([
      'due-interview',
      'due-old',
      'due-now',
      'later',
    ]);
    const view = queueView([...cards, card('mock', -1, { source: 'mock' })], ['gravity'], NOW);
    expect(view.due).toBe(4);
    expect(view.bySource.prep).toBe(3);
    expect(view.bySource.mock).toBe(1);
    expect(view.bySource.plugin).toBe(0);
  });
});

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
    manifest: { id: 'sql', title: 'SQL', topics: ['sql', 'postgresql'] },
    lessons: [
      lesson('basics', 'Basics', 1, 2, ['select']),
      lesson('joins', 'Joins', 2, 3, ['inner-join', 'left-join']),
      lesson('windows', 'Window functions', 5, 3, ['ranking', 'lag-lead']),
      lesson('indexes', 'Indexes', 9, 3, ['explain']),
      lesson('round', 'Interview round', 13, 3, ['round'], true),
    ],
  },
  {
    manifest: { id: 'graphql', title: 'GraphQL', topics: ['graphql'] },
    lessons: [lesson('basics', 'Basics', 1, 3, ['first-query', 'fragments'])],
  },
];

const prep: TrackPrep = {
  id: 'gravity',
  company: 'Gravity',
  role: 'Backend developer',
  scheduledAt: '2026-12-30T10:00:00.000Z',
  technologies: ['PostgreSQL', 'GraphQL', 'Kubernetes'],
  lessons: [
    { id: 'l1', order: 1, topic: 'Window functions', learnedAt: null, status: 'PENDING' },
    { id: 'l2', order: 2, topic: 'Cache stampede', learnedAt: null, status: 'READY' },
    { id: 'l3', order: 3, topic: 'Event sourcing', learnedAt: '2026-12-27', status: 'READY' },
  ],
};

describe('learn tracks', () => {
  const none = () => false;
  const installed = new Set(['sql', 'graphql']);

  it("turns Learn first into plugin lessons, keeping the prep's lessons no plugin teaches", () => {
    const track = buildTrack({ prep, plugins, installed, isPassed: none });
    expect(track.label).toBe('Gravity interview');
    expect(track.items.map((i) => i.key)).toEqual([
      'sql/windows',
      'prep/l2',
      'prep/l3',
      // PostgreSQL is the whole SQL plugin: its most asked-about lessons, not the project.
      'sql/joins',
      'sql/indexes',
      'graphql/basics',
    ]);
    const windows = track.items[0]!;
    expect(windows).toMatchObject({ kind: 'plugin', prepLessonIds: ['l1'], total: 2 });
    expect(track.items[2]).toMatchObject({ kind: 'prep', state: 'done' });
    expect(track.uncovered).toEqual(['Kubernetes']);
    expect(track.total).toBe(6);
    expect(track.done).toBe(1);
  });

  it('goes up when a lesson is passed, and so does the readiness', () => {
    const before = buildTrack({ prep, plugins, installed, isPassed: none });
    const passed = (pluginId: string, key: string) =>
      pluginId === 'sql' && key.startsWith('windows/');
    const after = buildTrack({ prep, plugins, installed, isPassed: passed });
    expect(after.items[0]!.state).toBe('done');
    expect(after.done).toBe(before.done + 1);
    expect(after.percent).toBeGreaterThan(before.percent);
    expect(before.percent).toBe(17); // 1 of 6 lessons
    expect(after.percent).toBe(33);
    expect(trackReadiness(40, after)).toBeGreaterThan(trackReadiness(40, before)!);
    expect(trackReadiness(40, after)).toBe(37);
  });

  it('counts a half-done lesson by its steps', () => {
    const half = (_pluginId: string, key: string) => key === 'windows/ranking';
    const track = buildTrack({ prep, plugins, installed, isPassed: half });
    expect(track.items[0]).toMatchObject({
      state: 'started',
      done: 1,
      nextStepKey: 'windows/lag-lead',
    });
    expect(nextTrackItem(track)?.key).toBe('sql/windows');
  });

  it('readiness: questions and track half each, or whichever exists', () => {
    expect(trackReadiness(null, null)).toBeNull();
    expect(trackReadiness(60, null)).toBe(60);
    expect(trackReadiness(null, { total: 3, percent: 50 })).toBe(50);
    expect(trackReadiness(60, { total: 0, percent: 0 })).toBe(60);
    expect(trackReadiness(60, { total: 3, percent: 100 })).toBe(80);
  });

  it('says which interview each lesson helps', () => {
    const other: TrackPrep = {
      ...prep,
      id: 'acme',
      company: 'Acme',
      scheduledAt: '2026-12-29T10:00:00.000Z',
      technologies: ['SQL'],
      lessons: [],
    };
    const index = trackIndex([
      buildTrack({ prep, plugins, installed, isPassed: none }),
      buildTrack({ prep: other, plugins, installed, isPassed: none }),
    ]);
    expect(index.get('sql/joins')!.map((x) => x.label)).toEqual([
      'Acme interview',
      'Gravity interview',
    ]);
    expect(index.get('graphql/basics')!.map((x) => x.prepId)).toEqual(['gravity']);
    expect(index.has('sql/basics')).toBe(false);
  });
});
