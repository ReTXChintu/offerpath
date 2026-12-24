import type { PracticeChoice } from '../../context';

/**
 * The old entry points' new address: Learn → Live practice and Learn →
 * Practice call open the Practice hub with that way to practise chosen
 * (`docs/mock-interview.md`, "The Practice hub"). The sessions, calls and
 * "Your voice" keep their own pages.
 */
export const PRACTICE_REDIRECTS: Record<string, PracticeChoice> = {
  '/live-practice': 'room',
  '/practice-call': 'call',
};

/** The search the hub gets for a redirect: the choice, and a prep when one was given. */
export function hubSearch(
  choice: PracticeChoice,
  search: Record<string, unknown>,
): { with: PracticeChoice; prepId?: string } {
  const prepId = typeof search.prepId === 'string' && search.prepId ? search.prepId : undefined;
  return prepId ? { with: choice, prepId } : { with: choice };
}
