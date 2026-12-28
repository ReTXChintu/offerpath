import { scheduleNextReview, type ReviewGrade, type ReviewState } from '@offerpath/shared';

import { GRADUATE_AFTER, type ReviewSchedule } from './review';

/**
 * One Review queue for every mistake (the redesign's change 4, docs/learn.md
 * "The Review queue"). A card comes from:
 *
 * - `plugin`: a plugin step that was hard (red checks, a hint, the
 *   solution, an update) or a low explain-back on it; retried by opening
 *   the step, graded by its pass (loop/review.ts);
 * - `prep`: a low score on an interview prep practice answer;
 * - `mock`: a weak answer in a mock interview's report;
 * - `explain`: a gap in explain it back or "Practise saying it";
 * - `practice`: a weak practice answer the Interviews side sends in
 *   (`POST /review/cards`);
 * - `recall`: the old Recall flashcards (classic Learn's concepts), moved
 *   in once per account.
 *
 * Every card is spaced with the same SM-2 code (packages/shared). Cards
 * other than plugin steps are graded by the user after "Show the answer":
 * Missed, Almost or Got it (a recall card with choices grades itself).
 */
export type ReviewSource = 'plugin' | 'prep' | 'mock' | 'explain' | 'practice' | 'recall';

export const REVIEW_SOURCES: ReviewSource[] = [
  'plugin',
  'prep',
  'mock',
  'explain',
  'practice',
  'recall',
];

/** Where a card's "Retry" goes. */
export type ReviewLink =
  | { kind: 'step'; pluginId: string; lessonId: string; stepId: string }
  | { kind: 'prep-question'; prepId: string; questionId: string }
  | { kind: 'mock'; interviewId: string }
  /** Any page of the app, by its path (`/interviews/practice?prepId=…`). */
  | { kind: 'path'; path: string; label?: string };

/** The plugin lesson step that teaches a card's topic (extra context on an interview card). */
export interface ReviewLessonLink {
  pluginId: string;
  lessonId: string;
  stepId: string;
  /** "SQL (PostgreSQL) · Joins". */
  name: string;
}

/** What a card shows. Every AI-written text in it went through the no-code guard. */
export interface ReviewCardContent {
  /** Short: "Cache stampede". */
  title: string;
  /** The question to answer again. */
  prompt: string;
  /** The right answer or a stronger one, in prose. */
  answer?: string | null;
  /** What the user said or wrote that time. */
  said?: string | null;
  /** Why it came back: what was missed, the correction. */
  note?: string | null;
  /** Recall cards with choices: the options and the right one. */
  options?: string[] | null;
  correctIndex?: number | null;
  explanation?: string | null;
  /** "From your mock · Gravity", "From the prep · Gravity". */
  sourceLabel: string;
  /** The interview this card helps (its prep id), if any. */
  prepId?: string | null;
  link?: ReviewLink | null;
  /** When a plugin lesson teaches the topic: practise it hands-on there too. */
  lesson?: ReviewLessonLink | null;
}

/** A card as the API sends it. */
export interface ReviewCardView {
  id: string;
  source: ReviewSource;
  /** Plugin cards: the plugin and `lessonId/stepId`. Other sources: `@<source>` and their own id. */
  pluginId: string;
  stepId: string;
  /** Plugin cards: FAILED | HINT | SOLUTION | EXPLAIN_LOW | UPDATED. Others: LOW_SCORE, CORRECTION, GAP, RECALL. */
  reason: string;
  dueAt: string;
  /** SM-2's state, so the buttons can say when each grade brings the card back. */
  easeFactor: number;
  repetitions: number;
  intervalDays: number;
  lapses: number;
  hasVariant: boolean;
  card: ReviewCardContent | null;
  createdAt: string;
}

export interface ReviewQueueView {
  /** Every card, due first (interview topics first among due ones), then by date. */
  cards: ReviewCardView[];
  /** Cards due now. */
  due: number;
  /** Due cards by source. */
  bySource: Record<ReviewSource, number>;
}

/** The user's grade after "Show the answer". */
export type ReviewGradeChoice = 'missed' | 'almost' | 'got-it';

const SM2_GRADE: Record<ReviewGradeChoice, ReviewGrade> = {
  missed: 1,
  almost: 3,
  'got-it': 5,
};

/** The pluginId column of a card that isn't a plugin step: `@prep`, `@mock`… */
export const sourceKey = (source: Exclude<ReviewSource, 'plugin'>) => `@${source}`;

/** A row's source from its pluginId column (older rows have only plugin steps). */
export function sourceOf(pluginId: string, source?: string | null): ReviewSource {
  if (source && (REVIEW_SOURCES as string[]).includes(source)) return source as ReviewSource;
  const s = pluginId.startsWith('@') ? pluginId.slice(1) : 'plugin';
  return (REVIEW_SOURCES as string[]).includes(s) ? (s as ReviewSource) : 'plugin';
}

/** SM-2 after a self-graded card: Missed comes back tomorrow, Almost and Got it further out. */
export function gradeCard(
  state: ReviewState,
  choice: ReviewGradeChoice,
  now: Date,
): ReviewSchedule {
  const next = scheduleNextReview(state, SM2_GRADE[choice], { now, mastery: 1 });
  return { ...next, graduated: next.repetitions >= GRADUATE_AFTER };
}

/** In how many days each grade brings the card back, for the buttons ("Got it · in 6 days"). */
export function gradePreview(state: ReviewState, now: Date): Record<ReviewGradeChoice, number> {
  return {
    missed: gradeCard(state, 'missed', now).intervalDays,
    almost: gradeCard(state, 'almost', now).intervalDays,
    'got-it': gradeCard(state, 'got-it', now).intervalDays,
  };
}

/** "tomorrow", "in 6 days". */
export function inDays(days: number): string {
  return days <= 1 ? 'tomorrow' : `in ${days} days`;
}

/** A recall card with choices grades itself: right is "Got it", wrong is "Missed". */
export function gradeChoice(card: ReviewCardContent | null, choice: number): ReviewGradeChoice {
  return card?.correctIndex !== undefined &&
    card?.correctIndex !== null &&
    card.correctIndex === choice
    ? 'got-it'
    : 'missed';
}

/**
 * The queue's order: due cards first, those for an upcoming interview first
 * among them (the flow "Interview topics come back first"), then by due
 * date; then the cards not due yet, soonest first.
 */
export function orderQueue<T extends { dueAt: string; card: ReviewCardContent | null }>(
  cards: T[],
  upcomingPrepIds: Iterable<string>,
  now = new Date(),
): T[] {
  const soon = new Set(upcomingPrepIds);
  const t = now.getTime();
  const rank = (c: T) => {
    const due = new Date(c.dueAt).getTime() <= t;
    const interview = !!c.card?.prepId && soon.has(c.card.prepId);
    return due ? (interview ? 0 : 1) : 2;
  };
  return [...cards]
    .map((c, i) => ({ c, i }))
    .sort(
      (a, b) =>
        rank(a.c) - rank(b.c) ||
        new Date(a.c.dueAt).getTime() - new Date(b.c.dueAt).getTime() ||
        a.i - b.i,
    )
    .map((x) => x.c);
}

/** The queue view: ordered cards, the due count and due cards by source. */
export function queueView(
  cards: ReviewCardView[],
  upcomingPrepIds: Iterable<string>,
  now = new Date(),
): ReviewQueueView {
  const ordered = orderQueue(cards, upcomingPrepIds, now);
  const bySource = Object.fromEntries(REVIEW_SOURCES.map((s) => [s, 0])) as Record<
    ReviewSource,
    number
  >;
  let due = 0;
  for (const c of ordered) {
    if (new Date(c.dueAt).getTime() > now.getTime()) continue;
    due++;
    bySource[c.source]++;
  }
  return { cards: ordered, due, bySource };
}

/** A score out of 10 that sends a prep answer or a mock answer to the queue. */
export const LOW_ANSWER_SCORE = 6;

/** Words a card's label uses for its source. */
export const SOURCE_LABEL: Record<ReviewSource, string> = {
  plugin: 'From a lesson',
  prep: 'From the prep',
  mock: 'From a mock interview',
  explain: 'From explain it back',
  practice: 'From practice',
  recall: 'From Recall',
};
