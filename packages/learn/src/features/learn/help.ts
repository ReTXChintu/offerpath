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
 * - Phase 2 adds the AI rungs (Explain the red check, more hints) through the
 *   same policy; this file is the seam.
 */

export function hintKind(index: number): HintKind {
  return index === 0 ? 'SMALL_HINT' : 'HINT';
}

/** The hint as shown: below SHOW_SOLUTION, so code blocks are removed. */
export function hintText(hints: string[], index: number): { text: string; redacted: boolean } {
  return enforceNoCode(hintKind(index), hints[index] ?? '');
}

export interface SolutionGateInput {
  passed: boolean;
  hintsOpened: number;
  secondsOnStep: number;
  confirmed: boolean;
}

export function solutionGate(input: SolutionGateInput): GateDecision {
  if (input.passed) return { allowed: true };
  return checkEscalationGate({
    kind: 'SHOW_SOLUTION',
    secondsSinceOpen: input.secondsOnStep,
    priorHintKinds: Array.from({ length: input.hintsOpened }, (_, i) => hintKind(i)),
    overrideConfirmed: input.confirmed,
    blindMode: false,
  });
}

export { SOLUTION_GATE_SECONDS };
