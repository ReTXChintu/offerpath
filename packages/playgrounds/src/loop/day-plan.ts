import type { RoutineItem } from './routine';
import type { StepTarget } from './today';

/**
 * "Start my day" (the redesign's change 1): one plan of about 35 minutes,
 * played like a list the user can pause. Four steps, always in this order,
 * and only the ones that have something in them:
 *
 * 1. **Needs you**: employers waiting for an answer, then applications waiting for an approval, an answer or a
 *    manual step. The plan only links to them; each one is approved on its
 *    own page (approval gating is never done in bulk).
 * 2. **Review**: the review cards due today.
 * 3. **The next interview's weak answers**: its prep questions answered
 *    below 7/10, lowest first (or, with none, questions not answered yet).
 * 4. **Learn**: the routine from Today's Learn card (the mission, the step
 *    left unfinished, the next lessons), filling what is left of the time.
 *
 * Pure, so the API (for the phone), the desktop and the web app plan the
 * same day. The user's place in it is a `DayProgress` (below).
 */

export type DayStepId = 'needs-you' | 'review' | 'interview' | 'learn';

/** What a step or one of its items opens. Each surface maps it to its own page. */
export type DayTarget =
  | { kind: 'review-queue' }
  | { kind: 'application'; applicationId: string }
  | ({ kind: 'learn-step' } & StepTarget)
  | { kind: 'prep'; prepId: string; questionId?: string };

export interface DayItem {
  key: string;
  title: string;
  /** "Ready to approve", "5/10", "12 min". */
  detail?: string;
  /** A prep answer's score (0-10), for the interview step. */
  score?: number | null;
  minutes?: number;
  target: DayTarget;
}

export interface DayStep {
  id: DayStepId;
  /** "Needs you", "Review", "Gravity: 3 weak answers", "Learn: Joins". */
  title: string;
  /** One line under the title. */
  detail: string;
  minutes: number;
  items: DayItem[];
  /** What the step's main button opens. */
  target: DayTarget;
}

export interface DayPlan {
  /** The plain heading of Today: "Interview today at 16:00", "3 things need you". */
  heading: string;
  /** One line under the plan's title, or null. */
  note: string | null;
  /** About how long the plan takes. */
  minutes: number;
  /** The length the plan aims for. */
  budget: number;
  steps: DayStep[];
}

export interface DayHuntTodo {
  applicationId: string;
  company: string;
  title: string;
  action: 'APPROVE' | 'ANSWER' | 'ACT';
  questions: number;
}

/** An employer who asked for something and still waits ("Employers waiting for you"). */
export interface DayEmployer {
  applicationId: string;
  company: string;
  title: string;
  kind: 'QUESTION' | 'ASSESSMENT' | 'INTERVIEW' | 'OFFER';
  /** ISO, or null when they gave no deadline. */
  dueAt: string | null;
}

export interface DayReviewCard extends StepTarget {
  title: string;
}

export interface DayPrepQuestion {
  id: string;
  topic: string;
  question: string;
  /** 0-10, null until graded. */
  score: number | null;
  answeredAt: string | null;
}

export interface DayInterview {
  prepId: string;
  company: string | null;
  role: string | null;
  scheduledAt: string;
  questions: DayPrepQuestion[];
}

export interface DayPlanInput {
  todos: DayHuntTodo[];
  /** Waiting employers, most urgent first. */
  employers?: DayEmployer[];
  reviews: DayReviewCard[];
  /** The next interview with a prep, or null. */
  interview: DayInterview | null;
  /** Today's Learn routine (`buildRoutine`); its review item is left out (step 2 has them). */
  learn: RoutineItem<StepTarget>[];
  now: Date;
  /** The zone times and "today" are told in (default: the runtime's). */
  timeZone?: string;
  /** The plan's length (default 35 minutes). */
  budgetMinutes?: number;
}

export const DAY_BUDGET_MINUTES = 35;
/** An answer below this is weak. */
export const WEAK_SCORE = 7;
/** Minutes per weak answer to answer again. */
export const MINUTES_PER_ANSWER = 5;
const MAX_ANSWERS = 3;
const MAX_REVIEW_CARDS = 8;
const MIN_LEARN_MINUTES = 10;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function timeOf(iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  }).format(new Date(iso));
}

/** YYYY-MM-DD of a moment in a zone. */
export function dayKeyIn(date: Date, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone,
  }).format(date);
}

function dayDiff(a: string, b: string): number {
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
}

/** "SQL · Joins, step 2 of 4" → "Joins". */
function shortLesson(title: string): string {
  const afterPlugin = title.includes(' · ') ? title.slice(title.indexOf(' · ') + 3) : title;
  return afterPlugin.replace(/,\s*step \d+ of \d+$/i, '').trim() || title;
}

const EMPLOYER_LABEL: Record<DayEmployer['kind'], string> = {
  QUESTION: 'Asked you something',
  ASSESSMENT: 'A test or task',
  INTERVIEW: 'Pick an interview time',
  OFFER: 'An offer',
};

const dueOn = (iso: string, timeZone?: string) =>
  new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone,
  })
    .format(new Date(iso))
    // Some runtimes write "Mon, 4 Jan".
    .replace(',', '');

function needsYouStep(
  todos: DayHuntTodo[],
  employers: DayEmployer[],
  timeZone?: string,
): DayStep | null {
  if (todos.length === 0 && employers.length === 0) return null;
  const approvals = todos.filter((t) => t.action === 'APPROVE').length;
  const answers = todos.filter((t) => t.action === 'ANSWER');
  const questions = answers.reduce((n, t) => n + Math.max(1, t.questions), 0);
  const steps = todos.filter((t) => t.action === 'ACT').length;
  const parts = [
    employers.length ? `${plural(employers.length, 'employer')} waiting` : null,
    approvals ? `${plural(approvals, 'job')} to approve` : null,
    questions ? plural(questions, 'form question') : null,
    steps ? plural(steps, 'step') + ' for you' : null,
  ].filter(Boolean);
  const label = {
    APPROVE: 'Ready to approve',
    ANSWER: 'Questions to answer',
    ACT: 'A step for you',
  };
  return {
    id: 'needs-you',
    title: 'Needs you',
    detail: parts.join(' · '),
    minutes: Math.min(10, Math.max(2, employers.length * 3 + approvals + questions + steps)),
    items: [
      ...employers.map((e) => ({
        key: `employer:${e.applicationId}`,
        title: [e.company, e.title].filter(Boolean).join(' · ') || 'An employer',
        detail: EMPLOYER_LABEL[e.kind] + (e.dueAt ? ` · due ${dueOn(e.dueAt, timeZone)}` : ''),
        target: { kind: 'application' as const, applicationId: e.applicationId },
      })),
      ...todos.map((t) => ({
        key: t.applicationId,
        title: [t.company, t.title].filter(Boolean).join(' · ') || 'An application',
        detail: label[t.action],
        target: { kind: 'application' as const, applicationId: t.applicationId },
      })),
    ],
    target:
      todos.length === 0
        ? { kind: 'application', applicationId: employers[0]!.applicationId }
        : { kind: 'review-queue' },
  };
}

function reviewStep(cards: DayReviewCard[]): DayStep | null {
  if (cards.length === 0) return null;
  const shown = cards.slice(0, MAX_REVIEW_CARDS);
  const first = shown[0]!;
  return {
    id: 'review',
    title: 'Review',
    detail:
      `${plural(cards.length, 'card')} due` +
      (cards.length > shown.length ? ` · the first ${shown.length} today` : '') +
      ': ' +
      shown
        .slice(0, 3)
        .map((c) => shortLesson(c.title))
        .join(', ') +
      (shown.length > 3 ? '…' : ''),
    minutes: Math.max(2, shown.length),
    items: shown.map((c) => ({
      key: `${c.pluginId}/${c.lessonId}/${c.stepId}`,
      title: c.title,
      target: { kind: 'learn-step', pluginId: c.pluginId, lessonId: c.lessonId, stepId: c.stepId },
    })),
    target: {
      kind: 'learn-step',
      pluginId: first.pluginId,
      lessonId: first.lessonId,
      stepId: first.stepId,
    },
  };
}

function interviewStep(interview: DayInterview | null, now: Date): DayStep | null {
  if (!interview || Date.parse(interview.scheduledAt) < now.getTime()) return null;
  const who = interview.company ?? interview.role ?? 'Next interview';
  const weak = interview.questions
    .filter((q) => q.answeredAt && q.score !== null && q.score < WEAK_SCORE)
    .sort((a, b) => (a.score ?? 0) - (b.score ?? 0))
    .slice(0, MAX_ANSWERS);
  const picked =
    weak.length > 0
      ? weak
      : interview.questions.filter((q) => !q.answeredAt).slice(0, MAX_ANSWERS - 1);
  if (picked.length === 0) return null;
  const isWeak = weak.length > 0;
  return {
    id: 'interview',
    title: isWeak
      ? `${who}: ${plural(picked.length, 'weak answer')}`
      : `${who}: ${plural(picked.length, 'question')} to answer`,
    detail: picked
      .map((q) => (q.score !== null && q.answeredAt ? `${q.topic} (${q.score}/10)` : q.topic))
      .join(' · '),
    minutes: picked.length * MINUTES_PER_ANSWER,
    items: picked.map((q) => ({
      key: q.id,
      title: q.question,
      detail: q.score !== null && q.answeredAt ? `${q.score}/10` : 'Not answered yet',
      score: q.answeredAt ? q.score : null,
      minutes: MINUTES_PER_ANSWER,
      target: { kind: 'prep', prepId: interview.prepId, questionId: q.id },
    })),
    target: { kind: 'prep', prepId: interview.prepId, questionId: picked[0]!.id },
  };
}

function learnStep(items: RoutineItem<StepTarget>[], left: number): DayStep | null {
  const candidates = items.filter((i) => i.kind !== 'review');
  if (candidates.length === 0) return null;
  const goal = Math.max(MIN_LEARN_MINUTES, left);
  const picked: RoutineItem<StepTarget>[] = [];
  let minutes = 0;
  for (const item of candidates) {
    if (picked.length > 0 && minutes >= goal) break;
    picked.push(item);
    minutes += item.minutes;
  }
  const first = picked[0]!;
  const title = first.kind === 'mission' ? first.title : shortLesson(first.title);
  return {
    id: 'learn',
    title: `Learn: ${title}`,
    detail: picked
      .map((i) => (i.kind === 'mission' ? `Daily mission: ${i.title}` : i.title))
      .join(' · '),
    minutes,
    items: picked.map((i) => ({
      key: i.key,
      title: i.kind === 'mission' ? `Daily mission: ${i.title}` : i.title,
      detail: `${i.minutes} min`,
      minutes: i.minutes,
      target: { kind: 'learn-step', ...i.target },
    })),
    target: { kind: 'learn-step', ...first.target },
  };
}

export function buildDayPlan(input: DayPlanInput): DayPlan {
  const budget = input.budgetMinutes ?? DAY_BUDGET_MINUTES;
  const employers = input.employers ?? [];
  const first = [
    needsYouStep(input.todos, employers, input.timeZone),
    reviewStep(input.reviews),
    interviewStep(input.interview, input.now),
  ].filter((s): s is DayStep => s !== null);
  const used = first.reduce((n, s) => n + s.minutes, 0);
  const learn = learnStep(input.learn, budget - used);
  const steps = learn ? [...first, learn] : first;
  const minutes = steps.reduce((n, s) => n + s.minutes, 0);

  // The heading says the most pressing fact, plainly.
  const today = dayKeyIn(input.now, input.timeZone);
  const interview = input.interview;
  const interviewDay = interview
    ? dayDiff(dayKeyIn(new Date(interview.scheduledAt), input.timeZone), today)
    : null;
  const upcoming = interview && Date.parse(interview.scheduledAt) >= input.now.getTime();
  const at = interview ? timeOf(interview.scheduledAt, input.timeZone) : '';
  const waiting = input.todos.length + employers.length;
  const heading =
    upcoming && interviewDay === 0
      ? `Interview today at ${at}`
      : waiting > 0
        ? `${waiting} ${waiting === 1 ? 'thing needs' : 'things need'} you`
        : upcoming && interviewDay === 1
          ? `Interview tomorrow at ${at}`
          : steps.length === 0
            ? 'Nothing planned for today'
            : `${plural(steps.length, 'thing')} to do today`;
  const who = interview?.company ?? interview?.role ?? 'next';
  const note =
    upcoming && interviewDay === 0
      ? `The ${who} interview is at ${at}.`
      : upcoming && interviewDay === 1
        ? `The ${who} interview is tomorrow at ${at}.`
        : employers[0]?.dueAt
          ? `${employers[0].company || 'An employer'} wants an answer by ${dueOn(employers[0].dueAt, input.timeZone)}.`
          : null;

  return { heading, note, minutes, budget, steps };
}

// -- The user's place in the plan --------------------------------------------

/** Where the user is in today's plan; kept per day on the account. */
export interface DayProgress {
  /** Steps finished. */
  done: DayStepId[];
  /** Steps skipped. */
  skipped: DayStepId[];
  /** The step playing; null before starting and after stopping or finishing. */
  current: DayStepId | null;
  /** True once every step was done or skipped. */
  finished: boolean;
}

export const EMPTY_DAY_PROGRESS: DayProgress = {
  done: [],
  skipped: [],
  current: null,
  finished: false,
};

const STEP_IDS: DayStepId[] = ['needs-you', 'review', 'interview', 'learn'];

/** A stored value made safe (old or hand-written JSON). */
export function readDayProgress(value: unknown): DayProgress {
  const v = (value ?? {}) as Partial<Record<keyof DayProgress, unknown>>;
  const ids = (list: unknown) =>
    Array.isArray(list)
      ? STEP_IDS.filter((id) => (list as unknown[]).includes(id))
      : ([] as DayStepId[]);
  const current = STEP_IDS.find((id) => id === v.current) ?? null;
  return { done: ids(v.done), skipped: ids(v.skipped), current, finished: v.finished === true };
}

/** The first step neither done nor skipped, or null. */
export function nextDayStep(plan: DayPlan, progress: DayProgress): DayStepId | null {
  const through = new Set([...progress.done, ...progress.skipped]);
  return plan.steps.find((s) => !through.has(s.id))?.id ?? null;
}

/** "Start my day" or "Continue my day": plays from the first step not through. */
export function startDay(plan: DayPlan, progress: DayProgress): DayProgress {
  const current = nextDayStep(plan, progress);
  return { ...progress, current, finished: current === null && plan.steps.length > 0 };
}

/** The current step is done (`done`) or skipped (`skip`): on to the next. */
export function moveDay(plan: DayPlan, progress: DayProgress, how: 'done' | 'skip'): DayProgress {
  const id = progress.current;
  if (!id) return progress;
  const done =
    how === 'done' && !progress.done.includes(id) ? [...progress.done, id] : progress.done;
  const skipped =
    how === 'skip' && !progress.skipped.includes(id)
      ? [...progress.skipped, id]
      : progress.skipped.filter((s) => !(how === 'done' && s === id));
  const next = nextDayStep(plan, { ...progress, done, skipped });
  return { done, skipped, current: next, finished: next === null };
}

/** Back to the step before the current one (it is no longer done or skipped). */
export function backDay(plan: DayPlan, progress: DayProgress): DayProgress {
  const at = plan.steps.findIndex((s) => s.id === progress.current);
  const prev = at > 0 ? plan.steps[at - 1]!.id : progress.finished ? plan.steps.at(-1)?.id : null;
  if (!prev) return progress;
  return {
    done: progress.done.filter((s) => s !== prev),
    skipped: progress.skipped.filter((s) => s !== prev),
    current: prev,
    finished: false,
  };
}

/** "Stop for now": keeps what is done; "Continue my day" picks up from there. */
export function pauseDay(progress: DayProgress): DayProgress {
  return { ...progress, current: null };
}

/**
 * The step to show now. A step that left the plan (its approvals were
 * handled elsewhere) is passed over.
 */
export function currentDayStep(plan: DayPlan, progress: DayProgress): DayStep | null {
  if (!progress.current) return null;
  return (
    plan.steps.find((s) => s.id === progress.current) ??
    plan.steps.find((s) => s.id === nextDayStep(plan, progress)) ??
    null
  );
}

/** Steps through (done or skipped) that are still in the plan. */
export function dayStepsThrough(plan: DayPlan, progress: DayProgress): number {
  const through = new Set([...progress.done, ...progress.skipped]);
  return plan.steps.filter((s) => through.has(s.id)).length;
}
