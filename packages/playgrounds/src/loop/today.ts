import { DAILY_PLUGIN_ID } from './daily';
import { weekStart } from './days';
import { focusSteps, type LearnFocus } from './focus';
import { buildGoalPath, skillReadiness, type PathPlugin } from './path';
import type { LearnSummary, StepProgressView, StudyDayView } from './progress';
import { buildRoutine, type RoutineCandidate, type RoutineItem } from './routine';

/**
 * Learn's day for clients that don't carry the plugin catalogue (the phone):
 * the routine, the plugins with their counts, readiness for the goal and the
 * totals, worked out on the server from the same rules the desktop's Today
 * card uses (`routine.ts`, `path.ts`). The daily mission (a step of the
 * missions plugin) comes first; on the phone it is read and predicted, and
 * it is passed on the desktop or the web app.
 */
export interface StepTarget {
  pluginId: string;
  lessonId: string;
  stepId: string;
}

export interface TodayPlugin {
  pluginId: string;
  title: string;
  summary: string;
  phone: 'full' | 'read-and-predict' | 'none';
  version: string;
  done: number;
  total: number;
  percent: number;
  /** The first step not passed yet. */
  next: StepTarget | null;
}

export interface TodayReviewCard extends StepTarget {
  title: string;
  reason: string;
  dueAt: string;
}

export interface LearnToday {
  goalMinutes: number;
  today: StudyDayView;
  streak: LearnSummary['streak'];
  /** The last 35 learning days, oldest first. */
  days: StudyDayView[];
  routine: { items: RoutineItem<StepTarget>[]; minutes: number };
  /** The skill today's session is about, or null (`focus.ts`). */
  focus: LearnFocus | null;
  /** Due review items, soonest first, with what they open. */
  review: TodayReviewCard[];
  plugins: TodayPlugin[];
  goal: {
    kind: 'interview' | 'none';
    label: string;
    skills: string[];
    readiness: { skill: string; percent: number; covered: boolean }[];
  };
  totals: {
    stepsDone: number;
    stepsTotal: number;
    /** Passed with no red run reported, no hint and no solution, of all passed. */
    firstTryPercent: number;
    minutesThisWeek: number;
  };
}

export interface TodayPluginOutline extends PathPlugin {
  manifest: PathPlugin['manifest'] & {
    summary: string;
    version: string;
    phone?: 'full' | 'read-and-predict' | 'none';
  };
}

export interface LearnTodayInput {
  summary: LearnSummary;
  /** Every plugin this server knows; only installed ones are planned. */
  catalogue: TodayPluginOutline[];
  /** The next interview, when there is one. */
  goal?: { label: string; skills: string[] } | null;
  /** The plugins a new user has (SQL and GraphQL); all of the catalogue when not given. */
  defaults?: string[];
  now?: Date;
}

const passed = (p: StepProgressView | undefined) => p?.status === 'PASSED';
const minutesOf = (s: { minutes?: number }) => s.minutes ?? 4;

export function buildLearnToday(input: LearnTodayInput): LearnToday {
  const { summary } = input;
  const now = input.now ?? new Date();
  const installedIds =
    summary.installed === null
      ? new Set(input.defaults ?? input.catalogue.map((p) => p.manifest.id))
      : new Set(summary.installed.map((p) => p.pluginId));
  const plugins = input.catalogue.filter((p) => installedIds.has(p.manifest.id));
  const progress = new Map<string, Map<string, StepProgressView>>();
  for (const p of summary.progress) {
    if (!progress.has(p.pluginId)) progress.set(p.pluginId, new Map());
    progress.get(p.pluginId)!.set(p.stepId, p);
  }
  const mine = (pluginId: string) => progress.get(pluginId) ?? new Map<string, StepProgressView>();

  const find = (pluginId: string, key: string) => {
    const plugin = plugins.find((p) => p.manifest.id === pluginId);
    if (!plugin) return null;
    for (const lesson of plugin.lessons) {
      const i = lesson.steps.findIndex((s) => s.key === key);
      if (i >= 0) return { plugin, lesson, step: lesson.steps[i]!, index: i + 1 };
    }
    return null;
  };
  type Ref = NonNullable<ReturnType<typeof find>>;
  const target = (r: Ref): StepTarget => ({
    pluginId: r.plugin.manifest.id,
    lessonId: r.lesson.id,
    stepId: r.step.key.slice(r.step.key.indexOf('/') + 1),
  });
  const candidate = (r: Ref): RoutineCandidate<StepTarget> => ({
    key: `${r.plugin.manifest.id}/${r.step.key}`,
    title: `${r.plugin.manifest.title} · ${r.lesson.title}, step ${r.index} of ${r.lesson.steps.length}`,
    minutes: minutesOf(r.step),
    target: target(r),
  });
  const nextOf = (plugin: TodayPluginOutline): Ref | null => {
    const map = mine(plugin.manifest.id);
    for (const lesson of plugin.lessons) {
      const i = lesson.steps.findIndex((s) => !passed(map.get(s.key)));
      if (i >= 0) return { plugin, lesson, step: lesson.steps[i]!, index: i + 1 };
    }
    return null;
  };

  // The step worked on last that is not passed yet.
  const recent = [...summary.progress].sort((a, b) => (a.lastAt < b.lastAt ? 1 : -1));
  const open = recent.find((p) => p.status !== 'PASSED' && find(p.pluginId, p.stepId));
  const unfinished = open ? candidate(find(open.pluginId, open.stepId)!) : null;

  const review: TodayReviewCard[] = summary.review
    .filter((r) => new Date(r.dueAt).getTime() <= now.getTime())
    .map((r) => {
      const ref = find(r.pluginId, r.stepId);
      return ref
        ? {
            ...target(ref),
            title: `${ref.plugin.manifest.title} · ${ref.step.title}`,
            reason: r.reason,
            dueAt: r.dueAt,
          }
        : null;
    })
    .filter((r): r is TodayReviewCard => r !== null);

  const isPassed = (pluginId: string, key: string) => passed(mine(pluginId).get(key));
  const isStarted = (pluginId: string, key: string) => mine(pluginId).has(key);
  const skills = input.goal?.skills ?? [];
  // The daily mission is one a day, never a path of its own.
  const lessonPlugins = plugins.filter((p) => p.manifest.id !== DAILY_PLUGIN_ID);
  const path = skills.length
    ? buildGoalPath(skills, lessonPlugins, installedIds, isPassed, isStarted)
    : null;
  const interview = (path?.stages ?? [])
    .filter((s) => s.id === 'core' || s.id === 'next')
    .flatMap((s) => s.items)
    .filter((i) => i.installed && i.nextStepKey)
    .map((i) => find(i.pluginId, i.nextStepKey!))
    .filter((r): r is Ref => r !== null)
    .map(candidate);

  const next: RoutineCandidate<StepTarget>[] = [];
  for (const plugin of lessonPlugins) {
    const r = nextOf(plugin);
    if (r) next.push(candidate(r));
  }

  // Today's skill, also from a plugin that isn't installed yet: the phone reads any.
  const focus = summary.focus
    ? focusSteps(summary.focus, input.catalogue, isPassed).map((s) =>
        candidate({
          plugin: s.plugin,
          lesson: s.lesson,
          step: s.lesson.steps[s.index - 1]!,
          index: s.index,
        }),
      )
    : [];

  const daily = summary.mission ? find(DAILY_PLUGIN_ID, summary.mission) : null;
  const routine = buildRoutine<StepTarget>({
    goalMinutes: summary.goalMinutes,
    doneMinutes: summary.today.minutes,
    mission: daily ? { ...candidate(daily), title: daily.lesson.title } : null,
    unfinished,
    reviews: review.map((r) => ({
      key: `${r.pluginId}/${r.lessonId}/${r.stepId}`,
      title: r.title,
      minutes: 2,
      target: { pluginId: r.pluginId, lessonId: r.lessonId, stepId: r.stepId },
    })),
    interview,
    focus,
    next,
  });

  const todayPlugins: TodayPlugin[] = plugins.map((p) => {
    const steps = p.lessons.flatMap((l) => l.steps);
    const done = steps.filter((s) => isPassed(p.manifest.id, s.key)).length;
    const r = nextOf(p);
    return {
      pluginId: p.manifest.id,
      title: p.manifest.title,
      summary: p.manifest.summary,
      phone: p.manifest.phone ?? 'read-and-predict',
      version: p.manifest.version,
      done,
      total: steps.length,
      percent: steps.length ? Math.round((done / steps.length) * 100) : 0,
      next: r ? target(r) : null,
    };
  });

  const passedRows = summary.progress.filter((p) => p.status === 'PASSED');
  const clean = passedRows.filter((p) => p.attempts === 0 && p.hintsUsed === 0 && !p.solutionSeen);
  const monday = weekStart(summary.today.date);
  const week = summary.days.filter((d) => d.date >= monday && d.date <= summary.today.date);
  return {
    goalMinutes: summary.goalMinutes,
    today: summary.today,
    streak: summary.streak,
    days: summary.days,
    routine,
    focus: summary.focus ?? null,
    review,
    plugins: todayPlugins,
    goal: {
      kind: input.goal && skills.length ? 'interview' : 'none',
      label: input.goal?.label ?? '',
      skills,
      readiness: skills.map((s) => skillReadiness(s, lessonPlugins, isPassed)),
    },
    totals: {
      stepsDone: todayPlugins.reduce((n, p) => n + p.done, 0),
      stepsTotal: todayPlugins.reduce((n, p) => n + p.total, 0),
      firstTryPercent: passedRows.length ? Math.round((clean.length / passedRows.length) * 100) : 0,
      minutesThisWeek: week.reduce((n, d) => n + d.minutes, 0),
    },
  };
}
