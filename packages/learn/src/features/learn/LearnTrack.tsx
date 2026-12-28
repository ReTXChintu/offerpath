import type { LearnTrack, TrackItem, TrackPluginItem, TrackPrepItem } from '@offerpath/playgrounds';
import { Alert, Badge, Button, PageLayout, Panel, ProgressBar, Spinner } from '@offerpath/ui';
import { useEffect, useState } from 'react';

import { describeError } from '../../components/AiOffline';
import { useAssistant } from '../../components/OfferpathAssistant';
import { LearnLink, learnPaths, useLearnNavigate } from '../../context';
import { PrepLessonView, lessonAreas } from '../interview-prep/PrepLessonView';
import {
  lessonsPending,
  prepReadiness,
  useInterviewPrep,
  useRewriteLessons,
  useWriteLesson,
  type PrepLesson,
  type PrepView,
} from '../../lib/interview-prep';

import { useInstall } from './data';
import { interviewDay, interviewReadiness, useLearnTrack } from './tracks';
import { useLearnDark } from './theme';

/**
 * An interview's Learn track (docs/learn.md "Learn tracks"): its "Learn
 * first" as Learn lessons, with checks, in learning order. A topic no
 * plugin teaches stays the prep's own AI-written lesson, opened here. Every
 * lesson finished adds to the interview's readiness.
 *
 * The interview workspace embeds this as its "Learn first" tab (the
 * Interviews side owns the tab; this is the content), and `/learn/track/:prepId`
 * shows it as a Learn page.
 */
export function LearnTrackPanel({
  prep,
  title = 'Learn track',
  initialOpenId = null,
  onPractise,
}: {
  prep: PrepView;
  /** The panel's title; the Learn page passes none of its own. */
  title?: string;
  /** One of the prep's own lessons to open at once ("Read the lesson" from the Questions tab). */
  initialOpenId?: string | null;
  /** "Practise this topic": the workspace's Questions tab, on this lesson's section. */
  onPractise?: (lessonId: string) => void;
}) {
  const track = useLearnTrack(prep);
  const lessons = prep.lessons ?? [];
  const rewrite = useRewriteLessons(prep.id);
  const write = useWriteLesson(prep.id);
  const pending = lessonsPending(prep);
  const [openId, setOpenId] = useState<string | null>(initialOpenId);
  const open = lessons.find((l) => l.id === openId) ?? null;

  const openLesson = (lesson: PrepLesson) => {
    setOpenId(lesson.id);
    if (lesson.status === 'PENDING') write.mutate(lesson.id);
  };

  // A lesson opened from the Questions tab is written if it isn't yet.
  const initial = lessons.find((l) => l.id === initialOpenId);
  useEffect(() => {
    if (initial?.status === 'PENDING') write.mutate(initial.id);
    // Only when the workspace opens it.
  }, [initialOpenId]);

  // "Read the lesson" from a practice section opens it here.
  useEffect(() => {
    const onOpen = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      const lesson = (prep.lessons ?? []).find((l) => l.id === id);
      if (lesson) openLesson(lesson);
    };
    window.addEventListener('offerpath:open-lesson', onOpen);
    return () => window.removeEventListener('offerpath:open-lesson', onOpen);
  });

  if (!track) return null;
  const readiness = interviewReadiness(prep, track);
  const questions = prepReadiness(prep);
  const plugins = track.items.filter((i): i is TrackPluginItem => i.kind === 'plugin');
  const written = track.items.filter((i): i is TrackPrepItem => i.kind === 'prep');
  const writtenLessons = written
    .map((w) => lessons.find((l) => l.id === w.prepLessonId))
    .filter((l): l is PrepLesson => !!l);

  return (
    <Panel
      title={title}
      action={
        lessons.length > 0 || track.total > 0 ? (
          <div className="row g3 items-center">
            <span className="t-caption">
              {track.done}/{track.total} done
            </span>
            <Button
              size="sm"
              variant="ghost"
              icon="refresh"
              loading={rewrite.isPending}
              onClick={() => rewrite.mutate()}
            >
              List again
            </Button>
          </div>
        ) : null
      }
    >
      {rewrite.error ? (
        <Alert status="error" className="mb3">
          {describeError(rewrite.error)}
        </Alert>
      ) : null}
      {track.total === 0 ? (
        pending ? (
          <div className="row items-center g3" role="status" aria-live="polite">
            <Spinner label="Listing" />
            <span className="t-small">
              Listing the skills this job asks for, in learning order…
            </span>
          </div>
        ) : (
          <div className="row items-center g3 wrap">
            <span className="t-small">
              Learn each skill the job asks for before you answer the questions.
            </span>
            <Button size="sm" loading={rewrite.isPending} onClick={() => rewrite.mutate()}>
              List what to learn
            </Button>
          </div>
        )
      ) : (
        <>
          <p className="t-small" style={{ margin: '0 0 12px' }}>
            What this job asks for, in learning order. Each lesson you finish adds to this
            interview&apos;s readiness
            {readiness !== null ? (
              <>
                {' '}
                (now <strong>{readiness}%</strong>
                {questions !== null
                  ? `: practice questions ${questions}%, this track ${track.percent}%`
                  : ''}
                )
              </>
            ) : null}
            .
          </p>
          <ProgressBar
            pct={track.percent}
            thin
            label={`${track.done} of ${track.total} lessons done`}
          />
          {plugins.length > 0 ? (
            <section className="col g2 mt4" aria-label="Hands-on lessons">
              <h3 className="kv-label" style={{ margin: 0 }}>
                Hands-on in Learn
              </h3>
              <ul className="lp-track" role="group" aria-label="Learn lessons">
                {plugins.map((item) => (
                  <li key={item.key}>
                    <PluginRow item={item} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {writtenLessons.length > 0 ? (
            <section className="col g2 mt4" aria-label="Written for this interview">
              <h3 className="kv-label" style={{ margin: 0 }}>
                Written for this interview
                <span className="t-caption" style={{ marginLeft: 8, textTransform: 'none' }}>
                  No Learn plugin teaches these yet
                </span>
              </h3>
              <div className="col g4" aria-label="Lessons" role="group">
                {lessonAreas(writtenLessons).map((area) => (
                  <section key={area.name} aria-label={area.name || 'Lessons'} className="col g2">
                    {area.name ? (
                      <h4 className="kv-label row items-center g2" style={{ margin: 0 }}>
                        {area.name}
                        <span className="t-caption">
                          {area.lessons.filter((l) => l.learnedAt).length}/{area.lessons.length}{' '}
                          learned
                        </span>
                      </h4>
                    ) : null}
                    <ul className="prep-lessons">
                      {area.lessons.map((lesson) => (
                        <li key={lesson.id}>
                          <button
                            type="button"
                            className={`prep-lesson-card${lesson.id === openId ? ' is-open' : ''}`}
                            aria-pressed={lesson.id === openId}
                            onClick={() => openLesson(lesson)}
                          >
                            <span className="t-h4" style={{ fontSize: 13.5 }}>
                              {lesson.topic}
                            </span>
                            <span className="row g2 wrap mt1">
                              <Badge
                                size="sm"
                                variant={lesson.familiarity === 'NEW' ? 'warning' : 'neutral'}
                              >
                                {lesson.familiarity === 'NEW' ? 'New to you' : 'Refresh'}
                              </Badge>
                              {lesson.learnedAt ? (
                                <Badge size="sm" variant="success" icon="check">
                                  Learned
                                </Badge>
                              ) : lesson.status === 'WRITING' ? (
                                <Badge size="sm" variant="info">
                                  Writing…
                                </Badge>
                              ) : null}
                            </span>
                            <span className="t-caption mt1">{lesson.why}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            </section>
          ) : null}
          {track.uncovered.length > 0 ? <Uncovered skills={track.uncovered} /> : null}
          {open && writtenLessons.includes(open) ? (
            <PrepLessonView
              prep={prep}
              lesson={open}
              writing={write.isPending}
              writeError={write.error}
              onWrite={() => write.mutate(open.id)}
              onPractise={onPractise}
              onNext={() => {
                const next = writtenLessons[writtenLessons.indexOf(open) + 1];
                if (next) openLesson(next);
                else setOpenId(null);
              }}
            />
          ) : null}
        </>
      )}
    </Panel>
  );
}

const itemState = (item: TrackItem) =>
  item.state === 'done' ? 'Done' : item.state === 'started' ? 'Started' : 'Not started';

function PluginRow({ item }: { item: TrackPluginItem }) {
  const navigate = useLearnNavigate();
  const install = useInstall();
  const step = item.nextStepKey?.split('/')[1];
  return (
    <div className={`lp-track-row is-${item.state}`}>
      <span className={`lp-track-mark is-${item.state}`} aria-hidden="true">
        {item.state === 'done' ? '✓' : item.state === 'started' ? '●' : '○'}
      </span>
      <div className="col" style={{ minWidth: 0, flex: 1 }}>
        <strong>
          {item.pluginTitle} · {item.title}
        </strong>
        <span className="t-caption">
          For {item.skills.join(', ')} ·{' '}
          {item.state === 'done'
            ? 'done'
            : item.done > 0
              ? `step ${item.done + 1} of ${item.total} · about ${item.minutesLeft} min`
              : `${item.total} steps · about ${item.minutesLeft} min`}
        </span>
      </div>
      <span className="sr-only">{itemState(item)}</span>
      {!item.installed ? (
        <Button
          size="sm"
          variant="secondary"
          loading={install.isPending && install.variables?.pluginId === item.pluginId}
          onClick={() => install.mutate({ pluginId: item.pluginId, install: true })}
        >
          Add {item.pluginTitle}
        </Button>
      ) : (
        <Button
          size="sm"
          variant={item.state === 'started' ? 'primary' : 'secondary'}
          onClick={() => navigate(learnPaths.learnLesson(item.pluginId, item.lessonId, step))}
          aria-label={`${item.state === 'done' ? 'Open' : item.state === 'started' ? 'Continue' : 'Start'} ${item.pluginTitle} · ${item.title}`}
        >
          {item.state === 'done' ? 'Open' : item.state === 'started' ? 'Continue' : 'Start'}
        </Button>
      )}
    </div>
  );
}

function Uncovered({ skills }: { skills: string[] }) {
  const assistant = useAssistant();
  return (
    <div className="lp-note mt4">
      <span className="t-small">No Learn plugin teaches {skills.join(', ')} yet.</span>
      {assistant ? (
        <Button
          size="sm"
          variant="ghost"
          icon="sparkles"
          onClick={() =>
            assistant.ask(
              `Teach me ${skills[0]} for my interview: the key ideas, one example, and what interviewers ask.`,
            )
          }
        >
          Ask Offerpath to teach it
        </Button>
      ) : null}
    </div>
  );
}

/** `/learn/track/:prepId`: an interview's Learn track as a Learn page. */
export function LearnTrackPage({ prepId }: { prepId: string }) {
  useLearnDark();
  const prep = useInterviewPrep(prepId);
  return (
    <PageLayout
      className="lp-page"
      eyebrow={<LearnLink to={learnPaths.learn}>← Learn</LearnLink>}
      title={
        prep.data
          ? `${prep.data.company ?? prep.data.role ?? 'Interview'} · ${interviewDay(prep.data.scheduledAt)}`
          : 'Learn track'
      }
      subtitle="The skills this interview asks for, as lessons with checks. Each one you finish adds to its readiness."
      actions={
        prep.data ? (
          <LearnLink to={learnPaths.interviewPrep(prep.data.id)} className="btn btn-secondary">
            Open the interview
          </LearnLink>
        ) : null
      }
    >
      {prep.isLoading ? (
        <div className="row g2 items-center lp-muted">
          <Spinner /> Loading the interview…
        </div>
      ) : prep.error ? (
        <Alert status="warning" title="This interview didn't load">
          {describeError(prep.error)}
        </Alert>
      ) : prep.data ? (
        <LearnTrackPanel prep={prep.data} />
      ) : null}
    </PageLayout>
  );
}

/** The track's progress as one line ("2 of 6 lessons · 33%"), for cards. */
export function trackLine(track: LearnTrack): string {
  return `${track.done} of ${track.total} lessons · ${track.percent}%`;
}
