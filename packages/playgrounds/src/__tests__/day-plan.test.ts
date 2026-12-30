import { describe, expect, it } from 'vitest';

import {
  backDay,
  buildDayPlan,
  currentDayStep,
  EMPTY_DAY_PROGRESS,
  moveDay,
  nextDayStep,
  pauseDay,
  readDayProgress,
  startDay,
  type DayPlanInput,
} from '../loop/day-plan';
import type { RoutineItem } from '../loop/routine';
import type { StepTarget } from '../loop/today';

const T = (stepId: string): StepTarget => ({ pluginId: 'sql', lessonId: 'joins', stepId });
const now = new Date('2026-12-24T04:10:00Z'); // 09:40 in Kolkata
const tz = 'Asia/Kolkata';

const learn: RoutineItem<StepTarget>[] = [
  {
    kind: 'mission',
    key: 'missions/a',
    title: 'SpendLog double payment',
    minutes: 12,
    target: T('m'),
  },
  { kind: 'review', key: 'review:x', title: 'SQL · Joins', minutes: 4, target: T('r') },
  { kind: 'continue', key: 'sql/b', title: 'SQL · Joins, step 2 of 4', minutes: 6, target: T('b') },
  { kind: 'next', key: 'sql/c', title: 'SQL · Indexes, step 1 of 3', minutes: 6, target: T('c') },
  {
    kind: 'next',
    key: 'gql/d',
    title: 'GraphQL · Schemas, step 1 of 5',
    minutes: 6,
    target: T('d'),
  },
];

const zorba = {
  applicationId: 'z',
  company: 'Zorba',
  title: 'Engineer',
  kind: 'ASSESSMENT' as const,
  dueAt: '2027-01-04T18:29:00Z',
};

const base: DayPlanInput = {
  todos: [
    {
      applicationId: 'a1',
      company: 'Razorpay',
      title: 'Engineer',
      action: 'APPROVE',
      questions: 0,
    },
    { applicationId: 'a2', company: 'Zeta', title: 'Backend', action: 'APPROVE', questions: 0 },
    { applicationId: 'a3', company: 'Freshworks', title: 'Dev', action: 'ANSWER', questions: 1 },
  ],
  reviews: Array.from({ length: 6 }, (_, i) => ({ ...T(`r${i}`), title: `SQL · Card ${i}` })),
  interview: {
    prepId: 'p1',
    company: 'Gravity',
    role: 'Full Stack Developer',
    scheduledAt: '2026-12-24T10:30:00Z', // 16:00 in Kolkata
    questions: [
      { id: 'q1', topic: 'Caching design', question: 'Design a cache', score: 5, answeredAt: 'x' },
      {
        id: 'q2',
        topic: 'Why switch',
        question: 'Why are you switching?',
        score: 6,
        answeredAt: 'x',
      },
      { id: 'q3', topic: 'Strong', question: 'Fine', score: 9, answeredAt: 'x' },
      { id: 'q4', topic: 'SQL indexes', question: 'Indexes?', score: 6, answeredAt: 'x' },
      { id: 'q5', topic: 'Not yet', question: 'Not answered', score: null, answeredAt: null },
      { id: 'q6', topic: 'Weak but more', question: 'Another', score: 3, answeredAt: 'x' },
    ],
  },
  learn,
  now,
  timeZone: tz,
};

describe('buildDayPlan', () => {
  it('plans needs you, review, weak answers, then Learn, in about 35 minutes', () => {
    const plan = buildDayPlan(base);
    expect(plan.steps.map((s) => s.id)).toEqual(['needs-you', 'review', 'interview', 'learn']);
    expect(plan.steps[0]!.detail).toBe('2 jobs to approve · 1 form question');
    expect(plan.steps[0]!.minutes).toBe(3);
    expect(plan.steps[1]!.minutes).toBe(6);
    // Lowest scores first, three at most, five minutes each.
    expect(plan.steps[2]!.title).toBe('Gravity: 3 weak answers');
    expect(plan.steps[2]!.items.map((i) => i.key)).toEqual(['q6', 'q1', 'q2']);
    expect(plan.steps[2]!.minutes).toBe(15);
    // 35 - 24 = 11 left: the mission (12 min) alone fills it.
    expect(plan.steps[3]!.items.map((i) => i.key)).toEqual(['missions/a']);
    expect(plan.minutes).toBe(36);
    expect(plan.budget).toBe(35);
  });

  it('never puts the Learn card’s review item in Learn (Review has the cards)', () => {
    const plan = buildDayPlan({ ...base, todos: [], reviews: [], interview: null });
    const keys = plan.steps.find((s) => s.id === 'learn')!.items.map((i) => i.key);
    expect(keys).not.toContain('review:x');
    expect(keys).toEqual(['missions/a', 'sql/b', 'sql/c', 'gql/d']);
  });

  it('links approvals one by one, never approving anything itself', () => {
    const step = buildDayPlan(base).steps[0]!;
    expect(step.target).toEqual({ kind: 'review-queue' });
    expect(step.items.map((i) => i.target)).toEqual([
      { kind: 'application', applicationId: 'a1' },
      { kind: 'application', applicationId: 'a2' },
      { kind: 'application', applicationId: 'a3' },
    ]);
  });

  it('says the most pressing fact in the heading', () => {
    expect(buildDayPlan(base).heading).toBe('Interview today at 16:00');
    expect(buildDayPlan(base).note).toBe('The Gravity interview is at 16:00.');
    expect(buildDayPlan({ ...base, interview: null }).heading).toBe('3 things need you');
    const one = { ...base, interview: null, todos: base.todos.slice(0, 1) };
    expect(buildDayPlan(one).heading).toBe('1 thing needs you');
    const tomorrow = { ...base, todos: [], now: new Date('2026-12-23T04:00:00Z') };
    expect(buildDayPlan(tomorrow).heading).toBe('Interview tomorrow at 16:00');
    const quiet = { ...base, todos: [], interview: null };
    expect(buildDayPlan(quiet).heading).toBe('2 things to do today');
    const empty = { ...quiet, reviews: [], learn: [] };
    expect(buildDayPlan(empty)).toMatchObject({ heading: 'Nothing planned for today', steps: [] });
  });

  it('asks unanswered questions when no answer is weak, and drops a past interview', () => {
    const strong = {
      ...base,
      interview: {
        ...base.interview!,
        questions: base.interview!.questions.map((q) => (q.answeredAt ? { ...q, score: 8 } : q)),
      },
    };
    const step = buildDayPlan(strong).steps.find((s) => s.id === 'interview')!;
    expect(step.title).toBe('Gravity: 1 question to answer');
    expect(step.items[0]!.detail).toBe('Not answered yet');
    const past = { ...base, now: new Date('2026-12-24T12:00:00Z') };
    expect(buildDayPlan(past).steps.map((s) => s.id)).not.toContain('interview');
  });

  it('gives Learn at least 10 minutes on a full day', () => {
    const busy = {
      ...base,
      reviews: Array.from({ length: 20 }, (_, i) => ({ ...T(`r${i}`), title: `Card ${i}` })),
    };
    const plan = buildDayPlan(busy);
    expect(plan.steps[1]!.items).toHaveLength(8);
    const learnStep = plan.steps.find((s) => s.id === 'learn')!;
    expect(learnStep.minutes).toBeGreaterThanOrEqual(10);
  });
});

describe('playing the day', () => {
  const plan = buildDayPlan(base);

  it('starts at the first step, moves on, skips, and finishes', () => {
    let p = startDay(plan, EMPTY_DAY_PROGRESS);
    expect(p.current).toBe('needs-you');
    p = moveDay(plan, p, 'done');
    expect(p.current).toBe('review');
    p = moveDay(plan, p, 'skip');
    expect(p).toMatchObject({ current: 'interview', done: ['needs-you'], skipped: ['review'] });
    p = moveDay(plan, p, 'done');
    p = moveDay(plan, p, 'done');
    expect(p).toMatchObject({ current: null, finished: true });
  });

  it('pauses and resumes where it stopped, later the same day', () => {
    let p = moveDay(plan, startDay(plan, EMPTY_DAY_PROGRESS), 'done');
    p = pauseDay(p);
    expect(p.current).toBeNull();
    expect(nextDayStep(plan, p)).toBe('review');
    const stored = readDayProgress(JSON.parse(JSON.stringify(p)));
    expect(startDay(plan, stored).current).toBe('review');
  });

  it('goes back one step, undoing it', () => {
    let p = moveDay(plan, startDay(plan, EMPTY_DAY_PROGRESS), 'skip');
    p = backDay(plan, p);
    expect(p).toMatchObject({ current: 'needs-you', skipped: [] });
  });

  it('passes over a step that left the plan (approvals handled elsewhere)', () => {
    const later = buildDayPlan({ ...base, todos: [] });
    const p = { ...EMPTY_DAY_PROGRESS, current: 'needs-you' as const };
    expect(currentDayStep(later, p)?.id).toBe('review');
  });

  it('reads stored progress safely', () => {
    expect(readDayProgress(null)).toEqual(EMPTY_DAY_PROGRESS);
    expect(readDayProgress({ done: ['review', 'nope'], current: 'bad', finished: 'yes' })).toEqual({
      done: ['review'],
      skipped: [],
      current: null,
      finished: false,
    });
  });
});

describe('employers waiting', () => {
  it('come first in "Needs you", with their deadline', () => {
    const plan = buildDayPlan({ ...base, interview: null, employers: [zorba] });
    expect(plan.heading).toBe('4 things need you');
    expect(plan.note).toBe('Zorba wants an answer by Mon 4 Jan.');
    const step = plan.steps[0]!;
    expect(step.detail).toBe('1 employer waiting · 2 jobs to approve · 1 form question');
    expect(step.items[0]).toEqual({
      key: 'employer:z',
      title: 'Zorba · Engineer',
      detail: 'A test or task · due Mon 4 Jan',
      target: { kind: 'application', applicationId: 'z' },
    });
    expect(step.target).toEqual({ kind: 'review-queue' });
  });

  it('open their own application when nothing else needs the user', () => {
    const plan = buildDayPlan({ ...base, todos: [], interview: null, employers: [zorba] });
    expect(plan.heading).toBe('1 thing needs you');
    expect(plan.steps[0]!.target).toEqual({ kind: 'application', applicationId: 'z' });
  });
});
