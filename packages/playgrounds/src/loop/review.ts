import {
  gradeFromPerformance,
  INITIAL_REVIEW_STATE,
  scheduleNextReview,
  type ReviewState,
} from '@offerpath/shared';

/**
 * Spaced review of weak spots (plan section 2). A step goes into review when
 * you failed its checks more than twice, opened a hint, or opened the
 * solution before passing. It comes back the next day and then further
 * apart (about 6, then 15 days), scheduled by SM-2 from packages/shared;
 * three clean reviews in a row and it leaves the list. A review that goes
 * badly starts the ladder again.
 */
export type ReviewReason = 'FAILED' | 'HINT' | 'SOLUTION' | 'EXPLAIN_LOW' | 'UPDATED';

/** What happened in one try of a step, from opening it to passing. */
export interface AttemptStats {
  /** Check runs that ended red (sent at most every 20 s). */
  failedRuns: number;
  hints: number;
  solution: boolean;
}

export const GRADUATE_AFTER = 4;

export function reviewReason(a: AttemptStats): ReviewReason | null {
  if (a.solution) return 'SOLUTION';
  if (a.failedRuns > 2) return 'FAILED';
  if (a.hints > 0) return 'HINT';
  return null;
}

export interface ReviewSchedule extends ReviewState {
  dueAt: Date;
  /** Reviewed cleanly often enough: it leaves the list. */
  graduated: boolean;
}

/** The first review: tomorrow. */
export function firstReview(now: Date): ReviewSchedule {
  return { ...scheduleNextReview(INITIAL_REVIEW_STATE, 3, { now, mastery: 1 }), graduated: false };
}

/** After a review try: SM-2 on a grade from how it went (a pass with the solution counts as a lapse). */
export function nextReview(
  state: ReviewState,
  attempt: AttemptStats,
  passed: boolean,
  now: Date,
): ReviewSchedule {
  const grade = gradeFromPerformance({
    passed,
    testsPassed: passed ? 1 : 0,
    testsTotal: 1,
    aiRequestCount: attempt.hints + (attempt.failedRuns > 2 ? 1 : 0),
    solutionRevealed: attempt.solution,
  });
  const next = scheduleNextReview(state, grade, { now, mastery: 1 });
  return { ...next, graduated: next.repetitions >= GRADUATE_AFTER };
}
