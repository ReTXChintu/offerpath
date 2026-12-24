import {
  checkEscalationGate,
  enforceNoCode,
  SOLUTION_GATE_SECONDS,
  type GateDecision,
} from '@offerpath/ai/policy';
import type { HintKind } from '@offerpath/types';

/**
 * Help on a step follows the tutor's assistance policy (packages/ai's
 * policy.ts), which is binding: no code below SHOW_SOLUTION.
 *
 * - A plugin's own hints are rungs below the solution (the first is a
 *   SMALL_HINT, the rest HINT), so they pass through `enforceNoCode` like any
 *   tutor answer: a code block in a hint is replaced by a notice.
 * - The plugin's solution is SHOW_SOLUTION, behind `checkEscalationGate`: one
 *   hint first, or ten minutes on the step, or an explicit "show it anyway".
 *   Once the checks pass it is free.
 * - Offerpath AI's rungs (Explain the red check at EXPLAIN_ERROR, then HINT,
 *   then SHOW_APPROACH) come one at a time, never code: the API guards each
 *   answer with `enforceNoCodeInProse`. Each one counts as a lower rung for
 *   the solution gate, like a plugin hint.
 */

export function hintKind(index: number): HintKind {
  return index === 0 ? 'SMALL_HINT' : 'HINT';
}

/** The hint as shown: below SHOW_SOLUTION, so code blocks are removed. */
export function hintText(hints: string[], index: number): { text: string; redacted: boolean } {
  return enforceNoCode(hintKind(index), hints[index] ?? '');
}

/** The AI rungs after Explain the red check, weakest first. */
export const AI_MORE_RUNGS: readonly HintKind[] = ['HINT', 'SHOW_APPROACH'];

/**
 * The next AI rung on this step, or null when the ladder below the solution
 * is used up. They come in order, so SHOW_APPROACH only follows an AI hint.
 */
export function nextAiRung(given: readonly HintKind[]): HintKind | null {
  return AI_MORE_RUNGS.find((k) => !given.includes(k)) ?? null;
}

export interface SolutionGateInput {
  passed: boolean;
  hintsOpened: number;
  secondsOnStep: number;
  confirmed: boolean;
  /** Offerpath AI rungs given on this step; each counts as a lower rung. */
  aiRungs?: readonly HintKind[];
}

export function solutionGate(input: SolutionGateInput): GateDecision {
  if (input.passed) return { allowed: true };
  return checkEscalationGate({
    kind: 'SHOW_SOLUTION',
    secondsSinceOpen: input.secondsOnStep,
    priorHintKinds: [
      ...Array.from({ length: input.hintsOpened }, (_, i) => hintKind(i)),
      ...(input.aiRungs ?? []),
    ],
    overrideConfirmed: input.confirmed,
    blindMode: false,
  });
}

export { SOLUTION_GATE_SECONDS };
