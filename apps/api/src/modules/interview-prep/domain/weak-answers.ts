/**
 * Weak answers go to Review (docs/interview-prep.md, "Weak answers"). Every
 * way to practise (prep questions, mock interviews, practice calls and
 * practice rooms) grades answers out of 10; an answer under 6 sends the
 * topic it was about to Learn's Review, as the plugin lesson step that
 * teaches it. Review's API keeps plugin steps (`ReviewItem`: plugin, step,
 * reason), so a topic no plugin teaches has nothing to send. Pure, so it is
 * tested on its own.
 */

/** Answers scored under this (out of 10) go to Review. */
export const WEAK_ANSWER_SCORE = 6;

export interface GradedAnswer {
  /** What the question was about, when the grader named it. */
  topic: string | null;
  question: string;
  /** Out of 10; null when it wasn't graded (no answer, or no AI). */
  score: number | null;
}

/** The answers that go to Review: graded, and under 6. */
export function weakAnswers<T extends GradedAnswer>(answers: readonly T[]): T[] {
  return answers.filter((a) => a.score !== null && a.score < WEAK_ANSWER_SCORE);
}

interface OutlineStep {
  key: string;
  kind: string;
}

/**
 * The step of a lesson that comes back in Review: the "explain" step when
 * the lesson has one (saying it is what the interview asked for), else its
 * first step.
 */
export function reviewStepOf(steps: readonly OutlineStep[]): string | null {
  return (steps.find((s) => s.kind === 'explain') ?? steps[0])?.key ?? null;
}
