/**
 * What waits for the user's desktop (the redesign's change 8): AI work the
 * API already keeps and runs again when the desktop comes back.
 *
 * - **prep**: an interview prep whose writing failed because the desktop was
 *   away (FAILED, no questions yet, interview ahead). `InterviewPrepService`
 *   writes it again when the desktop is online.
 * - **mock-report**: a mock interview whose feedback was never written
 *   (FAILED, no score). `MockInterviewService` writes it again.
 *
 * Cancelling keeps the prep or the interview: a prep is marked with
 * `CANCELLED_WAITING` (so it is not written by itself; "Write again" on its
 * page still works), a mock interview becomes ABANDONED.
 */
export type WaitingKind = 'prep' | 'mock-report';

export interface WaitingItem {
  kind: WaitingKind;
  id: string;
  /** "Write the prep for Gravity", "Feedback for your Gravity mock interview". */
  title: string;
  /** When it was asked for (ISO). */
  since: string;
  /** The page it belongs to: `prep` or `mock-interview` with this id. */
  link: { page: 'interview-prep' | 'mock-interview'; id: string };
}

/** The error a prep keeps once its waiting writing is cancelled. */
export const CANCELLED_WAITING = 'Cancelled while it waited for your desktop. Write it again here.';

export function prepTitle(company: string | null, role: string | null): string {
  const who = company ?? role;
  return who ? `Write the interview prep for ${who}` : 'Write an interview prep';
}

export function mockTitle(company: string | null, role: string | null): string {
  const who = company ?? role;
  return who ? `Feedback for your ${who} mock interview` : 'Feedback for a mock interview';
}
