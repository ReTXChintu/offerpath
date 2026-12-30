import { describe, expect, it } from 'vitest';

import { focusSteps, pickFocus, type LearnFocus } from '../loop/focus';
import type { PathPlugin } from '../loop/path';
import { buildRoutine } from '../loop/routine';

const plugin = (id: string, lessons = 2): PathPlugin => ({
  manifest: { id, title: id.toUpperCase(), topics: [id] },
  lessons: Array.from({ length: lessons }, (_, i) => ({
    id: `l${i + 1}`,
    title: `Lesson ${i + 1}`,
    order: i + 1,
    interviewWeight: 1,
    topics: [],
    project: false,
    steps: [
      { key: `l${i + 1}/a`, title: 'A', minutes: 6 },
      { key: `l${i + 1}/b`, title: 'B', minutes: 6 },
    ],
  })),
});
const plugins = ['aws', 'sql', 'python', 'graphql'].map((id) => plugin(id));
const gap = (pluginId: string, jobs: number, lessonId: string | null = null): LearnFocus => ({
  skill: pluginId,
  jobs,
  pluginId,
  lessonId,
});
const gaps = [gap('aws', 74), gap('sql', 57), gap('python', 46), gap('graphql', 36)];
const none = () => false;
const day = (n: number) => new Date(Date.UTC(2026, 11, 30 + n)).toISOString().slice(0, 10);

describe('pickFocus', () => {
  it('lets the three most wanted skills take turns, a day each', () => {
    const days = [0, 1, 2, 3].map((n) => pickFocus(gaps, plugins, none, day(n))!.pluginId);
    expect(new Set(days.slice(0, 3))).toEqual(new Set(['aws', 'sql', 'python']));
    expect(days[3]).toBe(days[0]);
  });

  it('moves on when a skill is learned', () => {
    const days = [0, 1, 2].map(
      (n) => pickFocus(gaps, plugins, (id) => id === 'aws', day(n))!.pluginId,
    );
    expect(new Set(days)).toEqual(new Set(['sql', 'python', 'graphql']));
    expect(pickFocus(gaps, plugins, () => true, day(0))).toBeNull();
  });

  it('counts two names of one plugin once, and ignores a single job', () => {
    const twice = [gap('sql', 57), { ...gap('sql', 30), skill: 'PostgreSQL' }, gap('aws', 1)];
    expect([0, 1].map((n) => pickFocus(twice, plugins, none, day(n))!.skill)).toEqual([
      'sql',
      'sql',
    ]);
  });
});

describe('focusSteps', () => {
  it('goes on where the user stopped, in one lesson or the whole plugin', () => {
    const passed = (_: string, key: string) => key === 'l1/a';
    expect(focusSteps(gap('aws', 5), plugins, passed).map((s) => [s.stepKey, s.index])).toEqual([
      ['l1/b', 2],
      ['l2/a', 1],
      ['l2/b', 2],
    ]);
    expect(focusSteps(gap('aws', 5, 'l2'), plugins, none).map((s) => s.stepKey)).toEqual([
      'l2/a',
      'l2/b',
    ]);
    expect(focusSteps(gap('rust', 5), plugins, none)).toEqual([]);
  });
});

describe('a day with a skill to learn', () => {
  const c = (key: string, minutes: number) => ({ key, title: key, minutes, target: key });
  const focus = [c('aws/1', 8), c('aws/2', 8), c('aws/3', 8), c('aws/4', 8)];

  it('is about that skill, with the mission as an uncounted extra', () => {
    const r = buildRoutine({
      goalMinutes: 20,
      mission: c('mission', 12),
      focus,
      next: [c('git/1', 5)],
    });
    expect(r.items.map((i) => [i.kind, i.key, i.extra ?? false])).toEqual([
      ['focus', 'aws/1', false],
      ['focus', 'aws/2', false],
      ['focus', 'aws/3', false],
      ['mission', 'mission', true],
    ]);
    expect(r.minutes).toBe(24);
  });

  it('keeps one step of it after the reviews, and an interview comes before it', () => {
    const r = buildRoutine({
      goalMinutes: 20,
      unfinished: c('sql/2', 10),
      interview: [c('node/1', 12)],
      focus,
    });
    expect(r.items.map((i) => i.key)).toEqual(['sql/2', 'node/1', 'aws/1']);
  });

  it('goes back to the mission once the goal is met', () => {
    const r = buildRoutine({ goalMinutes: 20, doneMinutes: 20, mission: c('m', 12), focus });
    expect(r.items.map((i) => i.key)).toEqual(['m']);
  });
});
