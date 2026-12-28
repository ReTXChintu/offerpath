import {
  buildTrack,
  DAILY_PLUGIN_ID,
  trackIndex,
  trackReadiness,
  type LearnSummary,
  type LearnTrack,
} from '@offerpath/playgrounds';
import type { CataloguePlugin } from '@offerpath/plugins';
import { useMemo } from 'react';

import {
  prepReadiness,
  upcomingPreps,
  useInterviewPreps,
  type PrepView,
} from '../../lib/interview-prep';

import { installedIds, progressMap, useCatalogue, useLearnSummary } from './data';
import { isPassed } from './outline';

/**
 * Learn tracks (docs/learn.md "Learn tracks"): each interview's "Learn
 * first" as plugin lessons, with the prep's own AI-written lessons for
 * topics no plugin teaches. Worked out on the page from the prep, the
 * catalogue and Learn's progress (the same rules as `GET /playgrounds/tracks`),
 * so a passed step moves the track and the interview's readiness at once.
 */
export function trackOf(
  prep: PrepView,
  plugins: CataloguePlugin[],
  given: LearnSummary | undefined,
): LearnTrack {
  // Progress unknown (still loading, or an older server): the track starts empty.
  const summary = Array.isArray(given?.progress) ? given : undefined;
  const lessonPlugins = plugins.filter((p) => p.manifest.id !== DAILY_PLUGIN_ID);
  const maps = new Map(
    lessonPlugins.map((p) => [p.manifest.id, progressMap(summary, p.manifest.id)]),
  );
  return buildTrack({
    prep: {
      id: prep.id,
      company: prep.company,
      role: prep.role,
      scheduledAt: prep.scheduledAt,
      technologies: prep.technologies ?? [],
      lessons: (prep.lessons ?? []).map((l) => ({
        id: l.id,
        order: l.order,
        topic: l.topic,
        area: l.area ?? null,
        learnedAt: l.learnedAt,
        status: l.status,
      })),
    },
    plugins: lessonPlugins,
    installed: installedIds(summary),
    isPassed: (pluginId, key) => isPassed(maps.get(pluginId)?.get(key)),
    isStarted: (pluginId, key) => maps.get(pluginId)?.has(key) ?? false,
  });
}

/** One prep's track. */
export function useLearnTrack(prep: PrepView | null | undefined): LearnTrack | null {
  const summary = useLearnSummary();
  const all = useCatalogue();
  return useMemo(() => (prep ? trackOf(prep, all, summary.data) : null), [prep, all, summary.data]);
}

/** The tracks of the upcoming interviews, soonest first. */
export function useLearnTracks(options: { enabled?: boolean } = {}): {
  tracks: LearnTrack[];
  preps: PrepView[];
  loading: boolean;
} {
  const preps = useInterviewPreps(options);
  const summary = useLearnSummary(options);
  const all = useCatalogue();
  return useMemo(() => {
    const upcoming = upcomingPreps(preps.data ?? []);
    return {
      tracks: upcoming.map((p) => trackOf(p, all, summary.data)),
      preps: upcoming,
      loading: preps.isLoading,
    };
  }, [preps.data, preps.isLoading, all, summary.data]);
}

/**
 * An interview's readiness, 0-100 (the % in the side menu): its practice
 * questions and its Learn track, half each (`trackReadiness`).
 */
export function interviewReadiness(prep: PrepView, track: LearnTrack | null): number | null {
  return trackReadiness(prepReadiness(prep), track);
}

/**
 * One interview's readiness (the workspace header, Today, the side menu's
 * rows use the same formula): practice questions and its Learn track.
 */
export function useReadiness(prep: PrepView | null | undefined): number | null {
  const track = useLearnTrack(prep);
  return prep ? interviewReadiness(prep, track) : null;
}

/** Readiness by prep id, for every upcoming interview. */
export function useInterviewReadiness(
  options: { enabled?: boolean } = {},
): Map<string, number | null> {
  const { tracks, preps } = useLearnTracks(options);
  return useMemo(
    () =>
      new Map(
        preps.map((p) => [
          p.id,
          interviewReadiness(p, tracks.find((t) => t.prepId === p.id) ?? null),
        ]),
      ),
    [tracks, preps],
  );
}

/** Which upcoming interviews a plugin lesson helps ("Helps: Gravity interview"). */
export function useHelps(): Map<string, { prepId: string; label: string; scheduledAt: string }[]> {
  const { tracks } = useLearnTracks();
  return useMemo(() => trackIndex(tracks), [tracks]);
}

/** "today", "tomorrow", "30 Dec". */
export function interviewDay(iso: string, now = new Date()): string {
  const at = new Date(iso);
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((day(at) - day(now)) / 86_400_000);
  if (diff === 0) return 'today';
  if (diff === 1) return 'tomorrow';
  return at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
