/**
 * Today's Learn routine (plan section 6, design Routine.dc.html). It fills
 * the daily goal in this order and stops when the minutes are used up:
 *
 * 1. the daily mission (always first);
 * 2. anything unfinished (the step you stopped in);
 * 3. reviews that are due (one item, about two minutes each);
 * 4. lessons you asked the assistant to add ("add window functions to today");
 * 5. lessons for your next interview;
 * 6. today's skill from your best-match jobs (`focus.ts`), step after step;
 * 7. the next lessons on your path.
 *
 * The mission, the unfinished step, due reviews and added lessons are always
 * listed; the rest only while minutes are left. A day with a skill to learn is
 * about that skill (user decision, 2026-12-30): at least one of its steps is
 * listed until the goal is met, and the mission moves to the end as an extra
 * that isn't counted. Items are generic over what they open.
 */
export type RoutineKind =
  'mission' | 'continue' | 'review' | 'added' | 'interview' | 'focus' | 'next';

export interface RoutineCandidate<T> {
  key: string;
  title: string;
  minutes: number;
  target: T;
  detail?: string;
}

export interface RoutineItem<T> extends RoutineCandidate<T> {
  kind: RoutineKind;
  /** For when there's time left: not part of the day's minutes. */
  extra?: boolean;
}

export interface RoutineInput<T> {
  goalMinutes: number;
  /** Minutes already studied today: the routine plans what is left. */
  doneMinutes?: number;
  mission?: RoutineCandidate<T> | null;
  unfinished?: RoutineCandidate<T> | null;
  reviews?: RoutineCandidate<T>[];
  /** Lessons the user added for today (the assistant's ADD_TO_TODAY). */
  added?: RoutineCandidate<T>[];
  interview?: RoutineCandidate<T>[];
  /** Steps of today's skill, in order. */
  focus?: RoutineCandidate<T>[];
  next?: RoutineCandidate<T>[];
}

export const MINUTES_PER_REVIEW = 2;

export function buildRoutine<T>(input: RoutineInput<T>): {
  items: RoutineItem<T>[];
  minutes: number;
} {
  const items: RoutineItem<T>[] = [];
  const seen = new Set<string>();
  let minutes = 0;
  const left = () => input.goalMinutes - (input.doneMinutes ?? 0) - minutes;
  const add = (kind: RoutineKind, c: RoutineCandidate<T>) => {
    if (seen.has(c.key)) return;
    seen.add(c.key);
    items.push({ kind, ...c });
    minutes += c.minutes;
  };

  const focus = input.focus ?? [];
  const missionLast = focus.length > 0 && left() > 0;
  if (input.mission && !missionLast) add('mission', input.mission);
  if (input.unfinished) add('continue', input.unfinished);
  const reviews = (input.reviews ?? []).filter((r) => !seen.has(r.key));
  if (reviews.length) {
    add('review', {
      key: `review:${reviews.map((r) => r.key).join(',')}`,
      title: reviews.map((r) => r.title).join(' · '),
      minutes: reviews.length * MINUTES_PER_REVIEW,
      target: reviews[0]!.target,
      detail: `${reviews.length} weak spot${reviews.length === 1 ? '' : 's'} due today`,
    });
    for (const r of reviews) seen.add(r.key);
  }
  for (const c of input.added ?? []) add('added', c);
  for (const c of input.interview ?? []) {
    if (left() <= 0) break;
    add('interview', c);
  }
  if (missionLast) {
    for (const [i, c] of focus.entries()) {
      if (i > 0 && left() <= 0) break;
      add('focus', c);
    }
  }
  for (const c of input.next ?? []) {
    if (left() <= 0) break;
    add('next', c);
  }
  if (input.mission && missionLast && !seen.has(input.mission.key)) {
    items.push({ kind: 'mission', ...input.mission, extra: true });
  }
  return { items, minutes };
}
