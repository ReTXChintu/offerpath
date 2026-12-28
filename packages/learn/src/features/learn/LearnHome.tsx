import { Alert, Button, Spinner } from '@offerpath/ui';
import type { CataloguePlugin } from '@offerpath/plugins';

import { describeError } from '../../components/AiOffline';
import { LearnLink, learnPaths, useLearnNavigate } from '../../context';

import { installedIds, progressMap, useCatalogue, useInstall, useLearnSummary } from './data';
import { goalPathFor, useLearnGoal } from './goal';
import { continueTarget, pluginCounts, stepMinutes } from './outline';
import { Bar, GoalRing, RunsBadge } from './parts';
import { useLearnDark } from './theme';
import { interviewDay, useLearnTracks } from './tracks';
import { showCard, useReviewQueue } from '../review/data';
import { prose } from './LessonAi';

/**
 * `/learn` (canvas "Learn home"): today's goal and streak, then three cards:
 * where to pick up, the next interview's Learn track, and the Review queue
 * (every mistake, with where it came from); then the installed plugins and
 * the last explain-it-back gap. Learn is dark unless the user chose Light.
 */
export function LearnHome() {
  useLearnDark();
  const navigate = useLearnNavigate();
  const summary = useLearnSummary();
  const all = useCatalogue();
  const installed = installedIds(summary.data);
  const plugins = all.filter((p) => installed.has(p.manifest.id));
  const target = continueTarget(summary.data, plugins);
  const s = summary.data;

  return (
    <div className="lp-page">
      <header className="lp-header">
        <div className="col g1">
          <h1>Learn</h1>
          <p className="t-body lp-muted" style={{ margin: 0 }}>
            Small steps, real code, checks as you type. Every lesson shows which interview it helps.
          </p>
        </div>
        {s && (
          <div className="lp-stats">
            <div className="lp-stat">
              <GoalRing minutes={s.today.minutes} goal={s.goalMinutes} />
              <div>
                <strong>
                  {s.today.minutes} / {s.goalMinutes} min
                </strong>
                <span>{s.today.goalMet ? 'goal met today' : "today's goal"}</span>
              </div>
            </div>
            <div className="lp-stat">
              <div>
                <strong>{s.streak.current}-day streak</strong>
                <span>
                  {s.streak.freeDaysLeft === 1
                    ? '1 free day left this week'
                    : `${s.streak.freeDaysLeft} free days left this week`}
                </span>
              </div>
            </div>
          </div>
        )}
      </header>

      {summary.isLoading && (
        <div className="row g2 items-center lp-muted">
          <Spinner /> Loading your progress…
        </div>
      )}
      {summary.isError && (
        <Alert status="warning" title="Progress didn't load">
          {describeError(summary.error)} The lessons still work; progress is saved once the server
          answers.
        </Alert>
      )}

      <section aria-label="Pick up where you left off" className="lp-grid">
        <article className="lp-card is-primary">
          <div className="lp-eyebrow" style={{ color: 'var(--primary-hover)' }}>
            {target && s?.progress.some((p) => p.stepId === target.step.key) ? 'Continue' : 'Start'}
          </div>
          {target ? (
            <>
              <h2 style={{ fontSize: 19 }}>
                {target.plugin.manifest.title} · {target.lesson.title}
              </h2>
              <p className="t-body lp-muted" style={{ margin: 0 }}>
                Step {target.index} of {target.lesson.steps.length}: {target.step.title}
              </p>
              <Bar percent={((target.index - 1) / target.lesson.steps.length) * 100} />
              <div>
                <Button
                  variant="primary"
                  onClick={() =>
                    navigate(
                      learnPaths.learnLesson(
                        target.plugin.manifest.id,
                        target.lesson.id,
                        target.step.id,
                      ),
                    )
                  }
                >
                  Continue · ~{stepMinutes(target.step)} min
                </Button>
              </div>
            </>
          ) : (
            <>
              <h2 style={{ fontSize: 19 }}>
                {plugins.length ? 'Everything is done' : 'No plugins yet'}
              </h2>
              <p className="t-body lp-muted" style={{ margin: 0 }}>
                {plugins.length
                  ? 'Every step of your plugins passes. Add another plugin to keep going.'
                  : 'Install a plugin to start learning by doing.'}
              </p>
              <div>
                <LearnLink to={learnPaths.learnPlugins} className="btn btn-primary">
                  Browse plugins
                </LearnLink>
              </div>
            </>
          )}
        </article>

        <TrackCard />
        <ReviewCard />
      </section>

      <section aria-labelledby="lp-plugins-h" className="col g4">
        <div className="row justify-between items-center g3 wrap">
          <h2 id="lp-plugins-h" className="t-h3" style={{ margin: 0 }}>
            Your plugins
          </h2>
          <div className="row g4">
            <LearnLink to={learnPaths.learnPath}>Your path</LearnLink>
            <LearnLink to={learnPaths.learnProgress}>Progress</LearnLink>
            <LearnLink to={learnPaths.learnPlugins}>Browse all plugins</LearnLink>
          </div>
        </div>
        <div className="lp-grid-sm">
          {plugins.map((p) => (
            <PluginCard
              key={p.manifest.id}
              plugin={p}
              onOpen={() => navigate(learnPaths.learnPlugin(p.manifest.id))}
              counts={pluginCounts(p, progressMap(s, p.manifest.id))}
            />
          ))}
        </div>
      </section>

      <ExplainGap />
    </div>
  );
}

/**
 * The next interview's Learn track: its next lessons, with Add for a
 * plugin not installed. Without an interview, the path by chosen skills.
 */
function TrackCard() {
  const { tracks } = useLearnTracks();
  const install = useInstall();
  const track = tracks[0];
  if (!track || track.total === 0) return <InterviewCard />;
  const items = [
    ...track.items.filter((i) => i.state === 'started'),
    ...track.items.filter((i) => i.state === 'todo'),
    ...track.items.filter((i) => i.state === 'done'),
  ].slice(0, 3);
  return (
    <article className="lp-card" aria-label={`Track: ${track.label}`}>
      <div className="lp-eyebrow" style={{ color: 'var(--needs-you-text)' }}>
        Track · {track.label} · {interviewDay(track.scheduledAt)}
      </div>
      <p className="t-small lp-muted" style={{ margin: 0 }}>
        From the job description. Same lessons as the interview&apos;s Learn first · {track.done} of{' '}
        {track.total} done.
      </p>
      {items.map((i) => (
        <div key={i.key} className="lp-row">
          {i.kind === 'plugin' ? (
            i.installed ? (
              <LearnLink
                to={learnPaths.learnLesson(i.pluginId, i.lessonId, i.nextStepKey?.split('/')[1])}
              >
                {i.pluginTitle} · {i.title}
              </LearnLink>
            ) : (
              <span>
                {i.pluginTitle} · {i.title}
              </span>
            )
          ) : (
            <LearnLink to={learnPaths.learnTrack(track.prepId)}>{i.title}</LearnLink>
          )}
          {i.state === 'done' ? (
            <span style={{ color: 'var(--success)' }}>done</span>
          ) : i.kind === 'plugin' && !i.installed ? (
            <Button
              size="xs"
              variant="ghost"
              onClick={() => install.mutate({ pluginId: i.pluginId, install: true })}
            >
              Add {i.pluginTitle}
            </Button>
          ) : (
            <span className="lp-faint">
              {i.kind === 'prep'
                ? 'written lesson'
                : i.state === 'started'
                  ? `step ${i.done + 1} of ${i.total}`
                  : 'not started'}
            </span>
          )}
        </div>
      ))}
      <div>
        <LearnLink to={learnPaths.learnTrack(track.prepId)}>See the whole track</LearnLink>
      </div>
    </article>
  );
}

/** The Review queue: what is due, from where, and Start review. */
function ReviewCard() {
  const navigate = useLearnNavigate();
  const queue = useReviewQueue();
  const all = useCatalogue();
  const now = Date.now();
  const due = (queue.data?.cards ?? [])
    .filter((c) => new Date(c.dueAt).getTime() <= now)
    .map((c) => showCard(c, all))
    .filter((c) => c !== null);
  return (
    <article className="lp-card" aria-label="Review">
      <div className="lp-eyebrow" style={{ color: 'var(--warning)' }}>
        Review · {due.length} due{due.length ? ` · ${due.length * 2} min` : ''}
      </div>
      {due.length ? (
        <>
          {due.slice(0, 3).map((c) => (
            <div key={c.view.id} className="lp-row">
              <span style={{ minWidth: 0 }}>{prose(c.title)}</span>
              <span className="lp-faint">{FROM[c.view.source]}</span>
            </div>
          ))}
          <div>
            <Button variant="secondary" onClick={() => navigate(learnPaths.review)}>
              Start review
            </Button>
          </div>
        </>
      ) : (
        <p className="t-body lp-muted" style={{ margin: 0 }}>
          Nothing due. Every mistake comes back here: a red check, a weak prep answer, a mock
          correction, a gap in explain it back.
        </p>
      )}
    </article>
  );
}

const FROM: Record<string, string> = {
  plugin: 'from a lesson',
  prep: 'from prep',
  mock: 'from mock',
  explain: 'from explain it back',
  practice: 'from practice',
  recall: 'from Recall',
};

/** The latest explain-it-back gap waiting in Review, to answer again. */
function ExplainGap() {
  const navigate = useLearnNavigate();
  const queue = useReviewQueue();
  const card = (queue.data?.cards ?? []).find(
    (c) => (c.source === 'explain' || c.reason === 'EXPLAIN_LOW') && c.card,
  );
  if (!card?.card) return null;
  return (
    <section aria-labelledby="lp-ex-h" className="lp-card lp-explain">
      <div className="col g1" style={{ flex: '1 1 420px', minWidth: 0 }}>
        <h2 id="lp-ex-h" style={{ fontSize: 17 }}>
          Explain it back
        </h2>
        <p className="t-small lp-muted" style={{ margin: 0 }}>
          Last one: “{prose(card.card.prompt)}”{' '}
          {card.card.sourceLabel.replace(/^From explain it back · /, 'You scored ')}
          {card.card.note ? `. ${prose(card.card.note)}` : '.'}
        </p>
      </div>
      <Button variant="secondary" icon="mic" onClick={() => navigate(learnPaths.review)}>
        Answer it again
      </Button>
    </section>
  );
}

function PluginCard({
  plugin,
  counts,
  onOpen,
}: {
  plugin: CataloguePlugin;
  counts: ReturnType<typeof pluginCounts>;
  onOpen: () => void;
}) {
  return (
    <button type="button" className="lp-card lp-card-sm" onClick={onOpen}>
      <div className="row justify-between g2 w-full">
        <strong style={{ fontSize: 15 }}>{plugin.manifest.title}</strong>
        <RunsBadge offline={plugin.manifest.offline} kind={plugin.manifest.runtime.kind} />
      </div>
      <div className="t-small lp-muted">
        {counts.done} of {counts.total} steps
        {counts.last ? ` · last: ${counts.last.title}` : ''}
      </div>
      <div className="w-full">
        <Bar percent={counts.percent} done={counts.done === counts.total && counts.total > 0} />
      </div>
    </button>
  );
}

/** "For your next interview": the goal path's next lessons, from the job's skills. */
function InterviewCard() {
  const navigate = useLearnNavigate();
  const goal = useLearnGoal();
  const summary = useLearnSummary();
  const all = useCatalogue();
  const install = useInstall();
  if (goal.kind === 'none') {
    return (
      <article className="lp-card">
        <div className="lp-eyebrow" style={{ color: 'var(--needs-you-text)' }}>
          A path by goal
        </div>
        <p className="t-body lp-muted" style={{ margin: 0 }}>
          Prepare for an interview, or pick the skills you want, and Learn lays out one path across
          your plugins.
        </p>
        <div>
          <LearnLink to={learnPaths.learnPath}>Choose skills</LearnLink>
        </div>
      </article>
    );
  }
  const path = goalPathFor(goal, all, summary.data);
  const items = path.stages
    .filter((st) => st.id === 'core' || st.id === 'next')
    .flatMap((st) => st.items)
    .slice(0, 3);
  return (
    <article className="lp-card">
      <div className="lp-eyebrow" style={{ color: 'var(--needs-you-text)' }}>
        {goal.kind === 'interview' ? `For your ${goal.label}` : 'For your skills'}
      </div>
      <p className="t-small lp-muted" style={{ margin: 0 }}>
        {goal.kind === 'interview'
          ? 'The job asks for these. Picked from the job description.'
          : 'Picked from the skills you chose.'}
      </p>
      {items.length ? (
        items.map((i) => (
          <div key={`${i.pluginId}/${i.lessonId}`} className="lp-row">
            {i.installed ? (
              <LearnLink
                to={learnPaths.learnLesson(i.pluginId, i.lessonId, i.nextStepKey?.split('/')[1])}
              >
                {i.pluginTitle} · {i.title}
              </LearnLink>
            ) : (
              <span>
                {i.pluginTitle} · {i.title}
              </span>
            )}
            {i.installed ? (
              <span className="lp-faint">
                {i.state === 'started' ? `step ${i.done + 1} of ${i.total}` : 'not started'}
              </span>
            ) : (
              <Button
                size="xs"
                variant="ghost"
                onClick={() => install.mutate({ pluginId: i.pluginId, install: true })}
              >
                Install {i.pluginTitle}
              </Button>
            )}
          </div>
        ))
      ) : (
        <p className="t-small lp-muted" style={{ margin: 0 }}>
          {path.uncovered.length
            ? `No plugin covers ${path.uncovered.join(', ')} yet.`
            : 'Everything on this path is done.'}
        </p>
      )}
      <div>
        <Button variant="ghost" size="sm" onClick={() => navigate(learnPaths.learnPath)}>
          See the whole path
        </Button>
      </div>
    </article>
  );
}
