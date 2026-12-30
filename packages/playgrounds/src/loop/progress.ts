import type { LearnFocus } from './focus';
import type { Medal, MedalAttempt } from './medals';

/** What the API keeps per step, as the pages see it. */
export type StepStatus = 'STARTED' | 'PASSED';

export interface StepProgressView {
  pluginId: string;
  /** `lessonId/stepId`. */
  stepId: string;
  status: StepStatus;
  contentHash: string;
  attempts: number;
  hintsUsed: number;
  solutionSeen: boolean;
  seconds: number;
  firstPassedAt: string | null;
  lastAt: string;
  /** A step with medals (`loop/medals.ts`): what it has won, and when (learning days). */
  medal?: Medal | null;
  bronzeOn?: string | null;
  silverOn?: string | null;
  goldOn?: string | null;
  bestSeconds?: number | null;
}

export interface StudyDayView {
  date: string;
  minutes: number;
  steps: number;
  goalMet: boolean;
}

export type StepEventType = 'START' | 'CHECK' | 'HINT' | 'SOLUTION' | 'PASS';

/** `POST /playgrounds/:pluginId/steps/:lessonId/:stepId/events`. */
export interface StepEventInput {
  type: StepEventType;
  /** Active time since the last event on this step, in milliseconds (capped by the API). */
  ms?: number;
  /** The ids of red checks, for CHECK. */
  failedChecks?: string[];
  contentHash: string;
  pluginVersion: string;
  /** The device's IANA time zone, for the learning day. */
  tz?: string;
  /** With PASS: how this try went, for spaced review. */
  attempt?: { failedRuns: number; hints: number; solution: boolean };
  /** With PASS on a step with medals: how the pass went (stretch checks, help, from the starter). */
  medal?: MedalAttempt;
}

/** The events endpoint's reply. */
export interface StepEventReply {
  progress: StepProgressView;
  today: StudyDayView;
  streak: { current: number; freeDaysLeft: number; metToday: boolean };
  /** A medal this event won, if any (a step with medals). */
  won?: Medal | null;
  /** This pass is the step's fastest silver from the starter so far. */
  newBest?: boolean;
}

export interface InstalledPluginView {
  pluginId: string;
  version: string;
  installedAt: string;
}

export interface ReviewItemView {
  pluginId: string;
  stepId: string;
  reason: string;
  dueAt: string;
  repetitions: number;
  intervalDays: number;
  hasVariant: boolean;
}

export interface LearnSummary {
  goalMinutes: number;
  today: StudyDayView;
  streak: { current: number; freeDaysLeft: number; metToday: boolean };
  /** The last 35 learning days, oldest first, today last. */
  days: StudyDayView[];
  progress: StepProgressView[];
  /** null until the user first installs or removes a plugin: the built-ins count as installed. */
  installed: InstalledPluginView[] | null;
  /** Every step in spaced review, soonest due first (due when `dueAt` has passed). */
  review: ReviewItemView[];
  /**
   * Lessons the assistant added to Learn in the last week (`pluginId/lessonId`),
   * newest first; Today shows the ones not done yet.
   */
  picks?: string[];
  /**
   * Today's daily mission: a step key (`lessonId/stepId`) of the missions
   * plugin, kept for the learning day (`loop/daily.ts`).
   */
  mission?: string | null;
  /** The skill today's session is about, from the user's best-match jobs (`loop/focus.ts`). */
  focus?: LearnFocus | null;
}

/** The most active time one event may add, so a tab left open does not count. */
export const MAX_EVENT_MS = 5 * 60_000;

export const minutesOf = (seconds: number) => Math.floor(seconds / 60);
