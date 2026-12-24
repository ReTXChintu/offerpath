import type { LearnSummary, StepProgressView } from '@offerpath/playgrounds';
import type { CatalogueLesson, CataloguePlugin, CatalogueStep } from '@offerpath/plugins';

import { progressMap } from './data';

/** Where things stand in a plugin, from its outline and the user's progress. */

export const isPassed = (p: StepProgressView | undefined) => p?.status === 'PASSED';

export function lessonState(
  lesson: CatalogueLesson,
  progress: Map<string, StepProgressView>,
): { done: number; total: number; state: 'done' | 'started' | 'todo' } {
  const done = lesson.steps.filter((s) => isPassed(progress.get(s.key))).length;
  const started = lesson.steps.some((s) => progress.has(s.key));
  return {
    done,
    total: lesson.steps.length,
    state: done === lesson.steps.length ? 'done' : done || started ? 'started' : 'todo',
  };
}

export interface PluginCounts {
  done: number;
  total: number;
  percent: number;
  /** The step worked on last. */
  last: CatalogueStep | null;
}

export function pluginCounts(
  plugin: CataloguePlugin,
  progress: Map<string, StepProgressView>,
): PluginCounts {
  const steps = plugin.lessons.flatMap((l) => l.steps);
  const done = steps.filter((s) => isPassed(progress.get(s.key))).length;
  let last: CatalogueStep | null = null;
  let lastAt = '';
  for (const s of steps) {
    const p = progress.get(s.key);
    if (p && p.lastAt > lastAt) {
      lastAt = p.lastAt;
      last = s;
    }
  }
  return {
    done,
    total: steps.length,
    percent: steps.length ? Math.round((done / steps.length) * 100) : 0,
    last,
  };
}

export interface StepRef {
  plugin: CataloguePlugin;
  lesson: CatalogueLesson;
  step: CatalogueStep;
  /** 1-based position in its lesson. */
  index: number;
}

/** The first step not passed yet, in order, or null when all are. */
export function nextStep(
  plugin: CataloguePlugin,
  progress: Map<string, StepProgressView>,
): StepRef | null {
  for (const lesson of plugin.lessons) {
    const i = lesson.steps.findIndex((s) => !isPassed(progress.get(s.key)));
    if (i >= 0) return { plugin, lesson, step: lesson.steps[i]!, index: i + 1 };
  }
  return null;
}

export function findRef(plugin: CataloguePlugin, key: string): StepRef | null {
  for (const lesson of plugin.lessons) {
    const i = lesson.steps.findIndex((s) => s.key === key);
    if (i >= 0) return { plugin, lesson, step: lesson.steps[i]!, index: i + 1 };
  }
  return null;
}

/**
 * "Continue": the step worked on most recently that is not passed yet;
 * else the next step in the plugin used last; else the first installed plugin's next step.
 */
export function continueTarget(
  summary: LearnSummary | undefined,
  plugins: CataloguePlugin[],
): StepRef | null {
  const progress = [...(summary?.progress ?? [])].sort((a, b) => (a.lastAt < b.lastAt ? 1 : -1));
  for (const p of progress) {
    const plugin = plugins.find((x) => x.manifest.id === p.pluginId);
    if (!plugin) continue;
    if (p.status !== 'PASSED') {
      const ref = findRef(plugin, p.stepId);
      if (ref) return ref;
    }
    const next = nextStep(plugin, progressMap(summary, plugin.manifest.id));
    if (next) return next;
  }
  for (const plugin of plugins) {
    const next = nextStep(plugin, progressMap(summary, plugin.manifest.id));
    if (next) return next;
  }
  return null;
}

/** Minutes a step takes, roughly. */
export const stepMinutes = (s: CatalogueStep) => s.minutes ?? 4;
