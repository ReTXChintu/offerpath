import {
  buildGoalPath,
  buildRoutine,
  DAILY_PLUGIN_ID,
  focusSteps,
  type GoalPath,
  type LearnSummary,
  type RoutineCandidate,
} from '@offerpath/playgrounds';
import type { CataloguePlugin } from '@offerpath/plugins';
import { useCallback, useMemo, useState } from 'react';

import { learnPaths } from '../../context';
import { useInterviewPreps, type PrepView } from '../../lib/interview-prep';

import { installedIds, progressMap, useCatalogue, useLearnSummary } from './data';
import { continueTarget, findRef, isPassed, stepMinutes } from './outline';
import { useReviewQueue } from '../review/data';

/**
 * The goal Learn plans toward (the path by goal, approved 2026-12-24): the
 * next interview's skills from its prep (the job's technologies and the
 * prep's "Learn first" topics), else skills the user picked. Picked skills
 * stay on this device for now.
 */
export interface LearnGoal {
  kind: 'interview' | 'skills' | 'none';
  /** "Gravity interview · 24 Dec". */
  label: string;
  skills: string[];
  prep: PrepView | null;
}

const PICKED_KEY = 'offerpath.learn.goalSkills';
/** An interview stays "next" until a few hours after it started. */
const GRACE_MS = 3 * 3_600_000;

export function readPickedSkills(): string[] {
  try {
    const raw = window.localStorage.getItem(PICKED_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? list.filter((s): s is string => typeof s === 'string') : [];
  } catch {
    return [];
  }
}

export function usePickedSkills(): [string[], (skills: string[]) => void] {
  const [skills, setSkills] = useState(readPickedSkills);
  const save = useCallback((next: string[]) => {
    setSkills(next);
    try {
      window.localStorage.setItem(PICKED_KEY, JSON.stringify(next));
    } catch {
      // Not saved; it still applies until the page closes.
    }
  }, []);
  return [skills, save];
}

export function nextInterview(preps: PrepView[] | undefined, now = Date.now()): PrepView | null {
  return (
    [...(preps ?? [])]
      .filter((p) => new Date(p.scheduledAt).getTime() > now - GRACE_MS)
      .sort((a, b) => (a.scheduledAt < b.scheduledAt ? -1 : 1))[0] ?? null
  );
}

export function skillsOfPrep(prep: PrepView): string[] {
  const all = [...(prep.technologies ?? []), ...(prep.lessons ?? []).map((l) => l.topic)];
  const seen = new Set<string>();
  return all.filter((s) => {
    const k = s.trim().toLowerCase();
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

export function useLearnGoal(pickedOverride?: string[]): LearnGoal {
  const preps = useInterviewPreps();
  const [stored] = useState(readPickedSkills);
  const picked = pickedOverride ?? stored;
  return useMemo(() => {
    const prep = nextInterview(preps.data);
    if (prep) {
      const who = prep.company ?? prep.role ?? 'next';
      return {
        kind: 'interview',
        label: `${who} interview · ${shortDate(prep.scheduledAt)}`,
        skills: skillsOfPrep(prep),
        prep,
      };
    }
    if (picked.length) return { kind: 'skills', label: 'Your skills', skills: picked, prep: null };
    return { kind: 'none', label: '', skills: [], prep: null };
  }, [preps.data, picked]);
}

/** The goal path over the built-in catalogue and the user's progress. */
export function goalPathFor(
  goal: LearnGoal,
  plugins: CataloguePlugin[],
  summary: LearnSummary | undefined,
): GoalPath {
  const maps = new Map(plugins.map((p) => [p.manifest.id, progressMap(summary, p.manifest.id)]));
  return buildGoalPath(
    goal.skills,
    plugins,
    installedIds(summary),
    (pluginId, key) => isPassed(maps.get(pluginId)?.get(key)),
    (pluginId, key) => maps.get(pluginId)?.has(key) ?? false,
  );
}

/** Review items that are due now, with what they open. */
export function dueReview(
  summary: LearnSummary | undefined,
  plugins: CataloguePlugin[],
  now = Date.now(),
) {
  return (summary?.review ?? [])
    .filter((r) => new Date(r.dueAt).getTime() <= now)
    .map((item) => {
      const plugin = plugins.find((p) => p.manifest.id === item.pluginId);
      const ref = plugin ? findRef(plugin, item.stepId) : null;
      return ref ? { item, ref } : null;
    })
    .filter((x) => x !== null);
}

export interface RoutineTarget {
  path: string;
  eyebrow?: string;
}

/**
 * Today's Learn routine: mission, unfinished, due review, the next
 * interview's lessons, then the next lessons, filling the daily goal.
 */
export function useLearnRoutine() {
  const summary = useLearnSummary();
  const all = useCatalogue();
  const goal = useLearnGoal();
  const queue = useReviewQueue();
  return useMemo(() => {
    const s = summary.data;
    const installed = installedIds(s);
    const plugins = all.filter((p) => installed.has(p.manifest.id));
    // The daily mission is one a day (first in the routine), never a path of its own.
    const lessonPlugins = plugins.filter((p) => p.manifest.id !== DAILY_PLUGIN_ID);
    const stepPath = (pluginId: string, lessonId: string, stepId: string) =>
      learnPaths.learnLesson(pluginId, lessonId, stepId);

    const target = continueTarget(s, plugins);
    const unfinished =
      target && s?.progress.some((p) => p.stepId === target.step.key && p.status !== 'PASSED')
        ? {
            key: `${target.plugin.manifest.id}/${target.step.key}`,
            title: `${target.plugin.manifest.title} · ${target.lesson.title}, step ${target.index} of ${target.lesson.steps.length}`,
            minutes: stepMinutes(target.step),
            target: { path: stepPath(target.plugin.manifest.id, target.lesson.id, target.step.id) },
          }
        : null;

    const reviews: RoutineCandidate<RoutineTarget>[] = dueReview(s, plugins).map(({ ref }) => ({
      key: `${ref.plugin.manifest.id}/${ref.step.key}`,
      title: `${ref.plugin.manifest.title} · ${ref.step.title}`,
      minutes: 2,
      target: { path: stepPath(ref.plugin.manifest.id, ref.lesson.id, ref.step.id) },
    }));
    // The Review queue's other due cards (prep, mocks, explain it back,
    // practice, Recall) are one block of the day, done on the Review page.
    const others = (queue.data?.cards ?? []).filter(
      (c) => c.source !== 'plugin' && new Date(c.dueAt).getTime() <= Date.now(),
    ).length;
    if (others > 0)
      reviews.push({
        key: 'review/queue',
        title: `Review · ${others} ${others === 1 ? 'card' : 'cards'} from your mistakes`,
        minutes: Math.min(15, others * 2),
        target: { path: learnPaths.review, eyebrow: 'Review' },
      });

    const candidate = (
      pluginId: string,
      lessonId: string,
      stepKey: string,
    ): RoutineCandidate<RoutineTarget> | null => {
      const plugin = plugins.find((p) => p.manifest.id === pluginId);
      const ref = plugin ? findRef(plugin, stepKey) : null;
      if (!ref) return null;
      return {
        key: `${pluginId}/${stepKey}`,
        title: `${ref.plugin.manifest.title} · ${ref.lesson.title}, step ${ref.index} of ${ref.lesson.steps.length}`,
        minutes: stepMinutes(ref.step),
        target: { path: stepPath(pluginId, lessonId, ref.step.id) },
      };
    };

    // Lessons the assistant added (ADD_TO_TODAY), until they are done.
    const added = (s?.picks ?? [])
      .map((key) => {
        const [pluginId, lessonId] = key.split('/');
        const plugin = plugins.find((p) => p.manifest.id === pluginId);
        const lesson = plugin?.lessons.find((l) => l.id === lessonId);
        if (!plugin || !lesson) return null;
        const map = progressMap(s, plugin.manifest.id);
        const step = lesson.steps.find((x) => !isPassed(map.get(x.key)));
        return step ? candidate(plugin.manifest.id, lesson.id, step.key) : null;
      })
      .filter((c): c is RoutineCandidate<RoutineTarget> => c !== null);

    const path = goal.kind !== 'none' ? goalPathFor(goal, lessonPlugins, s) : null;
    const interview = (path?.stages ?? [])
      .filter((st) => st.id === 'core' || st.id === 'next')
      .flatMap((st) => st.items)
      .filter((i) => i.installed && i.nextStepKey)
      .map((i) => candidate(i.pluginId, i.lessonId, i.nextStepKey!))
      .filter((c): c is RoutineCandidate<RoutineTarget> => c !== null);

    const next: RoutineCandidate<RoutineTarget>[] = [];
    for (const plugin of lessonPlugins) {
      const map = progressMap(s, plugin.manifest.id);
      for (const lesson of plugin.lessons) {
        const step = lesson.steps.find((x) => !isPassed(map.get(x.key)));
        if (step) {
          const c = candidate(plugin.manifest.id, lesson.id, step.key);
          if (c) next.push(c);
          break;
        }
      }
    }

    // Today's skill from the best-match jobs. Its plugin may still have to be
    // installed: then its page comes first.
    const focus: RoutineCandidate<RoutineTarget>[] = [];
    if (s?.focus) {
      const map = progressMap(s, s.focus.pluginId);
      const ready = installed.has(s.focus.pluginId);
      const steps = focusSteps(s.focus, all, (_, key) => isPassed(map.get(key)));
      for (const { plugin, lesson, stepKey, index } of ready ? steps : steps.slice(0, 1)) {
        const step = lesson.steps[index - 1]!;
        focus.push({
          key: `${plugin.manifest.id}/${stepKey}`,
          title: ready
            ? `${plugin.manifest.title} · ${lesson.title}, step ${index} of ${lesson.steps.length}`
            : `${plugin.manifest.title}: install it, then start with ${lesson.title}`,
          minutes: stepMinutes(step),
          target: {
            path: ready
              ? stepPath(plugin.manifest.id, lesson.id, step.id)
              : learnPaths.learnPlugin(plugin.manifest.id),
          },
        });
      }
    }

    // Today's mission, picked by the API for the learning day (loop/daily.ts).
    const missions = all.find((p) => p.manifest.id === DAILY_PLUGIN_ID);
    const daily = missions && s?.mission ? findRef(missions, s.mission) : null;
    const routine = buildRoutine<RoutineTarget>({
      goalMinutes: s?.goalMinutes ?? 20,
      doneMinutes: s?.today.minutes ?? 0,
      mission: daily
        ? {
            key: `${DAILY_PLUGIN_ID}/${daily.step.key}`,
            title: daily.lesson.title,
            minutes: stepMinutes(daily.step),
            target: { path: stepPath(DAILY_PLUGIN_ID, daily.lesson.id, daily.step.id) },
          }
        : null,
      unfinished,
      reviews,
      added,
      interview,
      focus,
      next,
    });
    return { routine, summary: s, goal, loading: summary.isLoading };
  }, [summary.data, summary.isLoading, all, goal, queue.data]);
}
