import type { PathPlugin } from './path';

/**
 * What today's session is about (user decision, 2026-12-30): one skill the
 * user's best-match jobs keep asking for and their profile doesn't show,
 * taught by a Learn plugin. The three most wanted take turns, a day each,
 * so none waits until another plugin is finished.
 *
 * Pure: the API picks it once for every device (`LearnSummary.focus`).
 */
export interface LearnFocus {
  /** The skill as the job postings name it. */
  skill: string;
  /** How many best-match jobs ask for it. */
  jobs: number;
  pluginId: string;
  /** The one lesson that teaches it, or null for the whole plugin. */
  lessonId: string | null;
}

/** How many skills take turns. */
export const FOCUS_SPREAD = 3;
/** One job asking for something is no pattern. */
export const FOCUS_MIN_JOBS = 2;
/** No session needs more steps than this. */
const MAX_STEPS = 10;

type IsPassed = (pluginId: string, stepKey: string) => boolean;

/** The focus's steps not passed yet, in lesson order. */
export function focusSteps<P extends PathPlugin>(
  focus: Pick<LearnFocus, 'pluginId' | 'lessonId'>,
  plugins: P[],
  isPassed: IsPassed,
): { plugin: P; lesson: P['lessons'][number]; stepKey: string; index: number }[] {
  const plugin = plugins.find((p) => p.manifest.id === focus.pluginId);
  if (!plugin) return [];
  return [...plugin.lessons]
    .sort((a, b) => a.order - b.order)
    .filter((l) => focus.lessonId === null || l.id === focus.lessonId)
    .flatMap((lesson) =>
      lesson.steps.map((step, i) => ({ plugin, lesson, stepKey: step.key, index: i + 1 })),
    )
    .filter((s) => !isPassed(focus.pluginId, s.stepKey))
    .slice(0, MAX_STEPS);
}

/** `gaps` most wanted first; `day` is the learning day, `YYYY-MM-DD`. */
export function pickFocus(
  gaps: LearnFocus[],
  plugins: PathPlugin[],
  isPassed: IsPassed,
  day: string,
): LearnFocus | null {
  const seen = new Set<string>();
  const open = gaps
    .filter((g) => {
      if (g.jobs < FOCUS_MIN_JOBS || seen.has(g.pluginId)) return false;
      if (focusSteps(g, plugins, isPassed).length === 0) return false;
      seen.add(g.pluginId);
      return true;
    })
    .slice(0, FOCUS_SPREAD);
  if (open.length === 0) return null;
  const n = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
  return open[n % open.length] ?? null;
}
