import { goldIsOpen, type MedalRecord } from './medals';

/**
 * The daily mission (docs/daily-mission.md): one step a day of the
 * `missions` plugin, first in Today's routine. It is installed for everyone
 * and can't be removed, since Today relies on it.
 *
 * Which one is today's: mostly something new, and every third day with a
 * medal a gold run on one that has had time to fade; when everything new is
 * done, whatever has a medal left to win. The API keeps the pick on the
 * learning day (`StudyDay.mission`), so it stays the same all day and on
 * every device. A missed day leaves nothing behind.
 */
export const DAILY_PLUGIN_ID = 'missions';

/** Plugins that are always installed and can't be removed. */
export const REQUIRED_PLUGIN_IDS: readonly string[] = [DAILY_PLUGIN_ID];

/**
 * The number of learning days on which a step of the plugin won a medal
 * (it decides the gold turn: every third such day).
 */
export function medalDays(records: Iterable<MedalRecord>): number {
  const days = new Set<string>();
  for (const r of records)
    for (const d of [r.bronzeOn, r.silverOn, r.goldOn]) if (d) days.add(d);
  return days.size;
}

/** What to offer: `keys` in plugin order, `records` by step key. */
export function pickDaily(
  keys: string[],
  records: Map<string, MedalRecord>,
  day: string,
  not?: string | null,
): string | null {
  const open = keys.filter((k) => k !== not);
  const medal = (k: string) => records.get(k)?.medal ?? null;
  const gold = open.filter((k) => goldIsOpen(records.get(k), day));
  const fresh = open.filter((k) => medal(k) === null);
  const silverLeft = open.filter((k) => medal(k) === 'BRONZE');
  const won = medalDays(records.values());
  const goldTurn = won > 0 && won % 3 === 0;
  return (
    (goldTurn ? gold[0] : undefined) ??
    fresh[0] ??
    silverLeft[0] ??
    gold[0] ??
    open[0] ??
    keys[0] ??
    null
  );
}

/** Today's step: the one kept for today when it still exists, else a new pick. */
export function todaysDaily(
  keys: string[],
  records: Map<string, MedalRecord>,
  day: string,
  kept?: string | null,
): string | null {
  if (kept && keys.includes(kept)) return kept;
  return pickDaily(keys, records, day);
}

/** "Give me another one": the next pick after today's, walking on so repeated swaps see them all. */
export function swapDaily(
  keys: string[],
  records: Map<string, MedalRecord>,
  day: string,
  current?: string | null,
): string | null {
  const at = current ? keys.indexOf(current) : -1;
  const order = [...keys.slice(at + 1), ...keys.slice(0, at + 1)];
  return pickDaily(order, records, day, current) ?? keys[0] ?? null;
}
