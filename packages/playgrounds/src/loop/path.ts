/**
 * The path by goal (approved 2026-12-24): one path across the plugins,
 * built from a goal: the skills in the next interview's job description,
 * or skills the user picks. Lessons whose topics or titles match come in
 * each plugin's own order, grouped into stages.
 */

export interface PathStep {
  key: string;
  title: string;
  minutes?: number;
}

export interface PathLesson {
  id: string;
  title: string;
  order: number;
  interviewWeight: number;
  topics: string[];
  project: boolean;
  steps: PathStep[];
}

export interface PathPlugin {
  manifest: { id: string; title: string; topics: string[]; notFor?: string[] };
  lessons: PathLesson[];
}

/** `Next.js` → `nextjs`, `PostgreSQL` → `postgresql`, `Node.js` → `node`. */
export function normalizeSkill(skill: string): string {
  const s = skill
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/\.js\b/g, 'js')
    .replace(/[^a-z0-9+#]+/g, ' ')
    .trim();
  const ALIASES: Record<string, string> = {
    postgres: 'postgresql',
    psql: 'postgresql',
    pg: 'postgresql',
    nodejs: 'node',
    'node js': 'node',
    nextjs: 'nextjs',
    'next js': 'nextjs',
    gql: 'graphql',
    'apollo graphql': 'graphql',
    'apollo server': 'graphql',
    'sql databases': 'sql',
    'relational databases': 'sql',
    rdbms: 'sql',
  };
  return ALIASES[s] ?? s;
}

const words = (s: string) =>
  new Set(
    normalizeSkill(s)
      .split(' ')
      .filter((w) => w.length > 2),
  );

export interface SkillMatch {
  skill: string;
  pluginId: string;
  /** Lessons it matches; all of a plugin's lessons when the skill is the plugin's topic. */
  lessonIds: string[];
}

/**
 * Which plugin lessons a skill points at. A skill can match several plugins.
 * "PostgreSQL" is a whole plugin's topic, so every lesson of it; "window
 * functions" or "GraphQL fragments" name lessons or steps, so only those.
 */
export function matchSkill(skill: string, plugins: PathPlugin[]): SkillMatch[] {
  const n = normalizeSkill(skill);
  if (!n) return [];
  const out: SkillMatch[] = [];
  for (const p of plugins) {
    const topics = [...p.manifest.topics, p.manifest.id].map(normalizeSkill);
    const parts = n.split(' ');
    // "Tailwind CSS" names the CSS plugin's topic, but is about something else.
    if ((p.manifest.notFor ?? []).some((w) => parts.includes(normalizeSkill(w)))) continue;
    const isTopic = topics.includes(n);
    const namesTopic = topics.some((t) => t.length > 2 && parts.includes(t));
    // The words left once the plugin's own topic is taken out ("fragments").
    const want = new Set([...words(skill)].filter((w) => !(namesTopic && topics.includes(w))));
    const lessons = isTopic
      ? []
      : p.lessons.filter((l) => {
          if (l.topics.map(normalizeSkill).includes(n)) return true;
          const have = new Set([...words(l.title), ...l.steps.flatMap((s) => [...words(s.title)])]);
          return want.size > 0 && [...want].every((w) => have.has(w));
        });
    if (lessons.length) {
      out.push({ skill, pluginId: p.manifest.id, lessonIds: lessons.map((l) => l.id) });
    } else if (isTopic || namesTopic) {
      out.push({ skill, pluginId: p.manifest.id, lessonIds: p.lessons.map((l) => l.id) });
    }
  }
  return out;
}

export type PathItemState = 'done' | 'started' | 'todo';

export interface PathItem {
  pluginId: string;
  pluginTitle: string;
  lessonId: string;
  title: string;
  state: PathItemState;
  done: number;
  total: number;
  minutesLeft: number;
  installed: boolean;
  /** The goal skills it serves. */
  skills: string[];
  /** The first step not passed yet. */
  nextStepKey: string | null;
}

export interface PathStage {
  id: 'foundations' | 'core' | 'next' | 'stretch';
  title: string;
  items: PathItem[];
}

export interface GoalPath {
  stages: PathStage[];
  /** Goal skills no plugin covers yet. */
  uncovered: string[];
}

/** How many not-started lessons the "Core for this job" stage takes. */
const CORE_SIZE = 3;

export function buildGoalPath(
  skills: string[],
  plugins: PathPlugin[],
  installed: Set<string>,
  isPassed: (pluginId: string, stepKey: string) => boolean,
  isStarted: (pluginId: string, stepKey: string) => boolean = () => false,
): GoalPath {
  const bySkill = new Map<string, Set<string>>(); // "plugin/lesson" → skills
  const uncovered: string[] = [];
  for (const skill of skills) {
    const matches = matchSkill(skill, plugins);
    if (!matches.length) uncovered.push(skill);
    for (const m of matches) {
      for (const id of m.lessonIds) {
        const key = `${m.pluginId}/${id}`;
        if (!bySkill.has(key)) bySkill.set(key, new Set());
        bySkill.get(key)!.add(skill);
      }
    }
  }

  const items: (PathItem & { weight: number; project: boolean })[] = [];
  for (const p of plugins) {
    for (const l of [...p.lessons].sort((a, b) => a.order - b.order)) {
      const skillsFor = bySkill.get(`${p.manifest.id}/${l.id}`);
      if (!skillsFor) continue;
      const done = l.steps.filter((s) => isPassed(p.manifest.id, s.key)).length;
      const started = done > 0 || l.steps.some((s) => isStarted(p.manifest.id, s.key));
      const next = l.steps.find((s) => !isPassed(p.manifest.id, s.key));
      items.push({
        pluginId: p.manifest.id,
        pluginTitle: p.manifest.title,
        lessonId: l.id,
        title: l.title,
        state: done === l.steps.length ? 'done' : started ? 'started' : 'todo',
        done,
        total: l.steps.length,
        minutesLeft: l.steps
          .filter((s) => !isPassed(p.manifest.id, s.key))
          .reduce((m, s) => m + (s.minutes ?? 4), 0),
        installed: installed.has(p.manifest.id),
        skills: [...skillsFor],
        nextStepKey: next?.key ?? null,
        weight: l.interviewWeight,
        project: l.project,
      });
    }
  }

  const stage = (id: PathStage['id'], title: string): PathStage => ({ id, title, items: [] });
  const foundations = stage('foundations', 'Foundations');
  const core = stage('core', 'Core for this job');
  const next = stage('next', 'Next up');
  const stretch = stage('stretch', 'Stretch');
  // Not-started lessons: the most asked about first, keeping each plugin's order among equals.
  const todo = items
    .filter((i) => i.state === 'todo')
    .map((i, index) => ({ i, index }))
    .sort((a, b) => b.i.weight - a.i.weight || a.index - b.index)
    .map((x) => x.i);
  for (const i of items) {
    if (i.state === 'done') foundations.items.push(i);
    else if (i.state === 'started') core.items.push(i);
  }
  for (const i of todo) {
    if (i.project || i.weight <= 1) stretch.items.push(i);
    else if (core.items.length < CORE_SIZE && i.installed && i.weight >= 3) core.items.push(i);
    else next.items.push(i);
  }
  const clean = ({
    weight: _w,
    project: _p,
    ...rest
  }: PathItem & { weight: number; project: boolean }) => rest;
  return {
    stages: [foundations, core, next, stretch].map((s) => ({
      ...s,
      items: (s.items as (PathItem & { weight: number; project: boolean })[]).map(clean),
    })),
    uncovered,
  };
}

/** Readiness for one goal skill: the share of its matched steps passed. */
export function skillReadiness(
  skill: string,
  plugins: PathPlugin[],
  isPassed: (pluginId: string, stepKey: string) => boolean,
): { skill: string; percent: number; covered: boolean } {
  const matches = matchSkill(skill, plugins);
  let total = 0;
  let done = 0;
  for (const m of matches) {
    const plugin = plugins.find((p) => p.manifest.id === m.pluginId)!;
    for (const l of plugin.lessons.filter((x) => m.lessonIds.includes(x.id))) {
      for (const s of l.steps) {
        total++;
        if (isPassed(m.pluginId, s.key)) done++;
      }
    }
  }
  return { skill, percent: total ? Math.round((done / total) * 100) : 0, covered: total > 0 };
}
