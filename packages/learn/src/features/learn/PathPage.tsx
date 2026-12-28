import {
  nextTrackItem,
  type LearnSummary,
  type LearnTrack,
  type PathItem,
} from '@offerpath/playgrounds';
import type { CataloguePlugin } from '@offerpath/plugins';
import { Button, PageLayout, TagInput } from '@offerpath/ui';
import { useState } from 'react';

import { LearnLink, learnPaths, useLearnNavigate } from '../../context';

import { installedIds, progressMap, useCatalogue, useInstall, useLearnSummary } from './data';
import { goalPathFor, useLearnGoal, usePickedSkills, type LearnGoal } from './goal';
import { lessonState } from './outline';
import { Bar, RunsBadge } from './parts';
import { trackLine } from './LearnTrack';
import { useLearnDark } from './theme';
import { interviewDay, useLearnTracks } from './tracks';

const STAGE_STATUS: Record<string, string> = {
  foundations: 'Done',
  core: 'You are here',
  next: 'Next up',
  stretch: 'After the interview',
};

/**
 * `/learn/path`: one path across the plugins, by goal (the next interview's
 * skills, or skills you pick), by interview (each upcoming interview's Learn
 * track), or plugin by plugin. The old Roadmap is merged in here
 * (docs/surfaces.md): `/roadmap` redirects to this page.
 */
export function LearnPathPage() {
  useLearnDark();
  const [view, setView] = useState<'goal' | 'interviews' | 'plugin'>('goal');
  const { tracks } = useLearnTracks();
  const [picked, setPicked] = usePickedSkills();
  const goal = useLearnGoal(picked);
  const summary = useLearnSummary();
  const all = useCatalogue();
  const installed = installedIds(summary.data);

  return (
    <PageLayout
      className="lp-page"
      eyebrow="Learn"
      title="Your path"
      subtitle="What to learn next for your goal: the skills of your next interview, or skills you pick, as plugin lessons in a sensible order."
      actions={
        <div className="row g2 wrap" role="group" aria-label="Path view">
          <button
            type="button"
            className="lp-filter"
            aria-pressed={view === 'goal'}
            onClick={() => setView('goal')}
          >
            {goal.kind === 'interview' ? `By goal: ${goal.label}` : 'By goal'}
          </button>
          <button
            type="button"
            className="lp-filter"
            aria-pressed={view === 'interviews'}
            onClick={() => setView('interviews')}
          >
            By interview{tracks.length ? ` · ${tracks.length}` : ''}
          </button>
          <button
            type="button"
            className="lp-filter"
            aria-pressed={view === 'plugin'}
            onClick={() => setView('plugin')}
          >
            By plugin
          </button>
        </div>
      }
    >
      {view === 'goal' ? (
        <div className="row g5 wrap items-start">
          <div className="col g4" style={{ flex: '3 1 560px', minWidth: 0 }}>
            {goal.kind === 'interview' && goal.prep && (
              <div className="lp-note">
                <span className="t-body">
                  Goal: {goal.label}. Skills from the job:{' '}
                  {goal.skills.join(', ') || 'none listed yet'}.
                </span>
                <LearnLink to={learnPaths.interviewPrep(goal.prep.id)}>Open the prep</LearnLink>
              </div>
            )}
            <div className="lp-card">
              <strong>
                {goal.kind === 'interview' ? 'Add skills of your own' : 'Skills you want to learn'}
              </strong>
              <TagInput
                aria-label="Skills"
                value={picked}
                onChange={setPicked}
                placeholder="e.g. window functions, GraphQL, indexes"
              />
              <span className="t-caption lp-faint">
                {goal.kind === 'interview'
                  ? 'Used when no interview is coming.'
                  : 'With an interview in a prep, the path follows its job instead.'}
              </span>
            </div>
            {goal.kind === 'none' ? (
              <div className="lp-card">
                <p className="t-body lp-muted" style={{ margin: 0 }}>
                  Add a skill above, or prepare for an interview, and the path picks the lessons for
                  it. Until then, &quot;By plugin&quot; shows every lesson in order.
                </p>
              </div>
            ) : (
              <GoalStages goal={goal} plugins={all} summary={summary.data} />
            )}
          </div>
          <aside className="lp-card" style={{ flex: '2 1 320px', maxWidth: 460 }}>
            <h2 style={{ fontSize: 17 }}>How the path is made</h2>
            <ul className="col g2 t-small lp-muted" style={{ margin: 0, paddingLeft: 18 }}>
              <li>
                <strong className="text-primary-c">From a goal.</strong> An interview, or a skill
                you choose. Offerpath matches its skills to plugin lessons.
              </li>
              <li>
                <strong className="text-primary-c">In a sensible order.</strong> Basics before what
                builds on them, as each plugin orders its lessons; the most asked about first.
              </li>
              <li>
                <strong className="text-primary-c">Ending in a project.</strong> Each plugin
                finishes with a small project that uses everything.
              </li>
            </ul>
            <p className="t-small lp-muted" style={{ margin: 0 }}>
              No interview coming? The path follows the skills you chose.
            </p>
          </aside>
        </div>
      ) : view === 'interviews' ? (
        <InterviewTracks tracks={tracks} />
      ) : (
        <div className="col g4">
          {all.map((p) => {
            const map = progressMap(summary.data, p.manifest.id);
            const steps = p.lessons.flatMap((l) => l.steps);
            const done = p.lessons.filter((l) => lessonState(l, map).state === 'done').length;
            return (
              <section key={p.manifest.id} className="lp-card" aria-label={p.manifest.title}>
                <div className="row justify-between items-center g3 wrap">
                  <h2 style={{ fontSize: 18 }}>
                    <LearnLink to={learnPaths.learnPlugin(p.manifest.id)}>
                      {p.manifest.title}
                    </LearnLink>{' '}
                    · {done} of {p.lessons.length} lessons
                  </h2>
                  <span className="row g3 items-center">
                    {!installed.has(p.manifest.id) && (
                      <span className="t-small text-warning">Not installed</span>
                    )}
                    <RunsBadge offline={p.manifest.offline} kind={p.manifest.runtime.kind} />
                  </span>
                </div>
                <div className="lp-grid-sm">
                  {p.lessons.map((l) => {
                    const st = lessonState(l, map);
                    return (
                      <LearnLink
                        key={l.id}
                        to={learnPaths.learnLesson(p.manifest.id, l.id)}
                        className="lp-path-item"
                      >
                        <div className="col g2 w-full">
                          <div className="row justify-between g2">
                            <span className="t-small" style={{ fontWeight: 600 }}>
                              {l.title}
                            </span>
                            <span className="t-caption lp-muted">
                              {st.done} / {st.total}
                            </span>
                          </div>
                          <Bar percent={(st.done / st.total) * 100} done={st.state === 'done'} />
                        </div>
                      </LearnLink>
                    );
                  })}
                </div>
                <span className="t-caption lp-faint">{steps.length} steps in all</span>
              </section>
            );
          })}
        </div>
      )}
    </PageLayout>
  );
}

/** Each upcoming interview's Learn track, with what comes next on it. */
function InterviewTracks({ tracks }: { tracks: LearnTrack[] }) {
  if (!tracks.length) {
    return (
      <div className="lp-card">
        <p className="t-body lp-muted" style={{ margin: 0 }}>
          No interview coming. When you record one, its &quot;Learn first&quot; becomes a Learn
          track here, with the lessons the job asks for.
        </p>
      </div>
    );
  }
  return (
    <div className="lp-grid">
      {tracks.map((t) => {
        const next = nextTrackItem(t);
        return (
          <section key={t.prepId} className="lp-card" aria-label={`Track: ${t.label}`}>
            <div className="lp-eyebrow" style={{ color: 'var(--needs-you-text)' }}>
              Track · {t.label} · {interviewDay(t.scheduledAt)}
            </div>
            <strong>{trackLine(t)}</strong>
            <Bar percent={t.percent} done={t.total > 0 && t.done === t.total} />
            {next ? (
              <span className="t-small lp-muted">
                Next: {next.kind === 'plugin' ? `${next.pluginTitle} · ${next.title}` : next.title}
              </span>
            ) : (
              <span className="t-small lp-muted">Every lesson on this track is done.</span>
            )}
            <div>
              <LearnLink to={learnPaths.learnTrack(t.prepId)} className="btn btn-secondary">
                Open the track
              </LearnLink>
            </div>
          </section>
        );
      })}
    </div>
  );
}

function GoalStages({
  goal,
  plugins: all,
  summary,
}: {
  goal: LearnGoal;
  plugins: CataloguePlugin[];
  summary: LearnSummary | undefined;
}) {
  const navigate = useLearnNavigate();
  const install = useInstall();
  const path = goalPathFor(goal, all, summary);
  const open = (i: PathItem) => {
    const stepId = i.nextStepKey?.split('/')[1];
    navigate(learnPaths.learnLesson(i.pluginId, i.lessonId, stepId));
  };
  return (
    <>
      {path.stages
        .filter((s) => s.items.length)
        .map((stage, n) => (
          <section
            key={stage.id}
            className={`lp-card lp-stage${stage.id === 'core' ? ' is-here' : ''}`}
            aria-label={stage.title}
          >
            <div className="row justify-between items-center g3 wrap">
              <h2 style={{ fontSize: 17 }}>
                {n + 1} · {stage.title}
              </h2>
              <span
                className="t-small"
                style={{
                  color:
                    stage.id === 'foundations'
                      ? 'var(--success)'
                      : stage.id === 'core'
                        ? 'var(--primary-hover)'
                        : 'var(--text-secondary)',
                }}
              >
                {stage.id === 'next' || stage.id === 'core'
                  ? `${STAGE_STATUS[stage.id]} · about ${minutesText(stage.items.reduce((m, i) => m + i.minutesLeft, 0))}`
                  : STAGE_STATUS[stage.id]}
              </span>
            </div>
            <div className="lp-grid-sm">
              {stage.items.map((i) =>
                i.installed ? (
                  <button
                    key={`${i.pluginId}/${i.lessonId}`}
                    type="button"
                    className="lp-path-item"
                    onClick={() => open(i)}
                  >
                    <PathMark state={i.state} />
                    <span className="col g1" style={{ minWidth: 0 }}>
                      <span className="t-small" style={{ fontWeight: 600 }}>
                        {i.pluginTitle} · {i.title}
                      </span>
                      <span className="t-caption lp-muted">
                        {i.state === 'done'
                          ? `${i.total} steps done`
                          : i.state === 'started'
                            ? `step ${i.done + 1} of ${i.total} · ~${i.minutesLeft} min left`
                            : `${i.total} steps · ~${i.minutesLeft} min`}
                      </span>
                    </span>
                  </button>
                ) : (
                  <div key={`${i.pluginId}/${i.lessonId}`} className="lp-path-item">
                    <PathMark state="todo" />
                    <span className="col g1" style={{ minWidth: 0 }}>
                      <span className="t-small" style={{ fontWeight: 600 }}>
                        {i.pluginTitle} · {i.title}
                      </span>
                      <span className="row g2 items-center t-caption lp-muted">
                        {i.pluginTitle} is not installed
                        <Button
                          size="xs"
                          variant="secondary"
                          loading={install.isPending}
                          onClick={() => install.mutate({ pluginId: i.pluginId, install: true })}
                        >
                          Install
                        </Button>
                      </span>
                    </span>
                  </div>
                ),
              )}
            </div>
          </section>
        ))}
      {path.uncovered.length > 0 && (
        <p className="t-small lp-muted" style={{ margin: 0 }}>
          No plugin covers {path.uncovered.join(', ')} yet. The interview&apos;s Learn track keeps
          its own lessons for them.
        </p>
      )}
    </>
  );
}

function PathMark({ state }: { state: PathItem['state'] }) {
  return (
    <span
      aria-hidden
      className={
        state === 'done' ? 'lp-mark-done' : state === 'started' ? 'lp-mark-current' : 'lp-mark-todo'
      }
      style={{ fontWeight: 700, width: 14 }}
    >
      {state === 'done' ? '✓' : state === 'started' ? '●' : '○'}
    </span>
  );
}

function minutesText(m: number): string {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}
