import type { Mission } from './types';

/**
 * What the user has won, and which mission is today's. Kept on this computer
 * only. There is no overdue: a missed day leaves nothing behind.
 */
export type Medal = 'BRONZE' | 'SILVER' | 'GOLD';

export interface MissionRecord {
  medal: Medal | null;
  /** When bronze and silver were first won (learning day, YYYY-MM-DD). */
  solvedOn?: string;
  silverOn?: string;
  /** Fastest time from the first key to silver, in seconds. */
  bestSeconds?: number;
  /** What was in the editor, so closing the app loses nothing. */
  draft?: string;
}

export interface MissionProgress {
  records: Record<string, MissionRecord>;
  /** Today's pick, so it doesn't change during the day. */
  today?: { day: string; missionId: string };
  /** Days with a medal won. */
  days: string[];
}

/** Gold: again, from an empty editor, this many days later, without help. */
export const GOLD_AFTER_DAYS = 3;

export const emptyProgress = (): MissionProgress => ({ records: {}, days: [] });

/** The learning day runs from 06:00 to 06:00, like the rest of Today. */
export function learningDay(at: Date): string {
  const d = new Date(at.getTime() - 6 * 3_600_000);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

export function goldIsOpen(record: MissionRecord | undefined, day: string): boolean {
  return (
    record?.medal === 'SILVER' &&
    record.silverOn !== undefined &&
    daysBetween(record.silverOn, day) >= GOLD_AFTER_DAYS
  );
}

/**
 * What to offer next: mostly something new, and every third day a gold run
 * on one that has had time to fade. When everything new is done, whatever
 * has a medal left to win.
 */
function pick(
  missions: Mission[],
  p: MissionProgress,
  day: string,
  not?: string,
): Mission | undefined {
  const open = missions.filter((m) => m.id !== not);
  const medal = (m: Mission) => p.records[m.id]?.medal ?? null;
  const gold = open.filter((m) => goldIsOpen(p.records[m.id], day));
  const fresh = open.filter((m) => medal(m) === null);
  const silverLeft = open.filter((m) => medal(m) === 'BRONZE');
  const goldTurn = p.days.length > 0 && p.days.length % 3 === 0;
  return (
    (goldTurn ? gold[0] : undefined) ?? fresh[0] ?? silverLeft[0] ?? gold[0] ?? open[0] ?? undefined
  );
}

/** Today's mission; stays the same all day once chosen. */
export function todaysMission(
  missions: Mission[],
  p: MissionProgress,
  day: string,
): { mission: Mission; progress: MissionProgress } {
  const kept = p.today?.day === day && missions.find((m) => m.id === p.today?.missionId);
  const mission = kept || pick(missions, p, day) || missions[0]!;
  return { mission, progress: { ...p, today: { day, missionId: mission.id } } };
}

/** "Not this one": another mission for today, no questions asked. */
export function swapMission(missions: Mission[], p: MissionProgress, day: string): MissionProgress {
  const at = missions.findIndex((m) => m.id === p.today?.missionId);
  // Walk on from the current one, so repeated swaps go through all of them.
  const order = [...missions.slice(at + 1), ...missions.slice(0, at + 1)];
  const next = pick(order, p, day, p.today?.missionId) ?? missions[0]!;
  return { ...p, today: { day, missionId: next.id } };
}

export interface Attempt {
  bronze: boolean;
  silver: boolean;
  /** A hint or the lesson was opened during this attempt. */
  helped: boolean;
  /** Started from the empty starter, not from a saved solution. */
  fromScratch: boolean;
  seconds: number;
}

/** Records a run. Returns the medal that is new, if any. */
export function recordAttempt(
  p: MissionProgress,
  missionId: string,
  attempt: Attempt,
  day: string,
): { progress: MissionProgress; won: Medal | null; newBest: boolean } {
  const before = p.records[missionId] ?? { medal: null };
  const after: MissionRecord = { ...before };
  let won: Medal | null = null;
  let newBest = false;

  if (attempt.bronze && before.medal === null) {
    after.medal = 'BRONZE';
    after.solvedOn = day;
    won = 'BRONZE';
  }
  if (attempt.bronze && attempt.silver) {
    if (after.medal === 'BRONZE') {
      after.medal = 'SILVER';
      after.silverOn = day;
      won = 'SILVER';
    } else if (goldIsOpen(before, day) && !attempt.helped && attempt.fromScratch) {
      after.medal = 'GOLD';
      won = 'GOLD';
    }
    if (attempt.fromScratch && attempt.seconds > 0) {
      newBest = before.bestSeconds !== undefined && attempt.seconds < before.bestSeconds;
      after.bestSeconds = Math.min(before.bestSeconds ?? Infinity, attempt.seconds);
    }
  }
  return {
    progress: {
      ...p,
      records: { ...p.records, [missionId]: after },
      days: won && !p.days.includes(day) ? [...p.days, day] : p.days,
    },
    won,
    newBest,
  };
}

// ---- storage ----------------------------------------------------------------

const KEY = 'offerpath.missions.v1';

export function loadProgress(storage: Pick<Storage, 'getItem'> = localStorage): MissionProgress {
  try {
    const raw = JSON.parse(storage.getItem(KEY) ?? 'null') as Partial<MissionProgress> | null;
    if (raw && typeof raw.records === 'object' && raw.records && Array.isArray(raw.days)) {
      return raw as MissionProgress;
    }
  } catch {
    // Unreadable: start over rather than break Today.
  }
  return emptyProgress();
}

export function saveProgress(
  p: MissionProgress,
  storage: Pick<Storage, 'setItem'> = localStorage,
): void {
  try {
    storage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Full or blocked: the mission still works, it just isn't remembered.
  }
}
