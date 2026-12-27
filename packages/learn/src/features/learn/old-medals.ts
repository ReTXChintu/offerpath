import type { ApiRequest } from '../../context';

import { writeDraft } from './drafts';

/**
 * Before missions were a plugin, their medals lived in each browser's
 * localStorage (`offerpath.missions.v1`), so the desktop and the web app
 * counted separately. The first time Learn loads in a browser that still has
 * them, they go to the account (`POST /playgrounds/missions/medals/import`,
 * merged on the server, never lowering a medal) and the old key is removed.
 * Unsolved drafts move to the plugin's drafts. If the import fails, the key
 * stays and the next load tries again.
 */
export const OLD_MISSIONS_KEY = 'offerpath.missions.v1';
const PLUGIN = 'missions';
const STEP = 'mission';

interface OldRecord {
  medal?: 'BRONZE' | 'SILVER' | 'GOLD' | null;
  solvedOn?: string;
  silverOn?: string;
  bestSeconds?: number;
  draft?: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[a-z0-9][a-z0-9-]*$/;

/** The old records with a medal, as the import endpoint takes them. */
export function oldMedalRecords(raw: string | null) {
  let parsed: { records?: Record<string, OldRecord> } | null = null;
  try {
    parsed = JSON.parse(raw ?? 'null') as { records?: Record<string, OldRecord> } | null;
  } catch {
    return { records: [], drafts: [] };
  }
  const entries = Object.entries(parsed?.records ?? {}).filter(([id]) => ID.test(id));
  return {
    records: entries
      .filter(([, r]) => r.medal === 'BRONZE' || r.medal === 'SILVER' || r.medal === 'GOLD')
      .map(([id, r]) => ({
        stepId: `${id}/${STEP}`,
        medal: r.medal!,
        bronzeOn: r.solvedOn && DAY.test(r.solvedOn) ? r.solvedOn : null,
        silverOn: r.silverOn && DAY.test(r.silverOn) ? r.silverOn : null,
        bestSeconds:
          typeof r.bestSeconds === 'number' && Number.isFinite(r.bestSeconds)
            ? Math.max(0, Math.round(r.bestSeconds))
            : null,
      })),
    drafts: entries
      .filter(([, r]) => !r.medal && typeof r.draft === 'string' && r.draft.trim())
      .map(([id, r]) => ({ stepKey: `${id}/${STEP}`, code: r.draft! })),
  };
}

let running: Promise<void> | null = null;

/** Runs once per page load at most; quiet on failure. */
export function importOldMissionMedals(api: ApiRequest): Promise<void> {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(OLD_MISSIONS_KEY);
  } catch {
    return Promise.resolve();
  }
  if (raw === null) return Promise.resolve();
  running ??= (async () => {
    const { records, drafts } = oldMedalRecords(raw);
    try {
      if (records.length)
        await api(`/playgrounds/${PLUGIN}/medals/import`, { method: 'POST', body: { records } });
      for (const d of drafts) writeDraft(PLUGIN, d.stepKey, d.code);
      window.localStorage.removeItem(OLD_MISSIONS_KEY);
    } catch {
      // Offline or an older server: the next load tries again.
    } finally {
      running = null;
    }
  })();
  return running;
}
