import { matchSkill, normalizeSkill, type PathPlugin } from './path';

/**
 * Learn tracks (the redesign's change 6, docs/learn.md "Learn tracks"). An
 * interview's "Learn first" becomes a track in Learn, with the same
 * progress everywhere:
 *
 * - each "Learn first" topic and each of the job's technologies that a
 *   plugin teaches becomes that plugin's lessons (hands-on, with checks);
 * - a topic no plugin teaches stays the prep's own AI-written lesson,
 *   inside the track, marked learned by hand;
 * - finishing a lesson adds to the interview's readiness (`trackReadiness`).
 */
export interface TrackPrepLesson {
  id: string;
  order: number;
  topic: string;
  area?: string | null;
  learnedAt: string | null;
  /** PENDING | WRITING | READY | FAILED: the AI-written lesson's state. */
  status?: string;
}

export interface TrackPrep {
  id: string;
  company: string | null;
  role: string | null;
  scheduledAt: string;
  technologies: string[];
  lessons: TrackPrepLesson[];
}

export type TrackItemState = 'done' | 'started' | 'todo';

export interface TrackPluginItem {
  kind: 'plugin';
  /** `pluginId/lessonId`. */
  key: string;
  pluginId: string;
  pluginTitle: string;
  lessonId: string;
  title: string;
  state: TrackItemState;
  done: number;
  total: number;
  minutesLeft: number;
  installed: boolean;
  /** The first step not passed yet (`lessonId/stepId`). */
  nextStepKey: string | null;
  /** The topics and technologies of the job it teaches. */
  skills: string[];
  /** The prep's "Learn first" lessons it stands in for. */
  prepLessonIds: string[];
}

export interface TrackPrepItem {
  kind: 'prep';
  /** `prep/<prepLessonId>`. */
  key: string;
  prepLessonId: string;
  title: string;
  area: string | null;
  state: TrackItemState;
  /** PENDING until opened (then written), READY, FAILED… */
  status: string;
}

export type TrackItem = TrackPluginItem | TrackPrepItem;

export interface LearnTrack {
  prepId: string;
  /** "Gravity interview". */
  label: string;
  scheduledAt: string;
  items: TrackItem[];
  /** Lessons fully done. */
  done: number;
  total: number;
  /** 0-100: each lesson counts the same, a plugin lesson by its share of steps passed. */
  percent: number;
  /** Technologies of the job no plugin teaches and no prep lesson covers. */
  uncovered: string[];
}

export interface TrackInput {
  prep: TrackPrep;
  plugins: PathPlugin[];
  installed: Set<string>;
  isPassed: (pluginId: string, stepKey: string) => boolean;
  isStarted?: (pluginId: string, stepKey: string) => boolean;
}

/** A whole plugin matched ("PostgreSQL"): the track takes its most asked-about lessons, this many. */
export const WHOLE_PLUGIN_LESSONS = 3;
/** A narrower match ("window functions"): at most this many lessons. */
export const MATCH_LESSONS = 4;

export const trackLabel = (prep: Pick<TrackPrep, 'company' | 'role'>) =>
  `${prep.company ?? prep.role ?? 'Next'} interview`;

/** The plugin lessons a skill takes into a track. */
function lessonsFor(skill: string, plugins: PathPlugin[]) {
  const out: { plugin: PathPlugin; lessonId: string }[] = [];
  for (const m of matchSkill(skill, plugins)) {
    const plugin = plugins.find((p) => p.manifest.id === m.pluginId);
    if (!plugin) continue;
    const ordered = [...plugin.lessons].sort((a, b) => a.order - b.order);
    const whole = m.lessonIds.length === plugin.lessons.length && plugin.lessons.length > 1;
    const chosen = whole
      ? ordered
          .filter((l) => !l.project)
          .map((l, i) => ({ l, i }))
          .sort((a, b) => b.l.interviewWeight - a.l.interviewWeight || a.i - b.i)
          .slice(0, WHOLE_PLUGIN_LESSONS)
          .sort((a, b) => a.i - b.i)
          .map((x) => x.l)
      : ordered.filter((l) => m.lessonIds.includes(l.id)).slice(0, MATCH_LESSONS);
    for (const l of chosen) out.push({ plugin, lessonId: l.id });
  }
  return out;
}

export function buildTrack(input: TrackInput): LearnTrack {
  const { prep, plugins, installed, isPassed } = input;
  const isStarted = input.isStarted ?? (() => false);
  const items: TrackItem[] = [];
  const byKey = new Map<string, TrackPluginItem>();

  const addPlugin = (
    plugin: PathPlugin,
    lessonId: string,
    skill: string,
    prepLessonId?: string,
  ) => {
    const key = `${plugin.manifest.id}/${lessonId}`;
    const existing = byKey.get(key);
    if (existing) {
      if (!existing.skills.includes(skill)) existing.skills.push(skill);
      if (prepLessonId && !existing.prepLessonIds.includes(prepLessonId))
        existing.prepLessonIds.push(prepLessonId);
      return;
    }
    const lesson = plugin.lessons.find((l) => l.id === lessonId)!;
    const id = plugin.manifest.id;
    const done = lesson.steps.filter((s) => isPassed(id, s.key)).length;
    const started = done > 0 || lesson.steps.some((s) => isStarted(id, s.key));
    const item: TrackPluginItem = {
      kind: 'plugin',
      key,
      pluginId: id,
      pluginTitle: plugin.manifest.title,
      lessonId,
      title: lesson.title,
      state: done === lesson.steps.length ? 'done' : started ? 'started' : 'todo',
      done,
      total: lesson.steps.length,
      minutesLeft: lesson.steps
        .filter((s) => !isPassed(id, s.key))
        .reduce((m, s) => m + (s.minutes ?? 4), 0),
      installed: installed.has(id),
      nextStepKey: lesson.steps.find((s) => !isPassed(id, s.key))?.key ?? null,
      skills: [skill],
      prepLessonIds: prepLessonId ? [prepLessonId] : [],
    };
    byKey.set(key, item);
    items.push(item);
  };

  const covered = new Set<string>();
  for (const lesson of [...prep.lessons].sort((a, b) => a.order - b.order)) {
    const matches = lessonsFor(lesson.topic, plugins);
    covered.add(normalizeSkill(lesson.topic));
    if (matches.length) {
      for (const m of matches) addPlugin(m.plugin, m.lessonId, lesson.topic, lesson.id);
      continue;
    }
    // No plugin teaches it: the prep's own AI-written lesson stays in the track.
    items.push({
      kind: 'prep',
      key: `prep/${lesson.id}`,
      prepLessonId: lesson.id,
      title: lesson.topic,
      area: lesson.area ?? null,
      state: lesson.learnedAt ? 'done' : lesson.status === 'READY' ? 'started' : 'todo',
      status: lesson.status ?? 'PENDING',
    });
  }

  const uncovered: string[] = [];
  for (const tech of prep.technologies) {
    const n = normalizeSkill(tech);
    if (!n || covered.has(n)) continue;
    covered.add(n);
    const matches = lessonsFor(tech, plugins);
    if (!matches.length) {
      uncovered.push(tech);
      continue;
    }
    for (const m of matches) addPlugin(m.plugin, m.lessonId, tech);
  }

  const share = (i: TrackItem) =>
    i.kind === 'plugin' ? (i.total ? i.done / i.total : 0) : i.state === 'done' ? 1 : 0;
  const done = items.filter((i) => i.state === 'done').length;
  const percent = items.length
    ? Math.round((items.reduce((s, i) => s + share(i), 0) / items.length) * 100)
    : 0;
  return {
    prepId: prep.id,
    label: trackLabel(prep),
    scheduledAt: prep.scheduledAt,
    items,
    done,
    total: items.length,
    percent,
    uncovered,
  };
}

/**
 * An interview's readiness, 0-100 (the % in the side menu): its practice
 * questions (answered, weighted by score) and its Learn track count half
 * each; with only one of them, that one. Null with neither.
 */
export function trackReadiness(
  questions: number | null,
  track: Pick<LearnTrack, 'total' | 'percent'> | null,
): number | null {
  const t = track && track.total > 0 ? track.percent : null;
  if (questions === null) return t;
  if (t === null) return questions;
  return Math.round((questions + t) / 2);
}

/** Which interviews each plugin lesson helps: `pluginId/lessonId` → tracks, soonest first. */
export function trackIndex(
  tracks: LearnTrack[],
): Map<string, { prepId: string; label: string; scheduledAt: string }[]> {
  const out = new Map<string, { prepId: string; label: string; scheduledAt: string }[]>();
  const sorted = [...tracks].sort((a, b) => (a.scheduledAt < b.scheduledAt ? -1 : 1));
  for (const t of sorted) {
    for (const i of t.items) {
      if (i.kind !== 'plugin') continue;
      const list = out.get(i.key) ?? [];
      if (!list.some((x) => x.prepId === t.prepId))
        list.push({ prepId: t.prepId, label: t.label, scheduledAt: t.scheduledAt });
      out.set(i.key, list);
    }
  }
  return out;
}

/** The track item to open next: the first started lesson, else the first not done. */
export function nextTrackItem(track: LearnTrack): TrackItem | null {
  return (
    track.items.find((i) => i.state === 'started' && (i.kind === 'prep' || i.installed)) ??
    track.items.find((i) => i.state === 'todo' && (i.kind === 'prep' || i.installed)) ??
    null
  );
}
