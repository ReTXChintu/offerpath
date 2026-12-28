import {
  daysFromTo,
  skillReadiness,
  weekStart,
  type StepProgressView,
} from '@offerpath/playgrounds';

import { PageLayout } from '@offerpath/ui';
import type { ReactNode } from 'react';

import { LearnLink, learnPaths } from '../../context';
import { SOURCE_NAME, useReviewQueue } from '../review/data';

import { progressMap, useCatalogue, useLearnSummary } from './data';
import { useLearnGoal } from './goal';
import { findRef, isPassed } from './outline';
import { useLearnDark } from './theme';
import { interviewDay, interviewReadiness, useLearnTracks } from './tracks';

const REASON: Record<string, string> = {
  FAILED: 'failed the checks more than twice',
  HINT: 'opened a hint',
  SOLUTION: 'opened the solution',
  EXPLAIN_LOW: 'explaining it back was hard',
  UPDATED: 'the step changed in an update',
};

/** Passed without a red run, a hint or the solution. */
export const firstTry = (p: StepProgressView) =>
  p.status === 'PASSED' && p.attempts === 0 && p.hintsUsed === 0 && !p.solutionSeen;

const percent = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : '–');

function relativeDay(iso: string, today: string): string {
  const days = daysFromTo(iso.slice(0, 10), today);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return `${days} days ago`;
}

function dueText(iso: string, today: string): string {
  const days = daysFromTo(today, iso.slice(0, 10));
  if (days <= 0) return 'today';
  if (days === 1) return 'tomorrow';
  return `in ${days} days`;
}

function hoursText(minutes: number): string {
  if (minutes < 60) return `${minutes} m`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} m`;
}

/**
 * `/progress`: the one Progress page (docs/surfaces.md: the old Progress and
 * Learn's progress merged; `/learn/progress` redirects here). Learning:
 * totals, each upcoming interview's readiness and Learn track, readiness by
 * the goal's skills, what waits in Review, the last five weeks and a table
 * per plugin. Then the hunt's funnel, which the host passes in (`hunt`):
 * the desktop reads its own store, the web what the desktop synced.
 */
export function LearnProgressPage({ hunt }: { hunt?: ReactNode } = {}) {
  useLearnDark();
  const { tracks, preps } = useLearnTracks();
  const queue = useReviewQueue();
  const summary = useLearnSummary();
  const all = useCatalogue();
  const goal = useLearnGoal();
  const s = summary.data;
  const today = s?.today.date ?? new Date().toISOString().slice(0, 10);
  const passed = (s?.progress ?? []).filter((p) => p.status === 'PASSED');
  const monday = weekStart(today);
  const weekMinutes = (s?.days ?? [])
    .filter((d) => d.date >= monday)
    .reduce((m, d) => m + d.minutes, 0);
  const maps = new Map(all.map((p) => [p.manifest.id, progressMap(s, p.manifest.id)]));
  const readiness = goal.skills.map((skill) =>
    skillReadiness(skill, all, (pluginId, key) => isPassed(maps.get(pluginId)?.get(key))),
  );
  const reviewDue = queue.data?.due ?? 0;
  const weak = (s?.review ?? [])
    .map((r) => {
      const plugin = all.find((p) => p.manifest.id === r.pluginId);
      const ref = plugin ? findRef(plugin, r.stepId) : null;
      return ref ? { r, ref } : null;
    })
    .filter((x) => x !== null);

  return (
    <PageLayout
      className="lp-page"
      eyebrow="You"
      title="Progress"
      subtitle="Learning and the hunt in one place: steps done, how ready you are for each interview, what comes back in Review, and the hunt from found jobs to offers."
    >
      <h2 className="t-h2" style={{ margin: 0 }}>
        Learning
      </h2>
      <section aria-label="Totals" className="lp-grid-sm">
        <Metric value={String(passed.length)} label="steps done" />
        <Metric value={hoursText(weekMinutes)} label="this week" />
        <Metric
          value={`${s?.streak.current ?? 0} ${s?.streak.current === 1 ? 'day' : 'days'}`}
          label="streak"
        />
        <Metric
          value={percent(passed.filter(firstTry).length, passed.length)}
          label="checks passed on the first try"
        />
        <Metric value={String(reviewDue)} label="cards due in Review" />
      </section>

      {preps.length > 0 ? (
        <section aria-labelledby="lp-int-h" className="lp-card">
          <div className="row justify-between items-center g3 wrap">
            <h2 id="lp-int-h" style={{ fontSize: 17 }}>
              Interviews coming up
            </h2>
            <span className="t-small lp-muted">
              practice questions and the Learn track, half each
            </span>
          </div>
          {preps.map((prep) => {
            const track = tracks.find((t) => t.prepId === prep.id) ?? null;
            const ready = interviewReadiness(prep, track);
            return (
              <div
                key={prep.id}
                className="lp-skill-row"
                aria-label={`${prep.company ?? prep.role ?? 'Interview'}: ${ready ?? 0}% ready`}
              >
                <LearnLink to={learnPaths.learnTrack(prep.id)}>
                  {prep.company ?? prep.role ?? 'Interview'} · {interviewDay(prep.scheduledAt)}
                </LearnLink>
                <div className="lp-bar" style={{ height: 8 }}>
                  <div
                    style={{
                      width: `${ready ?? 0}%`,
                      background: (ready ?? 0) >= 50 ? 'var(--success)' : 'var(--warning)',
                    }}
                  />
                </div>
                <span className="lp-muted" style={{ textAlign: 'right' }}>
                  {ready === null ? '–' : `${ready}%`}
                  {track && track.total ? ` · track ${track.done}/${track.total}` : ''}
                </span>
              </div>
            );
          })}
        </section>
      ) : null}

      <div className="row g5 wrap items-start">
        <section
          aria-labelledby="lp-ready-h"
          className="lp-card"
          style={{ flex: '3 1 520px', minWidth: 0 }}
        >
          <div className="row justify-between items-center g3 wrap">
            <h2 id="lp-ready-h" style={{ fontSize: 17 }}>
              {goal.kind === 'interview' ? `Ready for the ${goal.label}?` : 'Ready for your goal?'}
            </h2>
            <span className="t-small lp-muted">
              {goal.kind === 'interview' ? 'by the skills the job asks for' : 'by your skills'}
            </span>
          </div>
          {readiness.length ? (
            readiness.map((r) => (
              <div key={r.skill} className="lp-skill-row" aria-label={`${r.skill}: ${r.percent}%`}>
                <span>{r.skill}</span>
                <div className="lp-bar" style={{ height: 8 }}>
                  <div
                    style={{
                      width: `${r.percent}%`,
                      background: r.percent >= 50 ? 'var(--success)' : 'var(--warning)',
                    }}
                  />
                </div>
                <span className="lp-muted" style={{ textAlign: 'right' }}>
                  {r.covered ? `${r.percent}%` : 'no plugin'}
                </span>
              </div>
            ))
          ) : (
            <p className="t-body lp-muted" style={{ margin: 0 }}>
              Prepare for an interview, or pick skills on{' '}
              <LearnLink to={learnPaths.learnPath}>Your path</LearnLink>, to see how ready you are.
            </p>
          )}
          <p className="t-caption lp-faint" style={{ margin: 0 }}>
            A skill fills up as you pass the plugin lessons that teach it.
          </p>
        </section>

        <section
          aria-labelledby="lp-weak-h"
          className="lp-card"
          style={{ flex: '2 1 340px', minWidth: 0 }}
        >
          <div className="row justify-between items-center g3 wrap">
            <h2 id="lp-weak-h" style={{ fontSize: 17 }}>
              Weak spots
            </h2>
            <LearnLink to={learnPaths.review}>
              {reviewDue ? `Review ${reviewDue} due` : 'Open Review'}
            </LearnLink>
          </div>
          {queue.data && reviewDue > 0 ? (
            <p className="t-small lp-muted" style={{ margin: 0 }}>
              Due now:{' '}
              {Object.entries(queue.data.bySource)
                .filter(([, n]) => n > 0)
                .map(([source, n]) => `${SOURCE_NAME[source as keyof typeof SOURCE_NAME]} ${n}`)
                .join(' · ')}
            </p>
          ) : null}
          {weak.length ? (
            weak.map(({ r, ref }) => (
              <div key={`${r.pluginId}/${r.stepId}`} className="lp-row">
                <span className="col g1" style={{ minWidth: 0 }}>
                  <LearnLink
                    to={learnPaths.learnLesson(ref.plugin.manifest.id, ref.lesson.id, ref.step.id)}
                  >
                    {ref.plugin.manifest.title} · {ref.step.title}
                  </LearnLink>
                  <span className="t-caption lp-muted">{REASON[r.reason] ?? r.reason}</span>
                </span>
                <span
                  className="t-caption"
                  style={{ color: 'var(--warning)', whiteSpace: 'nowrap' }}
                >
                  {dueText(r.dueAt, today)}
                </span>
              </div>
            ))
          ) : (
            <p className="t-body lp-muted" style={{ margin: 0 }}>
              None yet. A step you found hard comes back here for review.
            </p>
          )}
        </section>
      </div>

      <div className="row g5 wrap items-start">
        <section
          aria-labelledby="lp-days-h"
          className="lp-card"
          style={{ flex: '2 1 420px', minWidth: 0 }}
        >
          <h2 id="lp-days-h" style={{ fontSize: 17 }}>
            Last 5 weeks
          </h2>
          <div
            className="lp-cal"
            role="img"
            aria-label={`${(s?.days ?? []).filter((d) => d.goalMet).length} days with the goal met in the last 5 weeks`}
          >
            {(s?.days ?? []).map((d) => (
              <div
                key={d.date}
                title={`${d.date}: ${d.minutes} min`}
                className={`${d.goalMet ? 'is-met' : d.minutes ? 'is-some' : ''}${d.date === today ? ' is-today' : ''}`}
              />
            ))}
          </div>
          <span className="t-caption lp-muted">
            Green: goal met. Pale: some practice. Dark: none.
          </span>
        </section>

        <section
          aria-labelledby="lp-plug-h"
          className="lp-card"
          style={{ flex: '3 1 520px', minWidth: 0 }}
        >
          <h2 id="lp-plug-h" style={{ fontSize: 17 }}>
            By plugin
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table className="lp-table">
              <thead>
                <tr>
                  <th>Plugin</th>
                  <th>Steps</th>
                  <th>First try</th>
                  <th>Last studied</th>
                </tr>
              </thead>
              <tbody>
                {all.map((p) => {
                  const rows = (s?.progress ?? []).filter((x) => x.pluginId === p.manifest.id);
                  const done = rows.filter((x) => x.status === 'PASSED');
                  const total = p.lessons.reduce((n, l) => n + l.steps.length, 0);
                  const last = rows.reduce((m, x) => (x.lastAt > m ? x.lastAt : m), '');
                  return (
                    <tr key={p.manifest.id}>
                      <td>
                        <LearnLink to={learnPaths.learnPlugin(p.manifest.id)}>
                          {p.manifest.title}
                        </LearnLink>
                      </td>
                      <td>
                        {done.length} / {total}
                      </td>
                      <td>{percent(done.filter(firstTry).length, done.length)}</td>
                      <td className="lp-muted">{last ? relativeDay(last, today) : 'not yet'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {hunt ? (
        <section aria-labelledby="lp-hunt-h" className="col g3">
          <h2 id="lp-hunt-h" className="t-h2" style={{ margin: 0 }}>
            Hunt
          </h2>
          {hunt}
        </section>
      ) : null}
    </PageLayout>
  );
}

function Metric({ value, label }: { value: string; label: string }) {
  return (
    <div className="lp-card" style={{ padding: 16, gap: 4 }}>
      <div className="lp-metric">{value}</div>
      <div className="t-small lp-muted">{label}</div>
    </div>
  );
}
