import { addDaysToKey, keyToUtc, weekStart } from './days';

export interface StudyDayLike {
  /** `YYYY-MM-DD`, the learning day (06:00 boundary). */
  date: string;
  goalMet: boolean;
}

export interface Streak {
  /** Days in a row the goal was met, free days bridging gaps. */
  current: number;
  /** Free days still unused this week (Monday to Sunday). */
  freeDaysLeft: number;
  /** The goal is met today already. */
  metToday: boolean;
}

/**
 * The streak counts days the daily goal was met. One day a week may be
 * missed without breaking it (a "free day", like missions' "no debt"). Today
 * only counts once its goal is met; until then it neither adds nor breaks.
 * Free days never reach back before the first day studied.
 */
export function computeStreak(days: StudyDayLike[], today: string, freeDaysPerWeek = 1): Streak {
  const met = new Map(days.map((d) => [d.date, d.goalMet]));
  const studied = days.filter((d) => d.goalMet).map((d) => keyToUtc(d.date));
  const first = studied.length ? Math.min(...studied) : null;
  const freeUsed = new Map<string, number>();
  const metToday = met.get(today) === true;

  // Free days already spent in this week (missed days before today).
  let usedThisWeek = 0;
  const monday = weekStart(today);
  for (let d = monday; d < today; d = addDaysToKey(d, 1)) {
    if (first !== null && keyToUtc(d) >= first && met.get(d) !== true) usedThisWeek++;
  }
  const freeDaysLeft = Math.max(0, freeDaysPerWeek - usedThisWeek);

  let current = 0;
  if (first !== null) {
    let d = metToday ? today : addDaysToKey(today, -1);
    while (keyToUtc(d) >= first) {
      if (met.get(d) === true) current++;
      else {
        const week = weekStart(d);
        const used = freeUsed.get(week) ?? 0;
        if (used >= freeDaysPerWeek) break;
        freeUsed.set(week, used + 1);
      }
      d = addDaysToKey(d, -1);
    }
  }
  return { current, freeDaysLeft, metToday };
}
