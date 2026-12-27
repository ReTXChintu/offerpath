/**
 * Medals on plugin steps (a step with `medals: true`, such as every daily
 * mission). They came from the missions' own rules and are kept on the
 * server with the step's progress, so the desktop, the web app and the phone
 * count the same medals.
 *
 * - **Bronze**: the step passes (every required check green).
 * - **Silver**: it passes with every stretch check green too (the harder
 *   goal, usually speed). A step without stretch checks gives silver at once.
 * - **Gold**: silver again, `GOLD_AFTER_DAYS` or more learning days after the
 *   first silver, from the starter (an empty editor) and without help (no
 *   hint, no AI rung, no solution, the idea not opened).
 */
export type Medal = 'BRONZE' | 'SILVER' | 'GOLD';

export const MEDAL_RANK: Record<Medal, number> = { BRONZE: 1, SILVER: 2, GOLD: 3 };

/** Gold: again, from the starter, this many days after silver, without help. */
export const GOLD_AFTER_DAYS = 3;

/** What a step has won, by learning day (`YYYY-MM-DD`). */
export interface MedalRecord {
  medal: Medal | null;
  bronzeOn?: string | null;
  silverOn?: string | null;
  goldOn?: string | null;
  /** Fastest time from the first key to silver, from the starter, in seconds. */
  bestSeconds?: number | null;
}

/** How one passing run went, sent with PASS for a step with medals. */
export interface MedalAttempt {
  /** Every stretch check was green too. */
  stretch: boolean;
  /** A hint, an AI rung, the solution or the idea was opened during this try. */
  helped: boolean;
  /** Started from the starter, not from a saved draft. */
  fromScratch: boolean;
  /** From the first key to this pass. */
  seconds: number;
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

/** A gold run is open: silver was won long enough ago, and gold isn't won yet. */
export function goldIsOpen(record: Partial<MedalRecord> | null | undefined, day: string): boolean {
  return (
    record?.medal === 'SILVER' &&
    !!record.silverOn &&
    daysBetween(record.silverOn, day) >= GOLD_AFTER_DAYS
  );
}

export const betterMedal = (a: Medal | null | undefined, b: Medal | null | undefined) =>
  (a ? MEDAL_RANK[a] : 0) >= (b ? MEDAL_RANK[b] : 0) ? (a ?? null) : (b ?? null);

/** Records a pass. Returns the medal that is new, if any, and whether the time is a new best. */
export function awardMedal(
  before: MedalRecord | null | undefined,
  attempt: MedalAttempt,
  day: string,
): { record: MedalRecord; won: Medal | null; newBest: boolean } {
  const prev: MedalRecord = before ?? { medal: null };
  const after: MedalRecord = { ...prev };
  let won: Medal | null = null;
  let newBest = false;

  if (prev.medal === null) {
    after.medal = 'BRONZE';
    after.bronzeOn = day;
    won = 'BRONZE';
  }
  if (attempt.stretch) {
    if (after.medal === 'BRONZE') {
      after.medal = 'SILVER';
      after.silverOn = day;
      won = 'SILVER';
    } else if (goldIsOpen(prev, day) && !attempt.helped && attempt.fromScratch) {
      after.medal = 'GOLD';
      after.goldOn = day;
      won = 'GOLD';
    }
    if (attempt.fromScratch && attempt.seconds > 0) {
      newBest = typeof prev.bestSeconds === 'number' && attempt.seconds < prev.bestSeconds;
      after.bestSeconds = Math.min(prev.bestSeconds ?? Infinity, attempt.seconds);
    }
  }
  return { record: after, won, newBest };
}

/**
 * Two records of the same step merged (the old localStorage medals coming
 * to the server): the better medal, the earliest days, the best time.
 */
export function mergeMedals(a: MedalRecord | null | undefined, b: MedalRecord): MedalRecord {
  const early = (x?: string | null, y?: string | null) =>
    x && y ? (x < y ? x : y) : (x ?? y ?? null);
  const best = [a?.bestSeconds, b.bestSeconds].filter((n): n is number => typeof n === 'number');
  return {
    medal: betterMedal(a?.medal, b.medal),
    bronzeOn: early(a?.bronzeOn, b.bronzeOn),
    silverOn: early(a?.silverOn, b.silverOn),
    goldOn: early(a?.goldOn, b.goldOn),
    bestSeconds: best.length ? Math.min(...best) : null,
  };
}
