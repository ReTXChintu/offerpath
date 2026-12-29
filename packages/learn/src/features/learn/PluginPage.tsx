import { Button, EmptyState } from '@offerpath/ui';

import { LearnLink, learnPaths, useLearnNavigate } from '../../context';

import { installedIds, progressMap, useCatalogue, useLearnSummary, useNodeStatus } from './data';
import { InstallButton } from './install-parts';
import { isPassed, lessonState, nextStep, pluginCounts } from './outline';
import { Bar, RunsBadge } from './parts';
import { useLearnDark } from './theme';
import { HelpsChip } from './tracks-parts';

/** `/learn/:pluginId`: the plugin's lessons and steps, and where to continue. */
export function LearnPluginPage({ pluginId }: { pluginId: string }) {
  useLearnDark();
  const navigate = useLearnNavigate();
  const summary = useLearnSummary();
  const local = useNodeStatus().data;
  const plugin = useCatalogue().find((p) => p.manifest.id === pluginId);
  if (!plugin) {
    return (
      <EmptyState
        icon="alert"
        title="This plugin isn't here"
        description="It may have been removed."
        action={
          <LearnLink to={learnPaths.learnPlugins} className="btn btn-primary">
            Browse plugins
          </LearnLink>
        }
      />
    );
  }
  const progress = progressMap(summary.data, pluginId);
  const counts = pluginCounts(plugin, progress);
  const next = nextStep(plugin, progress);
  const installed = installedIds(summary.data).has(pluginId);
  const { manifest } = plugin;
  // On the account (from the web, or another computer) but its packages are not here.
  const missingHere =
    installed &&
    manifest.runtime.kind === 'node' &&
    !!local &&
    !local.plugins.some((p) => p.pluginId === pluginId);

  return (
    <div className="lp-page">
      <header className="lp-header">
        <div className="col g2">
          <LearnLink to={learnPaths.learn}>← Learn</LearnLink>
          <h1>{manifest.title}</h1>
          <p className="t-body lp-muted" style={{ margin: 0 }}>
            {manifest.summary}
          </p>
          <div className="row g3 items-center t-small lp-muted wrap">
            <RunsBadge offline={manifest.offline} kind={manifest.runtime.kind} />
            <span>
              {plugin.lessons.length} lessons · {counts.total} steps
              {manifest.project ? ` · ends with ${manifest.project}` : ''}
            </span>
            {!installed && <span className="text-warning">Not installed</span>}
          </div>
        </div>
        <div className="lp-card" style={{ minWidth: 260 }}>
          <strong>
            {counts.done} of {counts.total} steps done
          </strong>
          <Bar percent={counts.percent} done={counts.done === counts.total} />
          {!installed && (
            <InstallButton pluginId={pluginId}>{`Install ${manifest.title}`}</InstallButton>
          )}
          {missingHere && (
            <InstallButton pluginId={pluginId}>Install on this computer</InstallButton>
          )}
          {installed && next && (
            <Button
              variant={missingHere ? 'secondary' : 'primary'}
              onClick={() =>
                navigate(learnPaths.learnLesson(pluginId, next.lesson.id, next.step.id))
              }
            >
              {counts.done ? 'Continue' : 'Start'}: {next.step.title}
            </Button>
          )}
        </div>
      </header>

      <div className="lp-grid">
        {plugin.lessons.map((lesson) => {
          const st = lessonState(lesson, progress);
          return (
            <section
              key={lesson.id}
              className="lp-card"
              aria-label={`Lesson ${lesson.order}: ${lesson.title}`}
            >
              <div className="row justify-between items-center g2">
                <h2 style={{ fontSize: 17 }}>
                  {lesson.order}. {lesson.title}
                  {lesson.project ? ' · mini project' : ''}
                </h2>
                <span className="t-small lp-faint">
                  {st.done}/{st.total}
                </span>
              </div>
              <HelpsChip pluginId={pluginId} lessonId={lesson.id} />
              <Bar percent={(st.done / Math.max(1, st.total)) * 100} done={st.state === 'done'} />
              <ol className="col g1" style={{ margin: 0, paddingLeft: 0, listStyle: 'none' }}>
                {lesson.steps.map((s) => {
                  const done = isPassed(progress.get(s.key));
                  return (
                    <li key={s.key} className="row g2 items-center t-small">
                      <span className={done ? 'lp-mark-done' : 'lp-mark-todo'} aria-hidden>
                        {done ? '✓' : '○'}
                      </span>
                      <LearnLink to={learnPaths.learnLesson(pluginId, lesson.id, s.id)}>
                        {s.title}
                      </LearnLink>
                      {s.kind === 'read' && <span className="lp-faint">read</span>}
                    </li>
                  );
                })}
              </ol>
            </section>
          );
        })}
      </div>
    </div>
  );
}
